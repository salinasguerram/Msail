"""
La regata y lo que cuelga directo de ella: tipos y estados, categorías, quién la sigue y los barcos de MSAIL anotados.
"""

from django.core.exceptions import ValidationError
from django.db import models
from django.utils import timezone
from django.utils.translation import gettext_lazy as _

from apps.core.text import normalize
from apps.geo.models import Located


class EventType(models.TextChoices):
    """Tipo de regata: los filtros de Eventos y los colores del mapa salen de acá."""

    OFFSHORE = "offshore", _("Oceánica")
    INSHORE = "inshore", _("Costera")
    ONE_DESIGN = "one_design", _("Monotipo")
    OLYMPIC = "olympic", _("Clases olímpicas")
    MULTIHULL = "multihull", _("Multicasco")
    YOUTH = "youth", _("Juvenil")


class RankingLevel(models.TextChoices):
    """Importancia de la regata para el ranking: multiplica los puntos (los coeficientes se editan en el panel)."""

    CLUB = "club", _("Club")
    REGIONAL = "regional", _("Regional")
    NATIONAL = "national", _("Nacional")
    CONTINENTAL = "continental", _("Continental")
    WORLD = "world", _("Mundial")


class Division(models.TextChoices):
    """División de una categoría, para los rankings por edad y género."""

    OPEN = "open", _("Abierta")
    WOMEN = "women", _("Femenina")
    U15 = "u15", _("Sub-15")
    U17 = "u17", _("Sub-17")
    U19 = "u19", _("Sub-19")
    U21 = "u21", _("Sub-21")
    MASTER = "master", _("Master")


YOUTUBE_HOSTS = {"youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"}


def is_youtube_url(url):
    """La transmisión en vivo tiene que ser de YouTube (el botón «En vivo» abre ahí)."""
    from urllib.parse import urlparse

    return (urlparse(url).hostname or "").lower() in YOUTUBE_HOSTS


class EventStatus(models.TextChoices):
    """No se guarda: sale de las fechas comparadas con hoy (ver Event.status)."""

    UPCOMING = "upcoming", _("Próxima")
    LIVE = "live", _("En curso")
    FINISHED = "finished", _("Finalizada")


class Event(Located):
    """Regata o campeonato del calendario internacional."""

    name = models.CharField(_("nombre"), max_length=200)
    slug = models.SlugField(_("slug"), max_length=200, unique=True)
    event_type = models.CharField(_("tipo"), max_length=20, choices=EventType.choices)
    start_date = models.DateField(_("inicio"))
    end_date = models.DateField(
        _("fin"), null=True, blank=True, help_text=_("Vacío si se conoce solo la largada (ej. regatas oceánicas).")
    )

    country = models.ForeignKey("geo.Country", verbose_name=_("país"), on_delete=models.PROTECT, related_name="events")
    region = models.ForeignKey(
        "geo.Region", verbose_name=_("región"), on_delete=models.SET_NULL, null=True, blank=True, related_name="events"
    )
    city = models.CharField(_("ciudad"), max_length=120, blank=True)
    venue = models.CharField(_("sede"), max_length=200, blank=True, help_text=_("Ej: Grand Harbour, Bahía de Palma"))

    organizer_club = models.ForeignKey(
        "sailing.Club",
        verbose_name=_("club organizador"),
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="events",
    )
    organizer_name = models.CharField(
        _("organizador"), max_length=200, blank=True, help_text=_("Si el organizador no es un club cargado en MSAIL.")
    )
    boat_classes = models.ManyToManyField(
        "sailing.BoatClass", verbose_name=_("clases"), blank=True, related_name="events"
    )

    professionals = models.ManyToManyField(
        "professionals.Professional",
        verbose_name=_("profesionales recomendados"),
        blank=True,
        related_name="events",
        help_text=_("Servicios para esta regata (velería, rigging, entrenadores…). Vacío: se muestran los más cercanos a la sede."),
    )

    cover = models.ImageField(
        _("foto de portada"), upload_to="events/", blank=True, help_text=_("La foto grande de la tarjeta en Eventos. Vacía: la primera de la galería.")
    )
    cover_thumb = models.ImageField(upload_to="events/thumbs/", blank=True, editable=False)
    cover_credit = models.CharField(
        _("crédito de la portada"), max_length=160, blank=True, help_text=_("Autor y licencia. Ej: Foto: Dicklyon · CC BY-SA 4.0")
    )

    description = models.TextField(_("descripción"), blank=True)
    website = models.URLField(_("sitio oficial"), blank=True)
    entry_url = models.URLField(_("link de inscripción"), blank=True)
    entry_deadline = models.DateField(
        _("inscripción hasta"), null=True, blank=True, help_text=_("Último día para inscribirse. Vacío: hasta el inicio.")
    )
    live_stream_url = models.URLField(
        _("transmisión en vivo (YouTube)"),
        blank=True,
        help_text=_("Link de la transmisión en YouTube. Mientras esté cargado, en Eventos aparece el botón «En vivo» "
                    "para verla: borralo cuando termine la transmisión."),
    )
    live_tracking_url = models.URLField(
        _("seguimiento en vivo (GPS de la flota)"),
        blank=True,
        help_text=_("Link del seguimiento oficial de la regata (YB Races, Vakaros RaceSense, TracTrac, Kattack...). "
                    "Mientras esté cargado, en Eventos aparece el botón «Tracking» para ver la flota en el mapa: "
                    "podés dejarlo después de la regata si el sitio guarda la repetición."),
    )
    results_url = models.URLField(
        _("resultados oficiales"), blank=True, help_text=_("Link a la clasificación completa en el sitio del organizador.")
    )
    results_partial = models.BooleanField(
        _("resultados parciales"),
        default=False,
        help_text=_("Marcalo si solo están cargados los ganadores o el podio, no la clasificación completa."),
    )
    is_published = models.BooleanField(_("publicada"), default=True)
    # Destacadas de Eventos: hasta 8 por año en cada vista. Las marcadas van primero; después se completa con las
    # más importantes (mundiales, continentales, nacionales).
    featured = models.BooleanField(
        _("destacada en Eventos"), default=False, help_text=_("Aparece entre las destacadas del año al abrir Eventos.")
    )
    featured_in_class = models.BooleanField(
        _("destacada en sus clases"), default=False, help_text=_("Aparece entre las destacadas al elegir una de sus clases.")
    )
    featured_in_country = models.BooleanField(
        _("destacada en su país"), default=False, help_text=_("Aparece entre las destacadas al elegir su país.")
    )
    featured_in_club = models.BooleanField(
        _("destacada en su club"), default=False, help_text=_("Aparece entre las destacadas al elegir el club organizador.")
    )
    ranking_level = models.CharField(
        _("nivel para el ranking"), max_length=12, choices=RankingLevel.choices, default=RankingLevel.NATIONAL
    )
    is_demo = models.BooleanField(
        _("datos de ejemplo"),
        default=False,
        help_text=_("Regata inventada para mostrar el ranking. No aparece en el calendario ni en el mapa; "
                    "se borran todas con «manage.py seed_demo_ranking --remove»."),
    )
    counts_for_ranking = models.BooleanField(
        _("suma para el ranking"), default=True, help_text=_("Desmarcalo para regatas de exhibición o con resultados incompletos.")
    )
    # Texto normalizado (sin tildes, en minúsculas) para el buscador. Se arma solo al guardar.
    search_text = models.TextField(editable=False, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = _("regata")
        verbose_name_plural = _("regatas")
        ordering = ["start_date", "name"]
        indexes = [models.Index(fields=["start_date"]), models.Index(fields=["event_type"])]
        # Reglas que también controla la base: ningún camino (panel, scripts, errores) puede guardar datos imposibles.
        constraints = [
            models.CheckConstraint(condition=models.Q(end_date__isnull=True) | models.Q(end_date__gte=models.F("start_date")), name="event_ends_after_start"),
        ]

    def __str__(self):
        return self.name

    @property
    def last_day(self):
        """Último día de la regata (la largada, si no se conoce el fin)."""
        return self.end_date or self.start_date

    @property
    def status(self):
        """Próxima, en curso o terminada, según la fecha de hoy."""
        today = timezone.localdate()
        if today < self.start_date:
            return EventStatus.UPCOMING
        if today <= self.last_day:
            return EventStatus.LIVE
        return EventStatus.FINISHED

    @property
    def entries_open(self):
        """Hay link de inscripción y todavía se puede usar."""
        if not self.entry_url:
            return False
        today = timezone.localdate()
        limit = self.entry_deadline or self.start_date
        return today <= limit

    @property
    def live_stream(self):
        """Link de la transmisión: el botón «En vivo» se muestra mientras el equipo lo tenga cargado en el panel."""
        return self.live_stream_url or None

    @property
    def live_tracking(self):
        """Link del tracker de la flota: el botón «Tracking» se muestra mientras el equipo lo tenga cargado en el panel."""
        return self.live_tracking_url or None

    @property
    def organizer(self):
        """Nombre de quien organiza: el club cargado en MSAIL o el texto libre."""
        return self.organizer_club.name if self.organizer_club_id else self.organizer_name

    def build_search_text(self):
        """Todo lo que se puede buscar (nombre, lugar, organizador, país, región, clases), sin tildes."""
        parts = [self.name, self.city, self.venue, self.organizer_name]
        if self.organizer_club_id:
            parts.append(self.organizer_club.name)
        if self.country_id:
            parts += [self.country.name_es, self.country.name_en, self.country.iso_code]
        if self.region_id:
            parts += [self.region.name_es, self.region.name_en]
        if self.pk:
            parts += list(self.boat_classes.values_list("name", flat=True))
        return normalize(" ".join(p for p in parts if p))

    COVER_THUMB_SIDE = 640

    def save(self, *args, **kwargs):
        """Procesa la portada nueva (sin GPS, con miniatura) y actualiza el texto de búsqueda."""
        from apps.core.images import process_image

        if self.cover and not getattr(self.cover, "_committed", True):
            # Foto nueva: se recomprime sin datos GPS y se genera la miniatura para las tarjetas.
            self.cover.seek(0)
            original = self.cover.file
            self.cover = process_image(original)
            original.seek(0)
            self.cover_thumb = process_image(original, max_side=self.COVER_THUMB_SIDE)
        elif not self.cover and self.cover_thumb:
            self.cover_thumb = None
        self.search_text = self.build_search_text()
        super().save(*args, **kwargs)

    def clean(self):
        """Validaciones del panel: portada real, links de YouTube y tracking, fechas y región del país."""
        if self.cover and not getattr(self.cover, "_committed", True):
            from apps.core.images import process_image

            process_image(self.cover)  # valida que sea una imagen real
            self.cover.seek(0)
        if self.live_stream_url and not is_youtube_url(self.live_stream_url):
            raise ValidationError({"live_stream_url": _("Pegá un link de YouTube (youtube.com o youtu.be).")})
        if self.live_tracking_url and not self.live_tracking_url.lower().startswith("https://"):
            raise ValidationError({"live_tracking_url": _("Pegá el link seguro del seguimiento (empieza con https://).")})
        if self.end_date and self.start_date and self.end_date < self.start_date:
            raise ValidationError({"end_date": _("La fecha de fin no puede ser anterior al inicio.")})
        if self.region_id and self.country_id and self.region.country_id != self.country_id:
            raise ValidationError({"region": _("La región no pertenece al país elegido.")})


class EventCategory(models.Model):
    """División en la que se compite dentro de una regata (ej. "IRC General", "Doble mano", "Sub-21")."""

    event = models.ForeignKey(Event, verbose_name=_("regata"), on_delete=models.CASCADE, related_name="categories")
    name = models.CharField(_("nombre"), max_length=120)
    boat_class = models.ForeignKey(
        "sailing.BoatClass",
        verbose_name=_("clase"),
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="event_categories",
    )
    notes = models.CharField(_("detalle"), max_length=200, blank=True)
    fleet_size = models.PositiveSmallIntegerField(
        _("barcos en la flota"), null=True, blank=True,
        help_text=_("Cuántos barcos corrieron. Hace falta si solo cargaste el podio, para calcular los puntos del ranking."),
    )
    division = models.CharField(
        _("división (ranking)"), max_length=10, choices=Division.choices, default=Division.OPEN,
        help_text=_("Para los rankings por edad y género. La mayoría de las categorías son «Abierta»."),
    )
    order = models.PositiveSmallIntegerField(_("orden"), default=0)

    class Meta:
        verbose_name = _("categoría")
        verbose_name_plural = _("categorías")
        ordering = ["order", "name"]
        constraints = [models.UniqueConstraint(fields=["event", "name"], name="unique_category_per_event")]

    def __str__(self):
        return self.name


class EventFollow(models.Model):
    """Regata que un usuario sigue (favorita): recibe avisos de resultados, fechas y fotos."""

    user = models.ForeignKey("accounts.User", verbose_name=_("usuario"), on_delete=models.CASCADE, related_name="followed_events")
    event = models.ForeignKey(Event, verbose_name=_("regata"), on_delete=models.CASCADE, related_name="follows")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = _("seguidor")
        verbose_name_plural = _("seguidores")
        constraints = [models.UniqueConstraint(fields=["user", "event"], name="unique_event_follow")]

    def __str__(self):
        return f"{self.user} → {self.event}"


class EventEntry(models.Model):
    """Un barco de MSAIL anotado por su dueño en una regata: aparece en la pestaña Flota con su posición AIS."""

    event = models.ForeignKey(Event, verbose_name=_("regata"), on_delete=models.CASCADE, related_name="entries")
    boat = models.ForeignKey("boats.Boat", verbose_name=_("embarcación"), on_delete=models.CASCADE, related_name="event_entries")
    created_at = models.DateTimeField(_("fecha"), auto_now_add=True)

    class Meta:
        verbose_name = _("barco anotado")
        verbose_name_plural = _("barcos anotados")
        ordering = ["created_at"]
        constraints = [models.UniqueConstraint(fields=["event", "boat"], name="unique_event_entry")]

    def __str__(self):
        return f"{self.boat} · {self.event}"
