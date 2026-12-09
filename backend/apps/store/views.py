"""
API de la Tienda: catálogo público (con búsqueda sin tildes), comprar y seguir pedidos, y el panel del vendedor
(su tienda, Stripe, productos con fotos y formas de entrega).

La lógica de los pedidos (cobrar, enviar, confirmar, liberar el pago, reclamos y reembolsos) está en services.py;
acá solo se valida quién puede hacer qué.
"""

import logging
from urllib.parse import urlencode

from django.conf import settings
from django.db.models import Count, Prefetch, Q
from django.shortcuts import get_object_or_404
from django.utils.translation import get_language
from django.utils.translation import gettext as _
from rest_framework import generics, permissions, serializers, status
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.accounts.permissions import VerifiedEmailForActions
from apps.premium.permissions import PremiumForActions
from apps.core.params import is_id
from apps.core.text import normalize
from apps.core.photos import PhotoUploadSerializer, UploadThrottle, check_limit
from apps.moderation.models import hidden_user_ids
from apps.sailing.models import BoatClass

from . import services, stripe
from .models import Category, Order, OrderStatus, Product, ProductPhoto, Seller, SellerStatus, ShippingOption
from .serializers import (
    MyProductSerializer,
    MySellerSerializer,
    OrderSerializer,
    PhotoSerializer,
    ProductDetailSerializer,
    ProductListSerializer,
    ShippingOptionSerializer,
)

logger = logging.getLogger(__name__)


def _app_url(path, **params):
    """Link a una pantalla de la app web (para volver de Stripe o en los emails)."""
    return f"{settings.FRONTEND_URL.rstrip('/')}{path}" + (f"?{urlencode(params)}" if params else "")


def _error(message, code=status.HTTP_400_BAD_REQUEST):
    """Respuesta de error con el formato de siempre: {"detail": "..."}."""
    return Response({"detail": message}, status=code)


def _visible_products(request):
    """Productos que se ven en la Tienda (tienda aprobada y con cobros, publicados), sin los de usuarios bloqueados."""
    products = Product.objects.visible().select_related("seller__country").prefetch_related("photos", "boat_classes")
    hidden = hidden_user_ids(request.user)
    return products.exclude(seller__user_id__in=hidden) if hidden else products


# --- Tienda (pública) -------------------------------------------------------------------------------------------------


class StoreOptionsView(APIView):
    """Lo que hace falta para armar la Tienda: categorías y clases con productos, y si el usuario vende."""

    permission_classes = [permissions.AllowAny]

    def get(self, request):
        products = _visible_products(request)
        categories = dict(products.values_list("category").annotate(total=Count("id")).values_list("category", "total"))
        classes = (
            BoatClass.objects.filter(products__in=products).annotate(total=Count("products", distinct=True)).order_by("-total", "name")
        )
        # Países de las tiendas con productos (el filtro «Países» de la Tienda).
        countries = (
            products.values("seller__country__iso_code", "seller__country__name_es", "seller__country__name_en")
            .annotate(total=Count("id"))
            .order_by("seller__country__name_es")
        )
        english = (get_language() or "es").startswith("en")
        seller = getattr(request.user, "seller", None) if request.user.is_authenticated else None
        return Response(
            {
                "currency": settings.STORE_CURRENCY,
                "categories": [{"key": key, "label": str(label), "total": categories.get(key, 0)} for key, label in Category.choices],
                "classes": [{"slug": c.slug, "name": c.name, "total": c.total} for c in classes],
                "countries": [
                    {
                        "iso_code": c["seller__country__iso_code"],
                        "name": c["seller__country__name_en"] if english else c["seller__country__name_es"],
                        "total": c["total"],
                    }
                    for c in countries
                ],
                "has_demo": products.filter(seller__is_demo=True).exists(),
                "payments_enabled": stripe.enabled(),
                "seller_status": seller.status if seller else None,
                "release_days": settings.STORE_RELEASE_DAYS,
            }
        )


class ProductListView(generics.ListAPIView):
    """?q= busca; ?category=; ?class=<slug> (los de esa clase y los que sirven para cualquiera); ?seller=<id>;
    ?country=CL (el país de la tienda)."""

    serializer_class = ProductListSerializer
    permission_classes = [permissions.AllowAny]

    def get_queryset(self):
        products = _visible_products(self.request)
        params = self.request.query_params
        # Cada palabra tiene que aparecer (sin importar tildes ni mayúsculas) en el nombre, la descripción o la tienda.
        for word in normalize(params.get("q", "")).split()[:8]:
            products = products.filter(search_text__contains=word)
        if category := params.get("category"):
            products = products.filter(category=category)
        if boat_class := params.get("class"):
            products = products.filter(Q(boat_classes__slug=boat_class) | Q(boat_classes__isnull=True))
        if seller := params.get("seller"):
            products = products.filter(seller_id=seller) if is_id(seller) else products.none()
        if country := params.get("country", "").strip().upper():
            products = products.filter(seller__country__iso_code=country)
        return products.distinct().order_by("-created_at", "-id")


class ProductDetailView(generics.RetrieveAPIView):
    """Ficha de un producto visible, con las formas de entrega de su tienda."""

    serializer_class = ProductDetailSerializer
    permission_classes = [permissions.AllowAny]

    def get_queryset(self):
        return _visible_products(self.request).prefetch_related(
            Prefetch("seller__shipping_options", queryset=ShippingOption.objects.prefetch_related("countries"))
        )


# --- Comprar y pedidos ------------------------------------------------------------------------------------------------


class CheckoutView(APIView):
    """{product, quantity, shipping_option} → crea el pedido y devuelve la página de pago de Stripe."""

    permission_classes = [permissions.IsAuthenticated, PremiumForActions, VerifiedEmailForActions]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "checkout"

    def post(self, request):
        if not stripe.enabled():
            return _error(_("Los pagos todavía no están habilitados."), status.HTTP_503_SERVICE_UNAVAILABLE)
        product = get_object_or_404(_visible_products(request), pk=request.data.get("product"))
        option = ShippingOption.objects.filter(pk=request.data.get("shipping_option"), seller=product.seller_id).first()
        if option is None:
            return _error(_("Elegí una forma de entrega."))
        try:
            quantity = int(request.data.get("quantity") or 1)
        except (TypeError, ValueError):
            quantity = 0
        if not 1 <= quantity <= 20:
            return _error(_("La cantidad tiene que ser entre 1 y 20."))
        try:
            order = services.create_order(request.user, product, quantity, option)
            session = stripe.create_checkout(
                order,
                option,
                success_url=_app_url(f"/store/orders/{order.pk}", checkout="success"),
                cancel_url=_app_url(f"/store/product/{product.pk}"),
            )
        except services.OrderError as exc:
            return _error(str(exc))
        except stripe.StripeError:
            logger.exception("No se pudo crear el pago de la tienda")
            return _error(_("No se pudo iniciar el pago. Probá de nuevo."), status.HTTP_502_BAD_GATEWAY)
        order.stripe_session_id = session["id"]
        order.save(update_fields=["stripe_session_id"])
        return Response({"url": session["url"], "order": order.pk})


def _my_orders(user):
    """Pedidos donde el usuario es el comprador o el vendedor."""
    return (
        Order.objects.filter(Q(buyer=user) | Q(seller__user=user))
        .prefetch_related(Prefetch("items__product", queryset=Product.objects.prefetch_related("photos")))
        .distinct()
    )


class OrderListView(generics.ListAPIView):
    """?role=buyer (mis compras, sin los que no se pagaron) o ?role=seller (mis ventas)."""

    serializer_class = OrderSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        if self.request.query_params.get("role") == "seller":
            return _my_orders(user).filter(seller__user=user).exclude(status__in=[OrderStatus.PENDING, OrderStatus.CANCELED])
        return _my_orders(user).filter(buyer=user).exclude(status=OrderStatus.CANCELED, paid_at__isnull=True)


class OrderDetailView(generics.RetrieveAPIView):
    """Un pedido mío (como comprador o vendedor)."""

    serializer_class = OrderSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return _my_orders(self.request.user)


class OrderActionView(APIView):
    """
    POST /orders/<id>/<acción>/:
    - received (comprador): le llegó → se le paga al vendedor.
    - claim (comprador) {text}: hay un problema → se frena el pago y se avisa al equipo.
    - ship (vendedor) {carrier, tracking_number, note}: lo despachó o está listo para retirar.
    - cancel: el vendedor lo cancela antes de enviarlo (se reembolsa); el comprador, uno que todavía no pagó.
    """

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, pk, action):
        order = get_object_or_404(_my_orders(request.user), pk=pk)
        is_buyer = order.buyer_id == request.user.id
        is_seller = order.seller is not None and order.seller.user_id == request.user.id
        data = request.data
        try:
            if action == "received" and is_buyer:
                order = services.confirm_delivery(order)
            elif action == "claim" and is_buyer:
                text = (data.get("text") or "").strip()
                if len(text) < 10:
                    return _error(_("Contanos qué pasó (al menos 10 letras)."))
                order = services.open_claim(order, text)
            elif action == "ship" and is_seller:
                order = services.mark_shipped(
                    order, data.get("carrier") or "", (data.get("tracking_number") or "").strip(), (data.get("note") or "").strip()
                )
            elif action == "cancel" and is_seller and order.status == OrderStatus.PAID:
                order = services.refund(order, by_seller=True)
            elif action == "cancel" and is_buyer and order.status == OrderStatus.PENDING:
                if order.stripe_session_id and stripe.enabled():
                    stripe.expire_checkout(order)
                order = services.cancel_unpaid(order)
            else:
                return _error(_("No podés hacer eso con este pedido."), status.HTTP_403_FORBIDDEN)
        except services.OrderError as exc:
            return _error(str(exc))
        except stripe.StripeError:
            logger.exception("Falló Stripe en el pedido %s (%s)", order.pk, action)
            return _error(_("No se pudo completar con Stripe. Probá de nuevo."), status.HTTP_502_BAD_GATEWAY)
        order = _my_orders(request.user).get(pk=order.pk)
        return Response(OrderSerializer(order, context={"request": request}).data)


# --- Vender -----------------------------------------------------------------------------------------------------------


def _seller(request):
    """La tienda del usuario; si todavía no la pidió, error 400 con el aviso."""
    seller = Seller.objects.filter(user=request.user).select_related("country").first()
    if seller is None:
        raise serializers.ValidationError({"detail": _("Primero pedí tu tienda.")})
    return seller


class MySellerView(APIView):
    """GET: mi tienda (o null). POST: la pido. PATCH: cambio sus datos."""

    permission_classes = [permissions.IsAuthenticated, PremiumForActions, VerifiedEmailForActions]

    def get(self, request):
        seller = Seller.objects.filter(user=request.user).select_related("country").first()
        if seller and seller.stripe_account_id and not seller.stripe_ready and stripe.enabled():
            # Volvió de Stripe: se fija si ya terminó (por si el aviso de Stripe todavía no llegó).
            try:
                stripe.sync_account(seller)
            except stripe.StripeError:
                logger.exception("No se pudo leer la cuenta de Stripe del vendedor %s", seller.pk)
        return Response(MySellerSerializer(seller).data if seller else None)

    def post(self, request):
        if Seller.objects.filter(user=request.user).exists():
            return _error(_("Ya pediste tu tienda."), status.HTTP_409_CONFLICT)
        serializer = MySellerSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        seller = serializer.save(user=request.user)
        services.notify_new_seller(seller)
        return Response(MySellerSerializer(seller).data, status=status.HTTP_201_CREATED)

    def patch(self, request):
        seller = _seller(request)
        serializer = MySellerSerializer(seller, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class SellerStripeView(APIView):
    """Página de Stripe para cargar los datos de cobro (o, si ya están, su panel de pagos)."""

    permission_classes = [permissions.IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "checkout"

    def post(self, request):
        seller = _seller(request)
        if seller.status != SellerStatus.APPROVED:
            return _error(_("Tu tienda todavía no está aprobada."), status.HTTP_403_FORBIDDEN)
        if not stripe.enabled():
            return _error(_("Los pagos todavía no están habilitados."), status.HTTP_503_SERVICE_UNAVAILABLE)
        try:
            if not seller.stripe_account_id:
                seller.stripe_account_id = stripe.create_account(seller)
                seller.save(update_fields=["stripe_account_id"])
            if seller.stripe_ready:
                url = stripe.dashboard_url(seller)
            else:
                url = stripe.onboarding_url(
                    seller, refresh_url=_app_url("/store/seller", stripe="retry"), return_url=_app_url("/store/seller", stripe="done")
                )
        except stripe.StripeError as exc:
            logger.exception("No se pudo abrir Stripe para el vendedor %s", seller.pk)
            if "country" in str(exc).lower():
                return _error(_("Stripe todavía no permite cobrar desde tu país. Escribinos y lo resolvemos."), status.HTTP_502_BAD_GATEWAY)
            return _error(_("No se pudo abrir Stripe. Probá de nuevo."), status.HTTP_502_BAD_GATEWAY)
        return Response({"url": url})


class MyProductsView(generics.ListCreateAPIView):
    """Mis productos (todos, también pausados u ocultos) y cargar uno nuevo."""

    serializer_class = MyProductSerializer
    permission_classes = [permissions.IsAuthenticated]
    pagination_class = None

    def get_queryset(self):
        return Product.objects.filter(seller__user=self.request.user).prefetch_related("photos", "boat_classes")

    def perform_create(self, serializer):
        seller = _seller(self.request)
        if seller.status in (SellerStatus.REJECTED, SellerStatus.SUSPENDED):
            raise serializers.ValidationError({"detail": _("Tu tienda no puede publicar productos.")})
        serializer.save(seller=seller)


class MyProductDetailView(generics.RetrieveUpdateDestroyAPIView):
    """Ver, editar o borrar uno de mis productos."""

    serializer_class = MyProductSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return Product.objects.filter(seller__user=self.request.user).prefetch_related("photos", "boat_classes")


class MyProductPhotosView(APIView):
    """Subir una foto a uno de mis productos (con límite de cantidad y de subidas por minuto)."""

    permission_classes = [permissions.IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]
    throttle_classes = [UploadThrottle]
    throttle_scope = "uploads"

    def post(self, request, pk):
        product = get_object_or_404(Product, pk=pk, seller__user=request.user)
        check_limit(product.photos.all(), ProductPhoto.MAX_PER_PRODUCT)
        upload = PhotoUploadSerializer(data=request.data)
        upload.is_valid(raise_exception=True)
        last = product.photos.order_by("-order").values_list("order", flat=True).first()
        photo = ProductPhoto.objects.create(product=product, image=upload.validated_data["image"], order=(last or 0) + 1)
        return Response(PhotoSerializer(photo, context={"request": request}).data, status=status.HTTP_201_CREATED)


class MyProductPhotoDetailView(APIView):
    """PATCH {"cover": true} la pone primera; DELETE la borra."""

    permission_classes = [permissions.IsAuthenticated]

    def _photo(self, request, pk, photo_id):
        return get_object_or_404(ProductPhoto, pk=photo_id, product_id=pk, product__seller__user=request.user)

    def patch(self, request, pk, photo_id):
        photo = self._photo(request, pk, photo_id)
        if request.data.get("cover"):
            first = photo.product.photos.order_by("order").values_list("order", flat=True).first() or 0
            photo.order = first - 1
            photo.save(update_fields=["order"])
        return Response(PhotoSerializer(photo, context={"request": request}).data)

    def delete(self, request, pk, photo_id):
        self._photo(request, pk, photo_id).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class MyShippingView(generics.ListCreateAPIView):
    """Mis formas de entrega y sumar una."""

    serializer_class = ShippingOptionSerializer
    permission_classes = [permissions.IsAuthenticated]
    pagination_class = None

    def get_queryset(self):
        return ShippingOption.objects.filter(seller__user=self.request.user).prefetch_related("countries")

    def perform_create(self, serializer):
        serializer.save(seller=_seller(self.request))


class MyShippingDetailView(generics.RetrieveUpdateDestroyAPIView):
    """Editar, pausar o borrar una de mis formas de entrega."""

    serializer_class = ShippingOptionSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return ShippingOption.objects.filter(seller__user=self.request.user)

