from django.conf import settings
from django.utils.translation import gettext_lazy as _
from rest_framework import serializers

from apps.events.serializers import absolute
from apps.geo.models import Country
from apps.sailing.models import BoatClass

from .models import Order, OrderItem, Product, ProductPhoto, Seller, ShippingOption


class PhotoSerializer(serializers.ModelSerializer):
    image = serializers.SerializerMethodField()

    class Meta:
        model = ProductPhoto
        fields = ["id", "image"]

    def get_image(self, photo):
        return absolute(self.context.get("request"), photo.image)


class SellerSummarySerializer(serializers.ModelSerializer):
    country = serializers.CharField(source="country.iso_code", read_only=True)
    country_name = serializers.CharField(source="country.name", read_only=True)

    class Meta:
        model = Seller
        fields = ["id", "name", "city", "country", "country_name", "is_demo"]


class ShippingOptionSerializer(serializers.ModelSerializer):
    countries = serializers.SlugRelatedField(
        slug_field="iso_code", queryset=Country.objects.all(), many=True, required=False
    )

    class Meta:
        model = ShippingOption
        fields = ["id", "kind", "name", "price", "days", "countries", "is_active"]

    def validate_price(self, value):
        if value < 0:
            raise serializers.ValidationError(_("El precio no puede ser negativo."))
        return value


class ProductListSerializer(serializers.ModelSerializer):
    cover = serializers.SerializerMethodField()
    seller = SellerSummarySerializer(read_only=True)
    boat_classes = serializers.SerializerMethodField()
    currency = serializers.SerializerMethodField()
    in_stock = serializers.BooleanField(read_only=True)

    class Meta:
        model = Product
        fields = ["id", "title", "category", "price", "currency", "cover", "seller", "boat_classes", "in_stock"]

    def get_cover(self, product):
        cover = product.cover
        return absolute(self.context.get("request"), cover.image) if cover else None

    def get_boat_classes(self, product):
        return [{"slug": c.slug, "name": c.name} for c in product.boat_classes.all()]

    def get_currency(self, product):
        return settings.STORE_CURRENCY


class ProductDetailSerializer(ProductListSerializer):
    photos = PhotoSerializer(many=True, read_only=True)
    shipping_options = serializers.SerializerMethodField()
    can_buy = serializers.SerializerMethodField()

    class Meta(ProductListSerializer.Meta):
        fields = ProductListSerializer.Meta.fields + ["description", "photos", "stock", "shipping_options", "can_buy"]

    def get_shipping_options(self, product):
        options = [o for o in product.seller.shipping_options.all() if o.is_active]
        return ShippingOptionSerializer(options, many=True).data

    def get_can_buy(self, product):
        """Se puede comprar ya: pagos activos, vendedor real con cobros listos, stock y alguna forma de entrega."""
        from . import stripe

        seller = product.seller
        return (
            stripe.enabled()
            and seller.can_sell
            and not seller.is_demo
            and product.in_stock
            and any(o.is_active for o in seller.shipping_options.all())
        )


class MyProductSerializer(serializers.ModelSerializer):
    """Producto visto (y editado) por su vendedor."""

    photos = PhotoSerializer(many=True, read_only=True)
    boat_classes = serializers.SlugRelatedField(slug_field="slug", queryset=BoatClass.objects.all(), many=True, required=False)
    currency = serializers.SerializerMethodField()

    class Meta:
        model = Product
        fields = [
            "id",
            "title",
            "description",
            "category",
            "boat_classes",
            "price",
            "currency",
            "stock",
            "is_active",
            "is_hidden",
            "hidden_reason",
            "photos",
            "created_at",
        ]
        read_only_fields = ["is_hidden", "hidden_reason", "created_at"]

    def get_currency(self, product):
        return settings.STORE_CURRENCY

    def validate_price(self, value):
        if value < 1:
            raise serializers.ValidationError(_("El precio mínimo es 1."))
        return value


class MySellerSerializer(serializers.ModelSerializer):
    """La tienda del usuario: la pide con estos datos y después los edita."""

    country = serializers.SlugRelatedField(slug_field="iso_code", queryset=Country.objects.all())
    country_name = serializers.CharField(source="country.name", read_only=True)
    commission = serializers.DecimalField(max_digits=4, decimal_places=1, read_only=True)
    can_sell = serializers.BooleanField(read_only=True)
    shipping_options = ShippingOptionSerializer(many=True, read_only=True)

    class Meta:
        model = Seller
        fields = [
            "id",
            "name",
            "description",
            "country",
            "country_name",
            "city",
            "email",
            "phone",
            "website",
            "status",
            "review_note",
            "commission",
            "stripe_ready",
            "can_sell",
            "shipping_options",
            "created_at",
        ]
        read_only_fields = ["status", "review_note", "stripe_ready", "created_at"]


class OrderItemSerializer(serializers.ModelSerializer):
    product = serializers.PrimaryKeyRelatedField(read_only=True)
    cover = serializers.SerializerMethodField()

    class Meta:
        model = OrderItem
        fields = ["product", "title", "unit_price", "quantity", "line_total", "cover"]

    def get_cover(self, item):
        cover = item.product.cover if item.product else None
        return absolute(self.context.get("request"), cover.image) if cover else None


class OrderSerializer(serializers.ModelSerializer):
    items = OrderItemSerializer(many=True, read_only=True)
    role = serializers.SerializerMethodField()
    seller_payout = serializers.DecimalField(max_digits=10, decimal_places=2, read_only=True)
    has_claim = serializers.SerializerMethodField()
    release_days = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = [
            "id",
            "number",
            "role",
            "status",
            "seller_name",
            "currency",
            "subtotal",
            "shipping_cost",
            "total",
            "commission",
            "seller_payout",
            "shipping_kind",
            "shipping_name",
            "ship_to_name",
            "ship_to_address",
            "ship_to_phone",
            "carrier",
            "tracking_number",
            "seller_note",
            "has_claim",
            "claim",
            "items",
            "created_at",
            "paid_at",
            "shipped_at",
            "delivered_at",
            "released_at",
            "canceled_at",
            "release_days",
        ]

    def get_role(self, order):
        user = self.context["request"].user
        return "buyer" if order.buyer_id == user.id else "seller"

    def get_has_claim(self, order):
        return bool(order.claimed_at)

    def get_release_days(self, order):
        return settings.STORE_RELEASE_DAYS

    def to_representation(self, order):
        data = super().to_representation(order)
        if data["role"] == "buyer":
            # La comisión y lo que cobra el vendedor son cosa del vendedor.
            data.pop("commission")
            data.pop("seller_payout")
        return data
