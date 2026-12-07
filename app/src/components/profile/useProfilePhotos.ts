/**
 * Fotos del perfil propio: cambiar o sacar el avatar y sumar o borrar fotos de la galería. Cada acción actualiza el
 * perfil en pantalla con `update`, sin volver a pedirlo.
 */

import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { deleteAvatar, deleteProfilePhoto, pickImage, uploadAvatar, uploadProfilePhoto } from '@/api/photos';
import type { SailorProfile } from '@/api/profiles';
import { errorMessage } from '@/auth/errors';
import { useDialogs } from '@/components/Dialogs';

type Update = (change: (profile: SailorProfile) => SailorProfile) => void;

export function useProfilePhotos(profile: SailorProfile | null, update: Update) {
  const { t } = useTranslation();
  const { confirm, choose, notify } = useDialogs();
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  // El error de subir una foto se muestra debajo de la galería (no en un aviso que se va).
  const [photoError, setPhotoError] = useState<string | null>(null);

  async function removeAvatar() {
    if (!(await confirm({ title: t('photos.confirmRemoveAvatar'), confirmLabel: t('photos.removeAvatar'), destructive: true }))) return;
    setAvatarBusy(true);
    try {
      await deleteAvatar();
      update((p) => ({ ...p, avatar: null }));
      notify(t('photos.avatarRemoved'));
    } catch (e) {
      notify(errorMessage(e, t), 'error');
    } finally {
      setAvatarBusy(false);
    }
  }

  /** Con foto: pregunta si cambiarla o sacarla. Sin foto: abre directamente la galería del teléfono. */
  async function changeAvatar() {
    setPhotoError(null);
    if (profile?.avatar) {
      const choice = await choose({
        title: t('photos.changeAvatar'),
        choices: [
          { key: 'change', label: t('photos.chooseAvatar') },
          { key: 'remove', label: t('photos.removeAvatar'), destructive: true },
        ],
      });
      if (choice === 'remove') return removeAvatar();
      if (choice !== 'change') return undefined;
    }
    const asset = await pickImage({ square: true });
    if (!asset) return undefined;
    setAvatarBusy(true);
    try {
      const { avatar } = await uploadAvatar(asset);
      update((p) => ({ ...p, avatar }));
      notify(t('photos.avatarUpdated'));
    } catch (e) {
      notify(errorMessage(e, t), 'error');
    } finally {
      setAvatarBusy(false);
    }
    return undefined;
  }

  async function addPhoto() {
    setPhotoError(null);
    const asset = await pickImage();
    if (!asset) return;
    setUploading(true);
    try {
      const photo = await uploadProfilePhoto(asset);
      update((p) => ({ ...p, photos: [photo, ...p.photos] }));
      notify(t('photos.added'));
    } catch (e) {
      setPhotoError(errorMessage(e, t));
    } finally {
      setUploading(false);
    }
  }

  async function removePhoto(id: number) {
    const ok = await confirm({
      title: t('photos.confirmDelete'),
      message: t('photos.confirmDeleteText'),
      confirmLabel: t('photos.delete'),
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteProfilePhoto(id);
      update((p) => ({ ...p, photos: p.photos.filter((x) => x.id !== id) }));
      notify(t('photos.deleted'));
    } catch (e) {
      notify(errorMessage(e, t), 'error');
    }
  }

  return { avatarBusy, uploading, photoError, changeAvatar, addPhoto, removePhoto };
}
