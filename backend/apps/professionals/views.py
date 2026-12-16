from django.db import transaction
from django.http import Http404
from django.db.models import Avg, Count, F, Q
from django.utils.translation import gettext as _
from rest_framework import generics, permissions, status
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.accounts.permissions import VerifiedEmailForActions
from apps.premium.permissions import PremiumForActions
from apps.core.params import is_id
from apps.core.photos import PhotoUploadSerializer, UploadThrottle, check_limit
from apps.core.throttles import SuccessOnlyThrottle
from apps.core.text import normalize

from .models import Professional, ProfessionalPhoto, QuoteRequest, QuoteStatus, Review, ServiceStatus, Specialty
from .quotes import notify_new_service, notify_quote_response, quote_created
from .serializers import (
    MyProfessionalSerializer,
    ProfessionalDetailSerializer,
    ProfessionalListSerializer,
    ProfessionalPhotoSerializer,
    QuoteAnswerSerializer,
    QuoteRequestCreateSerializer,
    QuoteRequestSerializer,
    ReceivedQuoteSerializer,
    ReviewSerializer,
    SpecialtySerializer,
)


def published_professionals():
    return (
        Professional.objects.filter(is_published=True)
        .select_related("country", "region")
        .prefetch_related("specialties", "photos")
        .annotate(
            rating_avg=Avg("reviews__rating", filter=Q(reviews__is_visible=True)),
            reviews_count=Count("reviews", filter=Q(reviews__is_visible=True), distinct=True),
        )
    )


class ProfessionalListView(generics.ListAPIView):
    """
    Directorio de profesionales (público). Filtros opcionales y combinables:
      ?q=texto          nombre, especialidad, ciudad, zona, país o región, sin importar tildes
      ?specialty=rigging   ?country=ES   ?region=<id>
      ?order=rating     los mejor puntuados primero (por defecto, alfabético)
    """

    serializer_class = ProfessionalListSerializer
    permission_classes = [permissions.AllowAny]

    def get_queryset(self):
        params = self.request.query_params
        queryset = published_professionals()
        for word in normalize(params.get("q", "")).split()[:8]:
            queryset = queryset.filter(search_text__contains=word)
        if specialty := params.get("specialty", "").strip():
            queryset = queryset.filter(specialties__slug=specialty)
        if country := params.get("country", "").strip().upper():
            queryset = queryset.filter(country__iso_code=country)
        if region := params.get("region", "").strip():
            queryset = queryset.filter(region_id=region) if is_id(region) else queryset.none()
        if params.get("order") == "rating":
            return queryset.order_by(F("rating_avg").desc(nulls_last=True), "-reviews_count", "name")
        return queryset.order_by("name")


class ProfessionalFilterOptionsView(APIView):
    """Especialidades (todas, con cuántos profesionales hay) y países con profesionales publicados."""

    permission_classes = [permissions.AllowAny]

    def get(self, request):
        from apps.geo.models import Country

        specialties = Specialty.objects.annotate(
            total=Count("professionals", filter=Q(professionals__is_published=True), distinct=True)
        ).order_by("order", "name_es")  # con annotate, Django no aplica el orden del modelo
        countries = (
            Country.objects.filter(professionals__is_published=True)
            .annotate(total=Count("professionals", distinct=True))
            .order_by("name_es")
        )
        return Response(
            {
                "specialties": [{**SpecialtySerializer(s).data, "count": s.total} for s in specialties],
                "countries": [{"value": c.iso_code, "label": c.name, "count": c.total} for c in countries],
            }
        )


class ProfessionalDetailView(generics.RetrieveAPIView):
    serializer_class = ProfessionalDetailSerializer
    permission_classes = [permissions.AllowAny]
    lookup_field = "slug"

    def get_queryset(self):
        return published_professionals()


def get_published(slug):
    return generics.get_object_or_404(Professional, slug=slug, is_published=True)


class QuoteRequestCreateView(APIView):
    """Pedir presupuesto a un profesional (requiere sesión)."""

    permission_classes = [permissions.IsAuthenticated, PremiumForActions, VerifiedEmailForActions]
    throttle_classes = [SuccessOnlyThrottle]
    throttle_scope = "quote_request"

    @transaction.atomic
    def post(self, request, slug):
        professional = get_published(slug)
        if professional.owner_id == request.user.id:
            return Response({"detail": _("No podés pedirte presupuesto a vos mismo.")}, status=status.HTTP_400_BAD_REQUEST)
        serializer = QuoteRequestCreateSerializer(data=request.data, context={"request": request, "professional": professional})
        serializer.is_valid(raise_exception=True)
        quote = serializer.save(professional=professional, user=request.user)
        quote_created(quote)
        SuccessOnlyThrottle.record(request, self)
        return Response(QuoteRequestSerializer(quote).data, status=status.HTTP_201_CREATED)


class MyQuotesView(generics.ListAPIView):
    serializer_class = QuoteRequestSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return QuoteRequest.objects.filter(user=self.request.user).select_related("professional", "specialty")


class CancelQuoteView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, pk):
        quote = generics.get_object_or_404(QuoteRequest.objects.select_related("professional"), pk=pk, user=request.user)
        if quote.status not in (QuoteStatus.PENDING, QuoteStatus.SENT):
            return Response({"detail": "Este pedido ya no se puede cancelar."}, status=status.HTTP_400_BAD_REQUEST)
        quote.status = QuoteStatus.CANCELLED
        quote.save(update_fields=["status", "updated_at"])
        return Response(QuoteRequestSerializer(quote).data)


class ReviewListCreateView(generics.ListCreateAPIView):
    """
    GET: reseñas visibles del profesional (públicas).
    POST: dejar o actualizar mi reseña (requiere sesión con el email verificado; una por navegante).
    """

    serializer_class = ReviewSerializer
    throttle_scope = "review"

    def get_permissions(self):
        return [permissions.AllowAny()] if self.request.method == "GET" else [permissions.IsAuthenticated()]

    def get_throttles(self):
        return [ScopedRateThrottle()] if self.request.method == "POST" else []

    def get_queryset(self):
        from apps.moderation.models import hidden_user_ids

        reviews = get_published(self.kwargs["slug"]).reviews.filter(is_visible=True)
        return reviews.exclude(user_id__in=hidden_user_ids(self.request.user)).select_related("user")

    def create(self, request, *args, **kwargs):
        professional = get_published(kwargs["slug"])
        if professional.owner_id == request.user.id:
            return Response({"detail": _("No podés reseñar tu propio servicio.")}, status=status.HTTP_403_FORBIDDEN)
        if not request.user.email_verified:
            return Response({"detail": _("Verificá tu email para dejar una reseña.")}, status=status.HTTP_403_FORBIDDEN)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        if "rating" not in serializer.validated_data:
            return Response({"rating": [_("Elegí un puntaje de 1 a 5.")]}, status=status.HTTP_400_BAD_REQUEST)
        review, created = Review.objects.update_or_create(
            professional=professional,
            user=request.user,
            defaults={"rating": serializer.validated_data["rating"], "comment": serializer.validated_data.get("comment", "").strip()},
        )
        return Response(
            self.get_serializer(review).data, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK
        )


class MyReviewView(APIView):
    """Borrar mi reseña de un profesional."""

    permission_classes = [permissions.IsAuthenticated]

    def delete(self, request, slug):
        deleted, _count = Review.objects.filter(professional=get_published(slug), user=request.user).delete()
        return Response(status=status.HTTP_204_NO_CONTENT if deleted else status.HTTP_404_NOT_FOUND)


# ---------- Publicar servicio: la ficha propia del profesional

# Slugs que no puede tomar una ficha: chocarían con las direcciones de la API (/professionals/mine/...).
RESERVED_SLUGS = {"mine", "quotes", "filters"}
MAX_PHOTOS = 12


def unique_slug(name, exclude_pk=None):
    from django.utils.text import slugify

    base = (slugify(name) or "servicio")[:150]
    slug, n = base, 2
    while slug in RESERVED_SLUGS or Professional.objects.filter(slug=slug).exclude(pk=exclude_pk).exists():
        slug, n = f"{base}-{n}", n + 1
    return slug


def locate(professional):
    """Ubica la ficha en el planeta con la dirección o la ciudad (Nominatim). Si no lo encuentra, queda sin ubicar."""
    from apps.map.places import search_places

    country = professional.country.name_en
    queries = [", ".join(p for p in [professional.address, professional.city, country] if p), f"{professional.city}, {country}"]
    for query in dict.fromkeys(queries):
        places = [p for p in search_places(query) if p["country"] in (None, professional.country.iso_code)]
        if places:
            professional.latitude, professional.longitude = places[0]["lat"], places[0]["lng"]
            return True
    professional.latitude = professional.longitude = None
    return False


def my_professional(request):
    professional = Professional.objects.filter(owner=request.user).select_related("country").prefetch_related("specialties", "photos").first()
    if professional is None:
        raise Http404
    return professional


class MyProfessionalView(APIView):
    """
    GET: mi servicio (o null). POST: lo publico (queda por aprobar). PATCH: cambio sus datos.
    Mientras está aprobado, los cambios se ven enseguida; el equipo lo puede suspender desde el panel.
    """

    permission_classes = [permissions.IsAuthenticated, VerifiedEmailForActions]

    def get(self, request):
        professional = Professional.objects.filter(owner=request.user).select_related("country").prefetch_related("specialties", "photos").first()
        return Response(MyProfessionalSerializer(professional, context={"request": request}).data if professional else None)

    @transaction.atomic
    def post(self, request):
        if Professional.objects.filter(owner=request.user).exists():
            return Response({"detail": _("Ya publicaste tu servicio.")}, status=status.HTTP_409_CONFLICT)
        serializer = MyProfessionalSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        professional = Professional(
            owner=request.user,
            review_status=ServiceStatus.PENDING,
            is_published=False,
            verified=True,  # los datos los carga el propio profesional
            **{k: v for k, v in serializer.validated_data.items() if k != "specialties"},
        )
        professional.slug = unique_slug(professional.name)
        locate(professional)
        professional.save()
        professional.specialties.set(serializer.validated_data["specialties"])
        professional.save()  # el texto de búsqueda incluye las especialidades
        notify_new_service(professional)
        return Response(MyProfessionalSerializer(professional, context={"request": request}).data, status=status.HTTP_201_CREATED)

    @transaction.atomic
    def patch(self, request):
        professional = my_professional(request)
        before = (professional.address, professional.city, professional.country_id)
        serializer = MyProfessionalSerializer(professional, data=request.data, partial=True, context={"request": request})
        serializer.is_valid(raise_exception=True)
        professional = serializer.save()
        if (professional.address, professional.city, professional.country_id) != before or professional.latitude is None:
            locate(professional)
        professional.save()
        return Response(MyProfessionalSerializer(professional, context={"request": request}).data)


class MyProfessionalLogoView(APIView):
    """POST: subir el logo o foto de perfil (cuadrado). DELETE: sacarlo."""

    permission_classes = [permissions.IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]
    throttle_classes = [UploadThrottle]
    throttle_scope = "uploads"

    def post(self, request):
        professional = my_professional(request)
        upload = PhotoUploadSerializer(data=request.data)
        upload.is_valid(raise_exception=True)
        professional.logo = upload.validated_data["image"]
        professional.save()
        return Response(MyProfessionalSerializer(professional, context={"request": request}).data)

    def delete(self, request):
        professional = my_professional(request)
        professional.logo = None
        professional.save()
        return Response(MyProfessionalSerializer(professional, context={"request": request}).data)


class MyProfessionalPhotosView(APIView):
    """Subir una foto de trabajos (con límite de cantidad y de subidas por hora)."""

    permission_classes = [permissions.IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]
    throttle_classes = [UploadThrottle]
    throttle_scope = "uploads"

    def post(self, request):
        professional = my_professional(request)
        check_limit(professional.photos.all(), MAX_PHOTOS)
        upload = PhotoUploadSerializer(data=request.data)
        upload.is_valid(raise_exception=True)
        last = professional.photos.order_by("-order").values_list("order", flat=True).first()
        photo = ProfessionalPhoto.objects.create(
            professional=professional,
            image=upload.validated_data["image"],
            caption=upload.validated_data.get("caption", ""),
            order=(last or 0) + 1,
        )
        return Response(ProfessionalPhotoSerializer(photo, context={"request": request}).data, status=status.HTTP_201_CREATED)


class MyProfessionalPhotoDetailView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def delete(self, request, photo_id):
        generics.get_object_or_404(ProfessionalPhoto, pk=photo_id, professional__owner=request.user).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ReceivedQuotesView(generics.ListAPIView):
    """Pedidos de presupuesto que recibió mi servicio."""

    serializer_class = ReceivedQuoteSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return QuoteRequest.objects.filter(professional__owner=self.request.user).select_related("specialty")


class AnswerQuoteView(APIView):
    """Responder un pedido recibido (queda «Respondido») o cerrarlo. Al navegante le llega aviso y email."""

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, pk):
        from django.utils import timezone

        quote = generics.get_object_or_404(
            QuoteRequest.objects.select_related("professional", "user", "specialty"), pk=pk, professional__owner=request.user
        )
        if quote.status in (QuoteStatus.CANCELLED, QuoteStatus.CLOSED):
            return Response({"detail": _("Este pedido ya está cerrado.")}, status=status.HTTP_400_BAD_REQUEST)
        serializer = QuoteAnswerSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        if serializer.validated_data["response"]:
            quote.response = serializer.validated_data["response"]
        quote.status = QuoteStatus.CLOSED if serializer.validated_data["close"] else QuoteStatus.ANSWERED
        quote.responded_at = timezone.now()
        quote.save(update_fields=["response", "status", "responded_at", "updated_at"])
        notify_quote_response(quote)
        return Response(ReceivedQuoteSerializer(quote).data)
