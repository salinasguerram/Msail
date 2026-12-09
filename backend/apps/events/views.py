"""
API de las regatas: calendario con filtros, página de cada regata, galería, seguir, la flota de MSAIL (con
posición AIS y anotar mi barco) y los tracks GPS de las carreras.

Lo Premium (galería completa, flota y tracks) se controla acá con PremiumOnly; el resto de la página se recorta en
EventDetailSerializer.
"""

from datetime import date

from django.db.models import Case, IntegerField, Prefetch, Q, Value, When
from django.db.models.functions import Coalesce
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.translation import gettext as _
from rest_framework import generics, permissions, serializers
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.params import is_id
from apps.core.text import normalize
from apps.premium.permissions import PremiumOnly

from .models import Event, EventFollow, EventMedia, EventResult, EventType, RankingLevel
from .serializers import EventDetailSerializer, EventListSerializer, EventMediaSerializer

WHEN_CHOICES = ("upcoming", "live", "past")


def parse_date(value, name):
    """Fecha AAAA-MM-DD de un parámetro (?from=, ?to=); vacía = None; mal escrita = error 400 con el formato."""
    if not value:
        return None
    try:
        return date.fromisoformat(value)
    except ValueError as exc:
        raise serializers.ValidationError({name: [_("Usá el formato AAAA-MM-DD.")]}) from exc


class EventListView(generics.ListAPIView):
    """
    Calendario de regatas (público). Filtros, todos opcionales y combinables:
      ?when=upcoming|live|past   próximas (incluye las en curso), en curso, o pasadas
      ?country=ES  ?region=<id>  ?club=<id>  ?class=<slug>  ?type=offshore
      ?from=AAAA-MM-DD  ?to=AAAA-MM-DD   regatas que ocurren (aunque sea en parte) dentro del rango
      ?following=1   solo las regatas que sigo (requiere sesión)
      ?q=texto   busca en nombre, ciudad, sede, organizador, país, región y clases; sin importar tildes
                 ni mayúsculas, y cada palabra tiene que aparecer ("fastnet 2027").
    Las próximas se ordenan de la más cercana a la más lejana; las pasadas, de la más reciente hacia atrás.
    """

    serializer_class = EventListSerializer
    permission_classes = [permissions.AllowAny]

    def get_queryset(self):
        params = self.request.query_params
        today = timezone.localdate()
        queryset = (
            Event.objects.filter(is_published=True, is_demo=False)
            .select_related("country", "region__country", "organizer_club")
            # media: la primera foto de la galería es la portada si no se cargó una.
            .prefetch_related("boat_classes", "media")
            .annotate(ends_on=Coalesce("end_date", "start_date"))
        )

        when = params.get("when", "")
        if when and when not in WHEN_CHOICES:
            raise serializers.ValidationError({"when": [f"Valores posibles: {', '.join(WHEN_CHOICES)}."]})
        if when == "upcoming":
            queryset = queryset.filter(ends_on__gte=today)
        elif when == "live":
            queryset = queryset.filter(start_date__lte=today, ends_on__gte=today)
        elif when == "past":
            queryset = queryset.filter(ends_on__lt=today)

        if country := params.get("country", "").strip().upper():
            queryset = queryset.filter(country__iso_code=country)
        if region := params.get("region", "").strip():
            queryset = queryset.filter(region_id=region) if is_id(region) else queryset.none()
        if club := params.get("club", "").strip():
            queryset = queryset.filter(organizer_club_id=club) if is_id(club) else queryset.none()
        if boat_class := params.get("class", "").strip():
            queryset = queryset.filter(boat_classes__slug=boat_class)
        if event_type := params.get("type", "").strip():
            if event_type not in EventType.values:
                raise serializers.ValidationError({"type": [f"Valores posibles: {', '.join(EventType.values)}."]})
            queryset = queryset.filter(event_type=event_type)

        if params.get("following") in ("1", "true"):
            user = self.request.user
            queryset = queryset.filter(follows__user=user) if user.is_authenticated else queryset.none()

        for word in normalize(params.get("q", "")).split()[:8]:
            queryset = queryset.filter(search_text__contains=word)

        # Rango de fechas: entra toda regata que se cruce con el rango.
        start = parse_date(params.get("from"), "from")
        end = parse_date(params.get("to"), "to")
        if start:
            queryset = queryset.filter(ends_on__gte=start)
        if end:
            queryset = queryset.filter(start_date__lte=end)

        ordering = ("-start_date", "name") if when == "past" else ("start_date", "name")
        return queryset.distinct().order_by(*ordering)


FEATURED_SIZE = 8
# Cuando faltan marcadas a mano, se completa con las más importantes del año.
LEVEL_PRIORITY = [RankingLevel.WORLD, RankingLevel.CONTINENTAL, RankingLevel.NATIONAL, RankingLevel.REGIONAL, RankingLevel.CLUB]


class FeaturedEventsView(APIView):
    """
    Las regatas destacadas de un año (hasta 8), para la portada de Eventos. Público.
      ?year=2027   (por defecto, el año actual)
      ?class=<slug> | ?country=ES | ?club=<id>   la vista elegida: por clase, por país o por club
    Primero van las marcadas como destacadas en esa vista (en el panel); el resto se completa con los mundiales,
    continentales y nacionales del año, por fecha. También devuelve los años que tienen regatas en esa vista.
    """

    permission_classes = [permissions.AllowAny]

    def get(self, request):
        params = request.query_params
        year = params.get("year", "").strip()
        if year and not (year.isdigit() and len(year) == 4):
            raise serializers.ValidationError({"year": ["Tiene que ser un año: 2027."]})
        year = int(year) if year else timezone.localdate().year

        queryset = Event.objects.filter(is_published=True, is_demo=False)
        flag = "featured"
        if boat_class := params.get("class", "").strip():
            queryset, flag = queryset.filter(boat_classes__slug=boat_class), "featured_in_class"
        if country := params.get("country", "").strip().upper():
            queryset, flag = queryset.filter(country__iso_code=country), "featured_in_country"
        if club := params.get("club", "").strip():
            queryset = queryset.filter(organizer_club_id=club) if is_id(club) else queryset.none()
            flag = "featured_in_club"
        queryset = queryset.distinct()

        years = sorted({d.year for d in queryset.values_list("start_date", flat=True)})
        level = Case(*[When(ranking_level=lvl, then=Value(i)) for i, lvl in enumerate(LEVEL_PRIORITY)], default=Value(9), output_field=IntegerField())
        events = (
            queryset.filter(start_date__year=year)
            .select_related("country", "region__country", "organizer_club")
            .prefetch_related("boat_classes", "media")
            .annotate(level_order=level)
            .order_by(f"-{flag}", "level_order", "start_date", "name")[:FEATURED_SIZE]
        )
        context = {"request": request}
        return Response({"year": year, "years": years, "results": EventListSerializer(events, many=True, context=context).data})


class EventDetailView(generics.RetrieveAPIView):
    """Página de una regata publicada, por su slug."""

    serializer_class = EventDetailSerializer
    permission_classes = [permissions.AllowAny]
    lookup_field = "slug"

    def get_queryset(self):
        return (
            Event.objects.filter(is_published=True)
            .select_related("country", "region", "organizer_club")
            .prefetch_related(
                "boat_classes",
                "categories__boat_class",
                "documents",
                "media",
                Prefetch("results", EventResult.objects.select_related("category__boat_class", "country", "boat")),
            )
        )


class GalleryPagination(PageNumberPagination):
    """Páginas de la galería."""

    page_size = 24  # múltiplo de 3: la grilla queda completa


class EventMediaView(generics.ListAPIView):
    """Galería completa de una regata publicada (fotos y videos), paginada."""

    serializer_class = EventMediaSerializer
    pagination_class = GalleryPagination
    permission_classes = [PremiumOnly]

    def get_queryset(self):
        event = generics.get_object_or_404(Event, slug=self.kwargs["slug"], is_published=True)
        return EventMedia.objects.filter(event=event)


class EventFollowView(APIView):
    """POST: seguir la regata (avisos de resultados, fechas y fotos). DELETE: dejar de seguirla."""

    permission_classes = [permissions.IsAuthenticated]

    def get_event(self, slug):
        """La regata publicada con ese slug (404 si no existe o está oculta)."""
        return generics.get_object_or_404(Event, slug=slug, is_published=True)

    def response(self, event, following):
        """Estado final para la app: si la sigo y cuántos la siguen."""
        return Response({"following": following, "followers_count": event.follows.count()})

    def post(self, request, slug):
        event = self.get_event(slug)
        EventFollow.objects.get_or_create(user=request.user, event=event)
        return self.response(event, True)

    def delete(self, request, slug):
        event = self.get_event(slug)
        EventFollow.objects.filter(user=request.user, event=event).delete()
        return self.response(event, False)


class EventFleetView(APIView):
    """
    Barcos de MSAIL en la regata (los anotados por sus dueños y los que figuran en los resultados), con su posición AIS.

    GET: la flota. Con la regata en curso se actualizan las posiciones (como mucho cada 5 minutos por barco); al
         terminar queda el recorrido que se guardó durante la regata. La posición se ve si el dueño la comparte (o
         si quien mira es el dueño o la tripulación).
    POST {boat}: anotar mi barco. DELETE {boat}: sacarlo. Solo antes de que termine la regata.
    """

    MAX_POINTS = 500

    def get_permissions(self):
        # La flota de la regata es de MSAIL Premium (verla y anotar el barco).
        auth = permissions.AllowAny() if self.request.method == "GET" else permissions.IsAuthenticated()
        return [auth, PremiumOnly()]

    def get_event(self, slug):
        """La regata publicada con ese slug (404 si no existe o está oculta)."""
        return generics.get_object_or_404(Event, slug=slug, is_published=True)

    def fleet_boats(self, event):
        """Barcos de MSAIL en la regata: anotados por sus dueños o enlazados en los resultados."""
        from apps.boats.models import Boat

        entered = Q(event_entries__event=event) | Q(event_results__event=event)
        return Boat.objects.filter(entered, owner__is_active=True).distinct().order_by("name")

    def get(self, request, slug):
        from datetime import datetime, time, timedelta

        from apps.boats import ais
        from apps.boats.models import BoatPosition
        from apps.boats.serializers import can_see_position

        from .models import EventStatus
        from .tracks import BOAT_COLORS

        event = self.get_event(slug)
        boats = list(self.fleet_boats(event))
        visible = {b.pk for b in boats if can_see_position(request, b)}
        status = event.status
        if status == EventStatus.LIVE:
            ais.refresh_many([b for b in boats if b.pk in visible])

        # Recorrido: las posiciones desde el día de largada hasta el día después del último (llegadas tardías).
        tz = timezone.get_current_timezone()
        start = datetime.combine(event.start_date, time.min, tzinfo=tz)
        end = datetime.combine(event.last_day + timedelta(days=1), time.max, tzinfo=tz)
        points = {}
        if status != EventStatus.UPCOMING and visible:
            for p in BoatPosition.objects.filter(boat_id__in=visible, received__range=(start, end)).order_by("received"):
                points.setdefault(p.boat_id, []).append(p)

        rows = []
        for i, boat in enumerate(boats):
            track = points.get(boat.pk, [])[-self.MAX_POINTS :]
            last = track[-1] if track else None
            rows.append(
                {
                    "id": boat.pk,
                    "name": boat.name,
                    "sail_number": boat.sail_number,
                    "color": BOAT_COLORS[i % len(BOAT_COLORS)],
                    "is_mine": request.user.is_authenticated and boat.owner_id == request.user.id,
                    "has_ais": bool(boat.mmsi) and boat.pk in visible,
                    "position_visible": boat.pk in visible,
                    "track": [[p.lat, p.lng] for p in track],
                    "pos": [last.lat, last.lng] if last else None,
                    "cog": last.course if last else None,
                    "speed": last.speed if last else None,
                    "received": last.received if last else None,
                }
            )
        mine = []
        if request.user.is_authenticated:
            entered_ids = set(event.entries.values_list("boat_id", flat=True))
            mine = [
                {"id": b.pk, "name": b.name, "entered": b.pk in entered_ids, "has_mmsi": bool(b.mmsi)}
                for b in request.user.boats.order_by("name")
            ]
        return Response(
            {
                "status": status,
                "ais_enabled": ais.enabled(),
                "can_enter": status != EventStatus.FINISHED,
                "boats": rows,
                "my_boats": mine,
            }
        )

    def my_boat(self, request):
        """El barco del pedido (?boat=), que tiene que ser del usuario: si no, error."""
        from apps.boats.models import Boat

        boat_id = request.data.get("boat")
        if not is_id(str(boat_id)):
            raise serializers.ValidationError({"boat": [_("Elegí uno de tus barcos.")]})
        return get_object_or_404(Boat, pk=boat_id, owner=request.user)

    def post(self, request, slug):
        from .models import EventEntry, EventStatus

        event = self.get_event(slug)
        if event.status == EventStatus.FINISHED:
            return Response({"detail": _("La regata ya terminó.")}, status=400)
        EventEntry.objects.get_or_create(event=event, boat=self.my_boat(request))
        return self.get(request, slug)

    def delete(self, request, slug):
        from .models import EventEntry, EventStatus

        event = self.get_event(slug)
        if event.status == EventStatus.FINISHED:
            return Response({"detail": _("La regata ya terminó.")}, status=400)
        EventEntry.objects.filter(event=event, boat=self.my_boat(request)).delete()
        return self.get(request, slug)


class RaceTrackView(APIView):
    """Recorridos GPS de una carrera, para repetirla en la app: cada barco con sus puntos [t, lat, lng] cada 5 s."""

    permission_classes = [PremiumOnly]

    def get(self, request, pk):
        from .models import RaceTrack
        from .tracks import max_speed_kn

        race = get_object_or_404(
            RaceTrack.objects.filter(is_published=True, event__is_published=True).select_related("event").prefetch_related("boats"),
            pk=pk,
        )
        boats = [b for b in race.boats.all() if len(b.points) >= 2]
        return Response(
            {
                "id": race.id,
                "name": race.name,
                "is_demo": race.is_demo,
                "event": {"slug": race.event.slug, "name": race.event.name},
                "start": min((b.points[0][0] for b in boats), default=None),
                "end": max((b.points[-1][0] for b in boats), default=None),
                "boats": [
                    {
                        "id": b.id,
                        "boat_name": b.boat_name,
                        "sail_number": b.sail_number,
                        "skipper": b.skipper,
                        "color": b.color,
                        "max_speed_kn": max_speed_kn(b.points),
                        "points": b.points,
                    }
                    for b in boats
                ],
            }
        )
