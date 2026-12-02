import { useTranslation } from 'react-i18next';

import { isNotFound } from '@/auth/errors';
import { Button } from '@/components/Button';
import { goHome } from '@/components/HomeLogo';

/**
 * Botón debajo de un error de carga: «Reintentar», o «Volver a Explorar» si lo pedido no existe
 * (reintentar no serviría de nada).
 */
export function RetryButton({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useTranslation();
  return isNotFound(error) ? (
    <Button title={t('common.backHome')} variant="ghost" onPress={goHome} />
  ) : (
    <Button title={t('profile.retry')} variant="ghost" onPress={onRetry} />
  );
}
