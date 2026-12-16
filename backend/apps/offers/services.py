"""Avisos y emails de Ofertas: al equipo (aviso nuevo para revisar), a quien publicó (revisión e interesados)."""

from django.conf import settings
from django.core.mail import EmailMessage, get_connection
from django.db import transaction
from django.utils import timezone, translation
from django.utils.translation import gettext as _

from apps.notifications.models import Notification, NotificationKind

from .models import OfferStatus


def _language(user):
    return "en" if (user.preferred_language or "").startswith("en") else "es"


def _send(messages):
    if messages:
        get_connection(fail_silently=True).send_messages(messages)


def mine_link(offer):
    """La pantalla del aviso para quien lo publicó (estado, interesados, renovar)."""
    return f"/offers/mine/{offer.pk}"


def display_name(user):
    """Nombre e inicial del apellido, para no mostrar el nombre completo."""
    last = f" {user.last_name[0]}." if user.last_name else ""
    return f"{user.first_name or user.email.split('@')[0]}{last}"


def notify_new_offer(offer):
    """Aviso al equipo de un aviso nuevo para revisar."""
    team = settings.MODERATION_EMAIL
    if not team:
        return
    body = "\n".join(
        [
            f"{offer.get_kind_display()} · {offer.city}, {offer.country.name_es}",
            f"Publicado por: {offer.user.email}",
            f"Precio: {offer.price} {offer.currency}" if offer.price is not None else "Precio: a convenir",
            "",
            offer.title,
            offer.description,
            "",
            f"Revisalo en el panel: /admin/offers/offer/{offer.pk}/change/",
        ]
    )
    message = EmailMessage(f"MSAIL · Aviso nuevo en Ofertas para revisar: {offer.title}", body, settings.DEFAULT_FROM_EMAIL, [team])
    transaction.on_commit(lambda: _send([message]))


def notify_offer_review(offer):
    """Aviso a quien publicó cuando el equipo aprueba, rechaza u oculta su aviso."""
    user = offer.user
    with translation.override(_language(user)):
        if offer.status == OfferStatus.APPROVED:
            title = _("Tu aviso «%(title)s» ya está publicado en Ofertas") % {"title": offer.title}
            body = _("Queda publicado 60 días. Cuando alguien toque «Me interesa», te avisamos.")
        elif offer.status == OfferStatus.REJECTED:
            title = _("Tu aviso «%(title)s» no fue aprobado") % {"title": offer.title}
            body = offer.review_note or _("Escribinos si querés más información.")
        else:
            title = _("Tu aviso «%(title)s» fue ocultado") % {"title": offer.title}
            body = offer.review_note or _("No se ve en Ofertas. Escribinos para resolverlo.")
        text = "\n\n".join([body, f"{settings.FRONTEND_URL.rstrip('/')}{mine_link(offer)}"])
    Notification.objects.get_or_create(
        user=user,
        key=f"offer:{offer.pk}:{offer.status}:{timezone.now():%Y%m%d%H%M}",
        defaults={"kind": NotificationKind.OFFER, "title": title[:200], "body": body[:300]},
    )
    message = EmailMessage(f"MSAIL LEAGUE · {title}", text, settings.DEFAULT_FROM_EMAIL, [user.email])
    transaction.on_commit(lambda: _send([message]))


def notify_interest(interest):
    """A quien publicó le llega el mensaje del interesado: aviso en la app y email para responderle directo."""
    offer, owner, sailor = interest.offer, interest.offer.user, interest.user
    name = display_name(sailor)
    with translation.override(_language(owner)):
        title = _("%(name)s está interesado en «%(title)s»") % {"name": name, "title": offer.title}
        text = "\n\n".join(
            [
                _("%(name)s te escribió por tu aviso en Ofertas de MSAIL LEAGUE. Para responderle, contestá este email.")
                % {"name": f"{sailor.get_full_name() or name} ({sailor.email})"},
                interest.message,
                f"{settings.FRONTEND_URL.rstrip('/')}{mine_link(offer)}",
            ]
        )
    Notification.objects.get_or_create(
        user=owner,
        key=f"offer:{offer.pk}:interest:{interest.pk}:{timezone.now():%Y%m%d%H%M}",
        defaults={"kind": NotificationKind.OFFER, "title": title[:200], "body": interest.message[:300]},
    )
    message = EmailMessage(
        f"MSAIL LEAGUE · {title}", text, settings.DEFAULT_FROM_EMAIL, [owner.email], reply_to=[sailor.email]
    )
    transaction.on_commit(lambda: _send([message]))
