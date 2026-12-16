"""
Ofertas: avisos que publican los navegantes (gratis), en cuatro tipos: trabajo, venta de barcos, salidas a navegar y
proyectos náuticos.

- Cada aviso pasa por la revisión del equipo antes de verse (evita spam y estafas, comunes en la venta de barcos).
- Al aprobarse queda publicado 60 días; después vence solo, salvo que quien lo publicó lo renueve.
- Los demás le escriben con «Me interesa» (OfferInterest): a quien publicó le llega un aviso en la app y un email con
  el mensaje, para responder directo. Su email no se muestra en la app.
"""

from datetime import timedelta

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone
from django.utils.translation import gettext_lazy as _

from apps.core.text import normalize
from apps.geo.models import Located

DAYS_PUBLISHED = 60
# Se puede renovar en la última semana o ya vencido.
RENEW_WINDOW = timedelta(days=7)


class OfferKind(models.TextChoices):
    JOB = "job", _("Trabajo")
    BOAT = "boat", _("Venta de barco")
    OUTING = "outing", _("Salida a navegar")
    PROJECT = "project", _("Proyecto náutico")


class OfferStatus(models.TextChoices):
    PENDING = "pending", _("Por aprobar")
    APPROVED = "approved", _("Aprobado")
    REJECTED = "rejected", _("Rechazado")
    HIDDEN = "hidden", _("Ocultado por MSAIL")


class OfferQuerySet(models.QuerySet):
    def visible(self):
        """Los que se ven en Ofertas: aprobados, abiertos, sin vencer y de una cuenta activa."""
        return self.filter(
            status=OfferStatus.APPROVED,
            is_active=True,
            expires_at__gt=timezone.now(),
            user__is_active=True,
        )


class Offer(Located):
    MAX_OPEN_PER_USER = 10

    user = models.ForeignKey(settings.AUTH_USER_MODEL, verbose_name=_("publicado por"), on_delete=models.CASCADE, related_name="offers")
    kind = models.CharField(_("tipo"), max_length=10, choices=OfferKind.choices)
    title = models.CharField(_("título"), max_length=120)
    description = models.TextField(_("descripción"), max_length=4000)
    country = models.ForeignKey("geo.Country", verbose_name=_("país"), on_delete=models.PROTECT, related_name="+")
    city = models.CharField(_("ciudad"), max_length=80)
    boat_class = models.ForeignKey(
        "sailing.BoatClass", verbose_name=_("clase"), on_delete=models.SET_NULL, null=True, blank=True, related_name="offers"
    )
    price = models.DecimalField(
        _("precio o paga"), max_digits=11, decimal_places=2, null=True, blank=True, help_text=_("Vacío: a convenir o sin costo.")
    )
    currency = models.CharField(_("moneda"), max_length=3, default="USD")
    date = models.DateField(_("fecha"), null=True, blank=True, help_text=_("Fecha de la salida o de inicio del trabajo o proyecto."))

    status = models.CharField(_("revisión"), max_length=10, choices=OfferStatus.choices, default=OfferStatus.PENDING)
    review_note = models.CharField(
        _("nota para quien publicó"), max_length=300, blank=True, help_text=_("Se le muestra en la app (por ejemplo, por qué se rechazó).")
    )
    is_active = models.BooleanField(_("abierto"), default=True, help_text=_("Quien lo publicó lo cierra (por ejemplo, si ya vendió el barco)."))
    approved_at = models.DateTimeField(_("aprobado el"), null=True, blank=True)
    expires_at = models.DateTimeField(_("vence el"), null=True, blank=True)
    search_text = models.TextField(editable=False, blank=True, default="")
    created_at = models.DateTimeField(_("publicado el"), auto_now_add=True)
    updated_at = models.DateTimeField(_("actualizado"), auto_now=True)

    objects = OfferQuerySet.as_manager()

    class Meta:
        verbose_name = _("aviso de Ofertas")
        verbose_name_plural = _("avisos de Ofertas")
        ordering = ["-approved_at", "-created_at"]
        indexes = [models.Index(fields=["status", "is_active", "expires_at"])]
        constraints = [
            models.CheckConstraint(condition=Q(price__isnull=True) | Q(price__gte=0), name="offer_price_not_negative"),
        ]

    def __str__(self):
        return self.title

    def save(self, *args, **kwargs):
        self.search_text = normalize(" ".join(p for p in [self.title, self.description, self.city] if p))
        super().save(*args, **kwargs)

    @property
    def is_expired(self):
        return self.expires_at is not None and self.expires_at <= timezone.now()

    @property
    def is_visible(self):
        return self.status == OfferStatus.APPROVED and self.is_active and not self.is_expired

    @property
    def can_renew(self):
        return self.status == OfferStatus.APPROVED and self.expires_at is not None and self.expires_at - timezone.now() <= RENEW_WINDOW

    def approve(self):
        """Lo publica por 60 días desde hoy."""
        now = timezone.now()
        self.status = OfferStatus.APPROVED
        self.approved_at = self.approved_at or now
        self.expires_at = now + timedelta(days=DAYS_PUBLISHED)

    def renew(self):
        self.expires_at = timezone.now() + timedelta(days=DAYS_PUBLISHED)


class OfferPhoto(models.Model):
    MAX_PER_OFFER = 8

    offer = models.ForeignKey(Offer, verbose_name=_("aviso"), on_delete=models.CASCADE, related_name="photos")
    image = models.ImageField(_("foto"), upload_to="offers/")
    order = models.PositiveSmallIntegerField(_("orden"), default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = _("foto del aviso")
        verbose_name_plural = _("fotos del aviso")
        ordering = ["order", "id"]

    def __str__(self):
        return f"Foto {self.pk}"


class OfferInterest(models.Model):
    """«Me interesa»: el mensaje de un navegante a quien publicó el aviso (uno por persona; si escribe de nuevo, se actualiza)."""

    offer = models.ForeignKey(Offer, verbose_name=_("aviso"), on_delete=models.CASCADE, related_name="interests")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, verbose_name=_("navegante"), on_delete=models.CASCADE, related_name="offer_interests")
    message = models.TextField(_("mensaje"), max_length=1000)
    created_at = models.DateTimeField(_("enviado el"), auto_now_add=True)
    updated_at = models.DateTimeField(_("actualizado"), auto_now=True)

    class Meta:
        verbose_name = _("interesado")
        verbose_name_plural = _("interesados")
        ordering = ["-updated_at"]
        constraints = [models.UniqueConstraint(fields=["offer", "user"], name="offer_interest_once")]

    def __str__(self):
        return f"{self.user} → {self.offer}"
