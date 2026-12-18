"""
Sailor Chat: la sala de contenido de vela de MSAIL Premium.
- En vivo: transmisiones con fecha (regatas que se transmiten, charlas). Se muestran hasta que terminan.
- Podcasts y videos: episodios de canales y programas reales, con el link al original y su fuente.
Los consejos son los tips de MSailing (msailing.Video con tipo «tip»): no se cargan acá.
Todo se edita desde el panel. Sin Premium, la app muestra solo los títulos, sin los links.
"""

from django.core.exceptions import ValidationError
from django.db import models
from django.utils import timezone
from django.utils.translation import gettext_lazy as _

from apps.msailing.models import YOUTUBE_ID


class EpisodeKind(models.TextChoices):
    LIVE = "live", _("En vivo")
    PODCAST = "podcast", _("Podcast")
    VIDEO = "video", _("Video")


class EpisodeQuerySet(models.QuerySet):
    def published(self):
        return self.filter(is_published=True)

    def upcoming_live(self):
        """Transmisiones que no terminaron (las de hoy incluidas), de la más próxima a la más lejana."""
        today = timezone.localdate()
        return (
            self.published()
            .filter(kind=EpisodeKind.LIVE)
            .filter(models.Q(ends_on__gte=today) | models.Q(ends_on__isnull=True, starts_on__gte=today))
            .order_by("starts_on", "order")
        )


class Episode(models.Model):
    kind = models.CharField(_("tipo"), max_length=10, choices=EpisodeKind.choices)
    title = models.CharField(_("título"), max_length=200)
    description = models.TextField(_("descripción"), blank=True)
    source = models.CharField(_("canal o programa"), max_length=120, help_text=_("Ej: SailGP, World Sailing TV, On the Wind."))
    url = models.URLField(
        _("link"), max_length=500, help_text=_("Donde se ve o se escucha: YouTube, Apple Podcasts, Spotify, la web oficial…")
    )
    info_url = models.URLField(_("más información"), max_length=500, blank=True, help_text=_("Opcional: la página del evento."))
    image = models.ImageField(_("imagen"), upload_to="sailorchat/", blank=True)
    image_url = models.URLField(
        _("imagen (link)"), max_length=500, blank=True, help_text=_("Si no se sube una imagen. En YouTube se toma la miniatura sola.")
    )
    language = models.CharField(_("idioma"), max_length=2, choices=[("es", _("Español")), ("en", _("Inglés"))], default="es")
    boat_classes = models.ManyToManyField(
        "sailing.BoatClass", verbose_name=_("clases de embarcación"), blank=True, related_name="episodes"
    )
    published_on = models.DateField(_("fecha de publicación"), null=True, blank=True, help_text=_("La del episodio original."))
    duration_min = models.PositiveSmallIntegerField(_("duración (minutos)"), null=True, blank=True)
    starts_on = models.DateField(_("empieza"), null=True, blank=True, help_text=_("Para las transmisiones en vivo."))
    ends_on = models.DateField(_("termina"), null=True, blank=True, help_text=_("Vacío: dura un día."))
    is_featured = models.BooleanField(_("destacado"), default=False)
    order = models.PositiveSmallIntegerField(_("orden"), default=0)
    is_published = models.BooleanField(_("publicado"), default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    objects = EpisodeQuerySet.as_manager()

    class Meta:
        verbose_name = _("episodio")
        verbose_name_plural = _("episodios")
        ordering = ["-published_on", "order", "-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(ends_on__isnull=True) | models.Q(starts_on__isnull=True) | models.Q(ends_on__gte=models.F("starts_on")),
                name="episode_ends_after_start",
            ),
        ]

    def __str__(self):
        return self.title

    def clean(self):
        if self.kind == EpisodeKind.LIVE and not self.starts_on:
            raise ValidationError({"starts_on": _("Poné el día en que empieza la transmisión.")})
        if self.starts_on and self.ends_on and self.ends_on < self.starts_on:
            raise ValidationError({"ends_on": _("Termina antes de empezar.")})

    @property
    def youtube_thumbnail(self):
        match = YOUTUBE_ID.search(self.url or "")
        return f"https://img.youtube.com/vi/{match.group(1)}/hqdefault.jpg" if match else None

    def is_live_now(self, today=None):
        if self.kind != EpisodeKind.LIVE or not self.starts_on:
            return False
        today = today or timezone.localdate()
        return self.starts_on <= today <= (self.ends_on or self.starts_on)
