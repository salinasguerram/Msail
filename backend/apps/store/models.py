"""
Tienda de MSAIL (marketplace): tiendas y velerías aprobadas por MSAIL venden equipo náutico a los navegantes.

- Seller: la tienda de un usuario. La pide desde la app, el equipo la aprueba en el panel y el vendedor conecta su
  cuenta de Stripe (Stripe Connect) para cobrar.
- Product: lo que vende, con sus fotos y las clases de embarcación para las que sirve (vacío: para cualquiera).
- ShippingOption: cómo entrega cada vendedor (envío con su precio, o retiro en mano: en una regata, en la marina...).
- Order / OrderItem: una compra (de un solo vendedor). El comprador le paga a MSAIL con Stripe y MSAIL le transfiere
  al vendedor lo suyo (menos la comisión) recién cuando el comprador confirma que le llegó, o pasados unos días del
  envío sin reclamos. Así hay margen para reclamos y reembolsos.
"""

from decimal import ROUND_HALF_UP, Decimal

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils.translation import gettext_lazy as _

from apps.core.text import normalize


def money(value):
    return Decimal(value).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


class SellerStatus(models.TextChoices):
    PENDING = "pending", _("Por aprobar")
    APPROVED = "approved", _("Aprobada")
    REJECTED = "rejected", _("Rechazada")
    SUSPENDED = "suspended", _("Suspendida")


class Seller(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, verbose_name=_("usuario"), on_delete=models.CASCADE, related_name="seller")
    name = models.CharField(_("nombre de la tienda"), max_length=80)
    description = models.TextField(_("descripción"), blank=True, max_length=1000)
    country = models.ForeignKey("geo.Country", verbose_name=_("país"), on_delete=models.PROTECT, related_name="+")
    city = models.CharField(_("ciudad"), max_length=80, blank=True)
    email = models.EmailField(_("email de contacto"))
    phone = models.CharField(_("teléfono"), max_length=40, blank=True)
    website = models.URLField(_("sitio web"), blank=True)
    status = models.CharField(_("estado"), max_length=10, choices=SellerStatus.choices, default=SellerStatus.PENDING)
    review_note = models.CharField(
        _("nota para el vendedor"), max_length=300, blank=True, help_text=_("Se le muestra en la app (por ejemplo, por qué se rechazó).")
    )
    commission_percent = models.DecimalField(
        _("comisión (%)"),
        max_digits=4,
        decimal_places=1,
        null=True,
        blank=True,
        help_text=_("Vacío: la comisión general de la tienda."),
    )
    stripe_account_id = models.CharField(_("cuenta en Stripe"), max_length=80, blank=True)
    stripe_ready = models.BooleanField(
        _("cobros configurados"), default=False, help_text=_("Terminó de cargar sus datos en Stripe y puede recibir pagos.")
    )
    is_demo = models.BooleanField(
        _("de ejemplo"), default=False, help_text=_("Tienda inventada para mostrar la Tienda: sus productos no se pueden comprar.")
    )
    created_at = models.DateTimeField(_("pedida el"), auto_now_add=True)
    approved_at = models.DateTimeField(_("aprobada el"), null=True, blank=True)

    class Meta:
        verbose_name = _("vendedor")
        verbose_name_plural = _("vendedores")
        ordering = ["name"]
        # Reglas que también controla la base: ningún camino (panel, scripts, errores) puede guardar datos imposibles.
        constraints = [
            models.CheckConstraint(condition=models.Q(commission_percent__isnull=True) | models.Q(commission_percent__gte=0, commission_percent__lte=100), name="seller_commission_0_100"),
        ]

    def __str__(self):
        return self.name

    def save(self, *args, **kwargs):
        super().save(*args, **kwargs)
        # El nombre de la tienda está en el texto de búsqueda de sus productos: si cambia, se rehace.
        for product in self.products.all():
            product.refresh_search_text()

    @property
    def commission(self):
        """Porcentaje que se queda MSAIL de cada venta (sin contar el envío)."""
        if self.commission_percent is not None:
            return Decimal(self.commission_percent)
        return Decimal(str(settings.STORE_COMMISSION_PERCENT))

    @property
    def is_approved(self):
        return self.status == SellerStatus.APPROVED

    @property
    def can_sell(self):
        """Sus productos se ven en la Tienda: aprobada y con los cobros listos (o de ejemplo)."""
        return self.is_approved and (self.stripe_ready or self.is_demo)


class Category(models.TextChoices):
    """Las de la maqueta de Tienda de Miguel, más «Otros» para lo que no entra en ninguna."""

    SAILS = "sails", _("Velas")
    RIGGING = "rigging", _("Piezas de rigging")
    INSTRUMENTS = "instruments", _("Instrumentos")
    SPORTSWEAR = "sportswear", _("Ropa deportiva")
    SAILING_WEAR = "sailing_wear", _("Ropa náutica")
    OTHER = "other", _("Otros")


class ProductQuerySet(models.QuerySet):
    def visible(self):
        """Los que se ven en la Tienda."""
        return self.filter(
            Q(seller__stripe_ready=True) | Q(seller__is_demo=True),
            is_active=True,
            is_hidden=False,
            seller__status=SellerStatus.APPROVED,
            seller__user__is_active=True,
        )


class Product(models.Model):
    seller = models.ForeignKey(Seller, verbose_name=_("vendedor"), on_delete=models.CASCADE, related_name="products")
    title = models.CharField(_("nombre"), max_length=120)
    description = models.TextField(_("descripción"), blank=True, max_length=4000)
    category = models.CharField(_("categoría"), max_length=20, choices=Category.choices, default=Category.OTHER)
    boat_classes = models.ManyToManyField(
        "sailing.BoatClass",
        verbose_name=_("clases de embarcación"),
        blank=True,
        related_name="products",
        help_text=_("Para qué clases sirve. Vacío: para cualquier barco."),
    )
    price = models.DecimalField(_("precio"), max_digits=9, decimal_places=2)
    stock = models.PositiveIntegerField(_("stock"), null=True, blank=True, help_text=_("Vacío: sin límite."))
    is_active = models.BooleanField(_("publicado"), default=True, help_text=_("El vendedor lo pausa o lo publica."))
    is_hidden = models.BooleanField(_("oculto por MSAIL"), default=False)
    hidden_reason = models.CharField(_("motivo"), max_length=200, blank=True, help_text=_("Se le muestra al vendedor."))
    # Nombre, descripción y tienda sin tildes y en minúsculas, para que «velería» encuentre «Veleria» (y al revés).
    search_text = models.TextField(editable=False, blank=True, default="")
    created_at = models.DateTimeField(_("creado"), auto_now_add=True)
    updated_at = models.DateTimeField(_("actualizado"), auto_now=True)

    objects = ProductQuerySet.as_manager()

    class Meta:
        verbose_name = _("producto")
        verbose_name_plural = _("productos")
        ordering = ["-created_at"]
        # Reglas que también controla la base: ningún camino (panel, scripts, errores) puede guardar datos imposibles.
        constraints = [
            models.CheckConstraint(condition=models.Q(price__gt=0), name="product_price_positive"),
        ]

    def __str__(self):
        return self.title

    def build_search_text(self):
        return normalize(" ".join(p for p in [self.title, self.description, self.seller.name if self.seller_id else ""] if p))

    def refresh_search_text(self):
        """Recalcula el texto de búsqueda sin tocar el resto (ni la fecha de actualización)."""
        Product.objects.filter(pk=self.pk).update(search_text=self.build_search_text())

    def save(self, *args, **kwargs):
        self.search_text = self.build_search_text()
        super().save(*args, **kwargs)

    @property
    def in_stock(self):
        return self.stock is None or self.stock > 0

    @property
    def cover(self):
        photos = list(self.photos.all())  # usa el prefetch si lo hay
        return photos[0] if photos else None


class ProductPhoto(models.Model):
    MAX_PER_PRODUCT = 8

    product = models.ForeignKey(Product, verbose_name=_("producto"), on_delete=models.CASCADE, related_name="photos")
    image = models.ImageField(_("foto"), upload_to="store/")
    order = models.PositiveSmallIntegerField(_("orden"), default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = _("foto del producto")
        verbose_name_plural = _("fotos del producto")
        ordering = ["order", "id"]

    def __str__(self):
        return f"Foto {self.pk}"


class ShippingKind(models.TextChoices):
    SHIPPING = "shipping", _("Envío")
    PICKUP = "pickup", _("Retiro en mano")


class ShippingOption(models.Model):
    seller = models.ForeignKey(Seller, verbose_name=_("vendedor"), on_delete=models.CASCADE, related_name="shipping_options")
    kind = models.CharField(_("tipo"), max_length=10, choices=ShippingKind.choices, default=ShippingKind.SHIPPING)
    name = models.CharField(
        _("nombre"), max_length=80, help_text=_("Ej: «Envío a todo el país» o «Retiro en el Yacht Club, durante la regata»")
    )
    price = models.DecimalField(_("precio"), max_digits=8, decimal_places=2, default=0)
    days = models.CharField(_("demora"), max_length=60, blank=True, help_text=_("Ej: «3 a 5 días hábiles»"))
    countries = models.ManyToManyField(
        "geo.Country", verbose_name=_("países"), blank=True, related_name="+", help_text=_("A dónde envía. Vacío: solo a su país.")
    )
    is_active = models.BooleanField(_("activa"), default=True)

    class Meta:
        verbose_name = _("forma de entrega")
        verbose_name_plural = _("formas de entrega")
        ordering = ["kind", "price", "id"]
        # Reglas que también controla la base: ningún camino (panel, scripts, errores) puede guardar datos imposibles.
        constraints = [
            models.CheckConstraint(condition=models.Q(price__gte=0), name="shipping_price_not_negative"),
        ]

    def __str__(self):
        return self.name

    def country_codes(self):
        codes = [c.iso_code for c in self.countries.all()]
        return codes or [self.seller.country.iso_code]


class OrderStatus(models.TextChoices):
    PENDING = "pending", _("Esperando el pago")
    PAID = "paid", _("Pagado")
    SHIPPED = "shipped", _("Enviado")
    DELIVERED = "delivered", _("Recibido")
    CANCELED = "canceled", _("Cancelado")
    REFUNDED = "refunded", _("Reembolsado")


class Order(models.Model):
    buyer = models.ForeignKey(
        settings.AUTH_USER_MODEL, verbose_name=_("comprador"), on_delete=models.SET_NULL, null=True, related_name="store_orders"
    )
    seller = models.ForeignKey(Seller, verbose_name=_("vendedor"), on_delete=models.SET_NULL, null=True, related_name="orders")
    seller_name = models.CharField(_("tienda"), max_length=80)
    buyer_email = models.EmailField(_("email del comprador"))
    status = models.CharField(_("estado"), max_length=10, choices=OrderStatus.choices, default=OrderStatus.PENDING)
    currency = models.CharField(_("moneda"), max_length=3)
    subtotal = models.DecimalField(_("productos"), max_digits=10, decimal_places=2)
    shipping_cost = models.DecimalField(_("envío"), max_digits=8, decimal_places=2, default=0)
    total = models.DecimalField(_("total"), max_digits=10, decimal_places=2)
    commission = models.DecimalField(_("comisión de MSAIL"), max_digits=10, decimal_places=2)
    # Entrega (copiada al comprar: si el vendedor cambia sus opciones, el pedido no cambia).
    shipping_kind = models.CharField(_("entrega"), max_length=10, choices=ShippingKind.choices)
    shipping_name = models.CharField(_("forma de entrega"), max_length=80)
    ship_to_name = models.CharField(_("recibe"), max_length=120, blank=True)
    ship_to_address = models.TextField(_("dirección"), blank=True)
    ship_to_phone = models.CharField(_("teléfono"), max_length=40, blank=True)
    carrier = models.CharField(_("empresa de envío"), max_length=80, blank=True)
    tracking_number = models.CharField(_("número de seguimiento"), max_length=120, blank=True)
    seller_note = models.CharField(_("nota del vendedor"), max_length=300, blank=True)
    # Reclamo del comprador: frena la liberación del pago hasta que el equipo lo resuelva.
    claim = models.TextField(_("reclamo"), blank=True)
    claimed_at = models.DateTimeField(_("reclamó el"), null=True, blank=True)
    # Stripe
    stripe_session_id = models.CharField(_("pago (Checkout)"), max_length=120, blank=True, db_index=True)
    stripe_payment_intent_id = models.CharField(_("cobro (PaymentIntent)"), max_length=120, blank=True, db_index=True)
    stripe_charge_id = models.CharField(_("cargo"), max_length=120, blank=True)
    stripe_transfer_id = models.CharField(_("transferencia al vendedor"), max_length=120, blank=True)
    stripe_refund_id = models.CharField(_("reembolso"), max_length=120, blank=True)
    created_at = models.DateTimeField(_("creado"), auto_now_add=True)
    paid_at = models.DateTimeField(_("pagado"), null=True, blank=True)
    shipped_at = models.DateTimeField(_("enviado"), null=True, blank=True)
    delivered_at = models.DateTimeField(_("recibido"), null=True, blank=True)
    released_at = models.DateTimeField(_("pago liberado"), null=True, blank=True)
    canceled_at = models.DateTimeField(_("cancelado"), null=True, blank=True)

    class Meta:
        verbose_name = _("pedido")
        verbose_name_plural = _("pedidos")
        ordering = ["-created_at"]
        # Reglas que también controla la base: ningún camino (panel, scripts, errores) puede guardar datos imposibles.
        constraints = [
            models.CheckConstraint(condition=models.Q(subtotal__gte=0, shipping_cost__gte=0, commission__gte=0), name="order_amounts_not_negative"),
            models.CheckConstraint(condition=models.Q(total=models.F("subtotal") + models.F("shipping_cost")), name="order_total_is_subtotal_plus_shipping"),
            models.CheckConstraint(condition=models.Q(commission__lte=models.F("total")), name="order_commission_within_total"),
        ]
        indexes = [models.Index(fields=["status", "shipped_at"], name="order_status_shipped_idx")]

    def __str__(self):
        return self.number

    @property
    def number(self):
        return f"MS-{self.pk:05d}" if self.pk else "MS-?"

    @property
    def seller_payout(self):
        """Lo que recibe el vendedor: el total menos la comisión de MSAIL."""
        return money(self.total - self.commission)

    @property
    def is_open_claim(self):
        return bool(self.claimed_at) and self.status in (OrderStatus.PAID, OrderStatus.SHIPPED, OrderStatus.DELIVERED) and not self.released_at


class OrderItem(models.Model):
    order = models.ForeignKey(Order, verbose_name=_("pedido"), on_delete=models.CASCADE, related_name="items")
    product = models.ForeignKey(Product, verbose_name=_("producto"), on_delete=models.SET_NULL, null=True, related_name="+")
    title = models.CharField(_("producto"), max_length=120)
    unit_price = models.DecimalField(_("precio"), max_digits=9, decimal_places=2)
    quantity = models.PositiveSmallIntegerField(_("cantidad"), default=1)

    class Meta:
        verbose_name = _("producto del pedido")
        verbose_name_plural = _("productos del pedido")
        # Reglas que también controla la base: ningún camino (panel, scripts, errores) puede guardar datos imposibles.
        constraints = [
            models.CheckConstraint(condition=models.Q(quantity__gte=1, unit_price__gte=0), name="order_item_quantity_and_price"),
        ]

    def __str__(self):
        return f"{self.quantity} × {self.title}"

    @property
    def line_total(self):
        return money(self.unit_price * self.quantity)
