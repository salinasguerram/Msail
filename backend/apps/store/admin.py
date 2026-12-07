"""
Panel de la Tienda: aprobar, rechazar o suspender tiendas (se les avisa en la app y por email), ocultar productos
que no cumplen las reglas y seguir los pedidos, con los reclamos sin resolver marcados en el menú.
"""

from django.contrib import admin, messages
from django.db.models import Count, Q
from django.utils import timezone
from unfold.admin import ModelAdmin, TabularInline
from unfold.decorators import action, display

from apps.core.images import thumbnail_html

from . import services, stripe
from .models import Order, OrderItem, OrderStatus, Product, ProductPhoto, Seller, SellerStatus, ShippingOption


def pending_sellers_badge(request):
    """Tiendas por aprobar, para el menú lateral."""
    count = Seller.objects.filter(status=SellerStatus.PENDING).count()
    return str(count) if count else ""


def open_claims_badge(request):
    """Pedidos con un reclamo sin resolver."""
    count = Order.objects.filter(claimed_at__isnull=False, released_at__isnull=True).exclude(status=OrderStatus.REFUNDED).count()
    return str(count) if count else ""


class ShippingOptionInline(TabularInline):
    model = ShippingOption
    extra = 0
    fields = ["kind", "name", "price", "days", "countries", "is_active"]
    autocomplete_fields = ["countries"]


@admin.register(Seller)
class SellerAdmin(ModelAdmin):
    list_display = ["name", "user", "country", "status_badge", "stripe_ready", "products_count", "sales", "created_at"]
    list_filter = ["status", "stripe_ready", "is_demo", "country"]
    search_fields = ["name", "user__email", "email", "city"]
    autocomplete_fields = ["user", "country"]
    readonly_fields = ["stripe_account_id", "stripe_ready", "created_at", "approved_at"]
    inlines = [ShippingOptionInline]
    actions = ["approve", "reject", "suspend"]
    fieldsets = (
        (None, {"fields": ("user", "name", "description", "country", "city", "email", "phone", "website", "is_demo")}),
        (
            "Revisión",
            {
                "fields": ("status", "review_note", "commission_percent", "approved_at"),
                "description": "Aprobá la tienda para que pueda conectar Stripe y publicar. "
                "La nota se le muestra al vendedor (por ejemplo, por qué se rechazó o suspendió).",
            },
        ),
        (
            "Stripe",
            {
                "fields": ("stripe_account_id", "stripe_ready", "created_at"),
                "description": "El vendedor carga sus datos de cobro en Stripe desde la app. "
                "Sus productos se ven en la Tienda cuando está aprobada y con los cobros configurados.",
            },
        ),
    )

    def get_queryset(self, request):
        return (
            super()
            .get_queryset(request)
            .select_related("user", "country")
            .annotate(
                n_products=Count("products", distinct=True),
                n_sales=Count(
                    "orders",
                    filter=Q(orders__status__in=[OrderStatus.PAID, OrderStatus.SHIPPED, OrderStatus.DELIVERED]),
                    distinct=True,
                ),
            )
        )

    @display(
        description="estado",
        label={"Por aprobar": "warning", "Aprobada": "success", "Rechazada": "danger", "Suspendida": "danger"},
    )
    def status_badge(self, seller):
        return seller.get_status_display()

    @display(description="productos", ordering="n_products")
    def products_count(self, seller):
        return seller.n_products

    @display(description="ventas", ordering="n_sales")
    def sales(self, seller):
        return seller.n_sales

    def save_model(self, request, obj, form, change):
        """Al cambiar el estado desde el formulario, se anota la fecha de aprobación y se avisa a la tienda."""
        changed_status = change and "status" in form.changed_data
        if obj.status == SellerStatus.APPROVED and not obj.approved_at:
            obj.approved_at = timezone.now()
        super().save_model(request, obj, form, change)
        if changed_status:
            services.notify_seller_review(obj)

    def _set_status(self, request, queryset, new_status):
        """Cambia el estado de varias tiendas a la vez y le avisa a cada una."""
        changed = 0
        for seller in queryset.exclude(status=new_status):
            seller.status = new_status
            if new_status == SellerStatus.APPROVED and not seller.approved_at:
                seller.approved_at = timezone.now()
            seller.save()
            services.notify_seller_review(seller)
            changed += 1
        messages.success(request, f"{changed} tienda(s) actualizada(s). Se les avisó en la app y por email.")

    @action(description="Aprobar")
    def approve(self, request, queryset):
        self._set_status(request, queryset, SellerStatus.APPROVED)

    @action(description="Rechazar")
    def reject(self, request, queryset):
        self._set_status(request, queryset, SellerStatus.REJECTED)

    @action(description="Suspender (oculta sus productos)")
    def suspend(self, request, queryset):
        self._set_status(request, queryset, SellerStatus.SUSPENDED)


class ProductPhotoInline(TabularInline):
    model = ProductPhoto
    extra = 0
    fields = ["preview", "image", "order"]
    readonly_fields = ["preview"]

    @display(description="foto")
    def preview(self, obj):
        return thumbnail_html(obj.image) if obj and obj.pk else "—"


@admin.register(Product)
class ProductAdmin(ModelAdmin):
    list_display = ["thumb", "title", "seller", "category", "price", "stock", "is_active", "is_hidden", "created_at"]
    list_display_links = ["thumb", "title"]
    list_filter = ["category", "is_active", "is_hidden", "seller__is_demo", "seller"]
    search_fields = ["title", "description", "seller__name"]
    autocomplete_fields = ["seller", "boat_classes"]
    inlines = [ProductPhotoInline]
    actions = ["hide", "unhide"]
    fieldsets = (
        (None, {"fields": ("seller", "title", "description", "category", "boat_classes", "price", "stock", "is_active")}),
        ("Moderación", {"fields": ("is_hidden", "hidden_reason"), "description": "Un producto oculto no se ve en la Tienda."}),
    )

    def get_queryset(self, request):
        return super().get_queryset(request).select_related("seller").prefetch_related("photos")

    @display(description="")
    def thumb(self, product):
        cover = product.cover
        return thumbnail_html(cover.image, size=40) if cover else "—"

    @action(description="Ocultar de la Tienda")
    def hide(self, request, queryset):
        messages.warning(request, f"{queryset.update(is_hidden=True)} producto(s) ocultos.")

    @action(description="Volver a mostrar")
    def unhide(self, request, queryset):
        messages.success(request, f"{queryset.update(is_hidden=False, hidden_reason='')} producto(s) visibles.")


class OrderItemInline(TabularInline):
    model = OrderItem
    extra = 0
    can_delete = False
    fields = ["title", "unit_price", "quantity", "product"]
    readonly_fields = fields

    def has_add_permission(self, request, obj=None):
        return False


@admin.register(Order)
class OrderAdmin(ModelAdmin):
    list_display = ["number_display", "created_at", "buyer", "seller_name", "total", "commission", "status_badge", "claim_flag", "released_at"]
    list_filter = ["status", ("claimed_at", admin.EmptyFieldListFilter), ("released_at", admin.EmptyFieldListFilter), "seller"]
    search_fields = ["id", "buyer__email", "buyer_email", "seller_name", "tracking_number", "stripe_payment_intent_id"]
    date_hierarchy = "created_at"
    inlines = [OrderItemInline]
    actions = ["release", "refund"]
    readonly_fields = [
        f.name for f in Order._meta.fields if f.name not in ("id",)
    ]
    fieldsets = (
        (None, {"fields": ("status", "buyer", "buyer_email", "seller", "seller_name")}),
        ("Importes", {"fields": ("currency", "subtotal", "shipping_cost", "total", "commission")}),
        (
            "Entrega",
            {"fields": ("shipping_kind", "shipping_name", "ship_to_name", "ship_to_address", "ship_to_phone", "carrier", "tracking_number", "seller_note")},
        ),
        ("Reclamo", {"fields": ("claim", "claimed_at")}),
        ("Fechas", {"fields": ("created_at", "paid_at", "shipped_at", "delivered_at", "released_at", "canceled_at")}),
        (
            "Stripe",
            {
                "fields": ("stripe_session_id", "stripe_payment_intent_id", "stripe_charge_id", "stripe_transfer_id", "stripe_refund_id"),
                "description": "El comprador le paga a MSAIL; al vendedor se le transfiere lo suyo (menos la comisión) cuando "
                "el comprador confirma que le llegó o pasan los días de garantía sin reclamos. "
                "Con un reclamo, el pago queda frenado hasta que lo resuelvas con las acciones «Pagarle al vendedor» o «Reembolsar».",
            },
        ),
    )

    def has_add_permission(self, request):
        return False

    def get_queryset(self, request):
        return super().get_queryset(request).select_related("buyer")

    @display(description="pedido", ordering="id")
    def number_display(self, order):
        return order.number

    @display(
        description="estado",
        label={
            "Esperando el pago": "info",
            "Pagado": "warning",
            "Enviado": "primary",
            "Recibido": "success",
            "Cancelado": "info",
            "Reembolsado": "danger",
        },
    )
    def status_badge(self, order):
        return order.get_status_display()

    @display(description="reclamo", boolean=True)
    def claim_flag(self, order):
        return bool(order.claimed_at)

    @action(description="Pagarle al vendedor (cierra el reclamo)")
    def release(self, request, queryset):
        done, failed = 0, 0
        for order in queryset.filter(status__in=[OrderStatus.PAID, OrderStatus.SHIPPED, OrderStatus.DELIVERED], released_at__isnull=True):
            Order.objects.filter(pk=order.pk).update(claimed_at=None)
            order.refresh_from_db()
            if order.status != OrderStatus.DELIVERED:
                order = services.confirm_delivery(order)
            else:
                services.release_payment(order)
            order.refresh_from_db()
            if order.released_at:
                done += 1
            else:
                failed += 1
        messages.success(request, f"{done} pedido(s) pagados al vendedor.")
        if failed:
            messages.error(request, f"{failed} no se pudieron transferir en Stripe: se reintenta solo cada día.")

    @action(description="Reembolsar al comprador")
    def refund(self, request, queryset):
        done = 0
        for order in queryset.filter(status__in=[OrderStatus.PAID, OrderStatus.SHIPPED, OrderStatus.DELIVERED]):
            try:
                services.refund(order)
                done += 1
            except (services.OrderError, stripe.StripeError) as exc:
                messages.error(request, f"{order.number}: {exc}")
        messages.success(request, f"{done} pedido(s) reembolsados.")
