"""
API de Ofertas (gratis).

Público:   GET  /offers/  (?kind= ?country= ?q= ?boat_class=)   GET /offers/filters/   GET /offers/<id>/
Con cuenta: POST /offers/<id>/interest/  («Me interesa», con el email verificado)
Lo mío:    GET/POST /offers/mine/   GET/PATCH/DELETE /offers/mine/<id>/   POST /offers/mine/<id>/renew/
           POST /offers/mine/<id>/photos/   DELETE /offers/mine/<id>/photos/<photo_id>/   GET /offers/mine/<id>/interests/
"""

from django.db import transaction
from django.db.models import Count
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils.translation import gettext as _
from rest_framework import generics, permissions, status
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.accounts.permissions import VerifiedEmailForActions
from apps.core.photos import PhotoUploadSerializer, UploadThrottle, check_limit
from apps.core.text import normalize
from apps.moderation.models import hidden_user_ids

from .models import Offer, OfferInterest, OfferKind, OfferPhoto, OfferStatus
from .serializers import (
    MyOfferSerializer,
    OfferDetailSerializer,
    OfferInterestInput,
    OfferInterestSerializer,
    OfferListSerializer,
    OfferPhotoSerializer,
)
from .services import notify_interest, notify_new_offer


def visible_offers(request):
    queryset = Offer.objects.visible().select_related("country", "boat_class", "user").prefetch_related("photos")
    hidden = hidden_user_ids(request.user)
    return queryset.exclude(user_id__in=hidden) if hidden else queryset


def locate(offer):
    from apps.map.places import locate as locate_place

    found = locate_place(offer.city, offer.country)
    offer.latitude, offer.longitude = found or (None, None)


class OfferListView(generics.ListAPIView):
    serializer_class = OfferListSerializer
    permission_classes = [permissions.AllowAny]

    def get_queryset(self):
        params = self.request.query_params
        queryset = visible_offers(self.request)
        if (kind := params.get("kind", "").strip()) in OfferKind.values:
            queryset = queryset.filter(kind=kind)
        if country := params.get("country", "").strip().upper():
            queryset = queryset.filter(country__iso_code=country)
        if boat_class := params.get("boat_class", "").strip():
            queryset = queryset.filter(boat_class__slug=boat_class)
        for word in normalize(params.get("q", "")).split()[:8]:
            queryset = queryset.filter(search_text__contains=word)
        return queryset


class OfferFilterOptionsView(APIView):
    """Cuántos avisos hay de cada tipo y en qué países."""

    permission_classes = [permissions.AllowAny]

    def get(self, request):
        from apps.geo.models import Country

        visible = visible_offers(request)
        kinds = dict(visible.values_list("kind").annotate(total=Count("id")).order_by())
        countries = Country.objects.filter(pk__in=visible.values("country_id")).order_by("name_es")
        per_country = dict(visible.values_list("country_id").annotate(total=Count("id")).order_by())
        return Response(
            {
                "kinds": [{"value": k, "count": kinds.get(k, 0)} for k in OfferKind.values],
                "countries": [{"value": c.iso_code, "label": c.name, "count": per_country.get(c.pk, 0)} for c in countries],
            }
        )


class OfferDetailView(generics.RetrieveAPIView):
    """Un aviso publicado. Quien lo publicó lo ve también si todavía no está publicado o ya venció."""

    serializer_class = OfferDetailSerializer
    permission_classes = [permissions.AllowAny]

    def get_object(self):
        offer = get_object_or_404(Offer.objects.select_related("country", "boat_class", "user").prefetch_related("photos"), pk=self.kwargs["pk"])
        user = self.request.user
        if offer.user_id == getattr(user, "id", None):
            return offer
        if not offer.is_visible or not offer.user.is_active or offer.user_id in hidden_user_ids(user):
            raise Http404
        return offer


class OfferInterestView(APIView):
    """«Me interesa»: le manda el mensaje a quien publicó (si ya había escrito, lo actualiza y se le avisa de nuevo)."""

    permission_classes = [permissions.IsAuthenticated, VerifiedEmailForActions]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "offer_interest"

    def post(self, request, pk):
        offer = get_object_or_404(visible_offers(request), pk=pk)
        if offer.user_id == request.user.id:
            return Response({"detail": _("Es tu propio aviso.")}, status=status.HTTP_400_BAD_REQUEST)
        data = OfferInterestInput(data=request.data)
        data.is_valid(raise_exception=True)
        interest, _created = OfferInterest.objects.update_or_create(
            offer=offer, user=request.user, defaults={"message": data.validated_data["message"]}
        )
        notify_interest(interest)
        return Response({"message": interest.message, "updated_at": interest.updated_at}, status=status.HTTP_201_CREATED)


# ---------- Lo mío


def my_offers(request):
    return Offer.objects.filter(user=request.user).select_related("country", "boat_class").prefetch_related("photos")


class MyOffersView(generics.ListCreateAPIView):
    serializer_class = MyOfferSerializer
    permission_classes = [permissions.IsAuthenticated, VerifiedEmailForActions]
    pagination_class = None

    def get_queryset(self):
        return my_offers(self.request).order_by("-created_at")

    @transaction.atomic
    def perform_create(self, serializer):
        open_count = Offer.objects.filter(user=self.request.user, is_active=True).exclude(status=OfferStatus.REJECTED).count()
        if open_count >= Offer.MAX_OPEN_PER_USER:
            raise ValidationError({"detail": _("Llegaste al máximo de %(max)s avisos abiertos. Cerrá alguno para publicar otro.") % {"max": Offer.MAX_OPEN_PER_USER}})
        offer = Offer(user=self.request.user, status=OfferStatus.PENDING, **serializer.validated_data)
        locate(offer)
        offer.save()
        serializer.instance = offer
        notify_new_offer(offer)


class MyOfferDetailView(generics.RetrieveUpdateDestroyAPIView):
    """Ver, editar, cerrar o reabrir (is_active) y borrar mi aviso."""

    serializer_class = MyOfferSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return my_offers(self.request)

    def perform_update(self, serializer):
        before = (serializer.instance.city, serializer.instance.country_id)
        offer = serializer.save()
        if (offer.city, offer.country_id) != before:
            locate(offer)
            offer.save(update_fields=["latitude", "longitude"])


class RenewOfferView(APIView):
    """Otros 60 días: en la última semana o ya vencido."""

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, pk):
        offer = get_object_or_404(my_offers(request), pk=pk)
        if not offer.can_renew:
            return Response({"detail": _("Se puede renovar en la última semana o cuando ya venció.")}, status=status.HTTP_400_BAD_REQUEST)
        offer.renew()
        offer.is_active = True
        offer.save(update_fields=["expires_at", "is_active", "updated_at"])
        return Response(MyOfferSerializer(offer, context={"request": request}).data)


class MyOfferPhotosView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]
    throttle_classes = [UploadThrottle]
    throttle_scope = "uploads"

    def post(self, request, pk):
        offer = get_object_or_404(Offer, pk=pk, user=request.user)
        check_limit(offer.photos.all(), OfferPhoto.MAX_PER_OFFER)
        upload = PhotoUploadSerializer(data=request.data)
        upload.is_valid(raise_exception=True)
        last = offer.photos.order_by("-order").values_list("order", flat=True).first()
        photo = OfferPhoto.objects.create(offer=offer, image=upload.validated_data["image"], order=(last or 0) + 1)
        return Response(OfferPhotoSerializer(photo, context={"request": request}).data, status=status.HTTP_201_CREATED)


class MyOfferPhotoDetailView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def delete(self, request, pk, photo_id):
        get_object_or_404(OfferPhoto, pk=photo_id, offer_id=pk, offer__user=request.user).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class MyOfferInterestsView(generics.ListAPIView):
    serializer_class = OfferInterestSerializer
    permission_classes = [permissions.IsAuthenticated]
    pagination_class = None

    def get_queryset(self):
        return OfferInterest.objects.filter(offer_id=self.kwargs["pk"], offer__user=self.request.user).select_related("user")
