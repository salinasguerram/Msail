"""Catálogos de solo lectura que usa la app para los selectores (clases, países, clubes)."""

from datetime import date

from django.db.models import Q
from django.db.models.functions import Coalesce
from rest_framework import generics, permissions, serializers
from rest_framework.pagination import PageNumberPagination

from apps.geo.models import Country, Region

from .models import BoatClass, Club


class BoatClassSerializer(serializers.ModelSerializer):
    class Meta:
        model = BoatClass
        fields = ["slug", "name", "category", "is_olympic", "crew_size"]


class CountrySerializer(serializers.ModelSerializer):
    name = serializers.CharField(read_only=True)

    class Meta:
        model = Country
        fields = ["iso_code", "name", "continent", "latitude", "longitude"]


class RegionSerializer(serializers.ModelSerializer):
    name = serializers.CharField(read_only=True)
    country = serializers.CharField(source="country.iso_code")

    class Meta:
        model = Region
        fields = ["id", "name", "slug", "country", "latitude", "longitude"]


class ClubSerializer(serializers.ModelSerializer):
    country = serializers.CharField(source="country.iso_code")

    class Meta:
        model = Club
        fields = ["id", "name", "slug", "city", "country", "latitude", "longitude", "is_verified"]


class BoatClassListView(generics.ListAPIView):
    queryset = BoatClass.objects.all()
    serializer_class = BoatClassSerializer
    permission_classes = [permissions.AllowAny]
    pagination_class = None


def parse_day(value, name):
    try:
        return date.fromisoformat(value)
    except ValueError:
        raise serializers.ValidationError({name: ["Fecha AAAA-MM-DD."]}) from None


class CountryListView(generics.ListAPIView):
    """Filtro: ?events_from=AAAA-MM-DD&events_to=AAAA-MM-DD  solo los países con regatas en esas fechas (Eventos → Países)."""

    serializer_class = CountrySerializer
    permission_classes = [permissions.AllowAny]
    pagination_class = None

    def get_queryset(self):
        queryset = Country.objects.all()
        params = self.request.query_params
        start, end = params.get("events_from", "").strip(), params.get("events_to", "").strip()
        if start or end:
            from apps.events.models import Event  # sailing no depende de events salvo para este filtro

            events = Event.objects.filter(is_published=True, is_demo=False).annotate(ends_on=Coalesce("end_date", "start_date"))
            if start:
                events = events.filter(ends_on__gte=parse_day(start, "events_from"))
            if end:
                events = events.filter(start_date__lte=parse_day(end, "events_to"))
            queryset = queryset.filter(pk__in=events.values("country_id"))
        return queryset


class ClubPagination(PageNumberPagination):
    """20 por página; la lista de Eventos → Clubes pide todos los de un país de una vez (?page_size=200)."""

    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 200


class ClubListView(generics.ListAPIView):
    """Filtros: ?search=texto&country=ES  (?page_size= hasta 200)"""

    serializer_class = ClubSerializer
    permission_classes = [permissions.AllowAny]
    pagination_class = ClubPagination

    def get_queryset(self):
        queryset = Club.objects.select_related("country")
        search = self.request.query_params.get("search", "").strip()
        if search:
            queryset = queryset.filter(Q(name__icontains=search) | Q(city__icontains=search))
        country = self.request.query_params.get("country", "").strip().upper()
        if country:
            queryset = queryset.filter(country__iso_code=country)
        return queryset


class RegionListView(generics.ListAPIView):
    """Filtro: ?country=CL"""

    serializer_class = RegionSerializer
    permission_classes = [permissions.AllowAny]
    pagination_class = None

    def get_queryset(self):
        queryset = Region.objects.select_related("country")
        country = self.request.query_params.get("country", "").strip().upper()
        return queryset.filter(country__iso_code=country) if country else queryset
