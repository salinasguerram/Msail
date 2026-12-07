"""Lo que pasa con un pedido: se crea, se paga, se envía, llega (y se le paga al vendedor), o se cancela y reembolsa."""

import logging
from datetime import timedelta

from django.conf import settings
from django.core.mail import EmailMessage, get_connection
from django.db import transaction
from django.db.models import F
from django.utils import timezone, translation
from django.utils.translation import gettext as _

from apps.notifications.models import Notification, NotificationKind

from . import stripe
from .models import Order, OrderItem, OrderStatus, Product, ShippingKind, money

logger = logging.getLogger(__name__)


class OrderError(Exception):
    """No se puede hacer eso con el pedido (el mensaje se le muestra al usuario)."""


def _language(user):
    """Idioma de los avisos para ese usuario (inglés si lo eligió; si no, español)."""
    return "en" if user and (user.preferred_language or "").startswith("en") else "es"


def _link(order):
    """Link al pedido en la app web, para los emails."""
    return f"{settings.FRONTEND_URL.rstrip('/')}/store/orders/{order.pk}"


def _send(messages):
    """Manda los emails sin frenar el pedido si el servidor de correo falla."""
    if messages:
        get_connection(fail_silently=True).send_messages(messages)


def notify(order, user, event, title, body, email=None):
    """Aviso en la app (y push) para `user`, y el mismo texto por email a `email` si se indica."""
    if user:
        Notification.objects.get_or_create(
            user=user,
            key=f"store:{order.pk}:{event}",
            defaults={"kind": NotificationKind.STORE, "title": title[:200], "body": body[:300]},
        )
    if email:
        text = "\n\n".join([body, _("Ver el pedido: %(link)s") % {"link": _link(order)}])
        message = EmailMessage(f"MSAIL LEAGUE · {title}", text, settings.DEFAULT_FROM_EMAIL, [email])
        transaction.on_commit(lambda: _send([message]))


def _to_seller(order, event, title, body):
    """Aviso al vendedor, en su idioma (title y body son funciones para traducirlos recién ahí)."""
    seller = order.seller
    if not seller:
        return
    with translation.override(_language(seller.user)):
        notify(order, seller.user, event, str(title()), str(body()), email=seller.email)


def _to_buyer(order, event, title, body):
    """Aviso al comprador, en su idioma."""
    with translation.override(_language(order.buyer)):
        notify(order, order.buyer, event, str(title()), str(body()), email=order.buyer_email)


# --- Vendedores ------------------------------------------------------------------------------------------------------


def notify_new_seller(seller):
    """Aviso al equipo de una tienda nueva para aprobar."""
    team = settings.STORE_ORDERS_EMAIL
    if not team:
        return
    body = "\n".join(
        [
            f"{seller.name} · {seller.city}, {seller.country.name_es}",
            f"{seller.user.email} · {seller.email} {seller.phone}",
            seller.website,
            "",
            seller.description,
            "",
            "Aprobala o rechazala en el panel: Tienda → Vendedores.",
        ]
    )
    message = EmailMessage(f"MSAIL · Tienda nueva para aprobar: {seller.name}", body, settings.DEFAULT_FROM_EMAIL, [team])
    transaction.on_commit(lambda: _send([message]))


def notify_seller_review(seller):
    """Aviso al vendedor cuando el equipo aprueba, rechaza o suspende su tienda."""
    from .models import SellerStatus

    with translation.override(_language(seller.user)):
        if seller.status == SellerStatus.APPROVED:
            title = _("¡Tu tienda %(name)s fue aprobada!") % {"name": seller.name}
            body = _("Conectá tu cuenta de Stripe para cobrar y cargá tus productos.")
        elif seller.status == SellerStatus.REJECTED:
            title = _("Tu tienda %(name)s no fue aprobada") % {"name": seller.name}
            body = seller.review_note or _("Escribinos si querés más información.")
        else:
            title = _("Tu tienda %(name)s está suspendida") % {"name": seller.name}
            body = seller.review_note or _("Tus productos no se ven en la Tienda. Escribinos para resolverlo.")
        Notification.objects.get_or_create(
            user=seller.user,
            key=f"seller:{seller.pk}:{seller.status}:{timezone.now():%Y%m%d%H%M}",
            defaults={"kind": NotificationKind.STORE, "title": title[:200], "body": body[:300]},
        )
        text = "\n\n".join([body, f"{settings.FRONTEND_URL.rstrip('/')}/store/seller"])
    message = EmailMessage(f"MSAIL LEAGUE · {title}", text, settings.DEFAULT_FROM_EMAIL, [seller.email])
    transaction.on_commit(lambda: _send([message]))


# --- Comprar -------------------------------------------------------------------------------------------------------


@transaction.atomic
def create_order(buyer, product, quantity, option):
    """Pedido pendiente de pago (un producto, de un vendedor). El precio y la entrega quedan copiados."""
    product = Product.objects.select_for_update().select_related("seller").get(pk=product.pk)
    seller = product.seller
    if not seller.can_sell or seller.is_demo or not product.is_active or product.is_hidden:
        raise OrderError(_("Este producto no está a la venta."))
    if seller.user_id == buyer.id:
        raise OrderError(_("No podés comprar tus propios productos."))
    if option.seller_id != seller.pk or not option.is_active:
        raise OrderError(_("Elegí una forma de entrega de este vendedor."))
    if product.stock is not None and product.stock < quantity:
        raise OrderError(_("No hay stock suficiente (quedan %(stock)s).") % {"stock": product.stock})
    subtotal = money(product.price * quantity)
    order = Order.objects.create(
        buyer=buyer,
        seller=seller,
        seller_name=seller.name,
        buyer_email=buyer.email,
        currency=settings.STORE_CURRENCY,
        subtotal=subtotal,
        shipping_cost=money(option.price),
        total=money(subtotal + option.price),
        commission=money(subtotal * seller.commission / 100),
        shipping_kind=option.kind,
        shipping_name=option.name,
    )
    OrderItem.objects.create(order=order, product=product, title=product.title, unit_price=product.price, quantity=quantity)
    return order


def _address(details):
    """Dirección de envío que cargó el comprador en Stripe, en líneas de texto."""
    address = (details or {}).get("address") or {}
    lines = [
        address.get("line1"),
        address.get("line2"),
        " ".join(p for p in [address.get("postal_code"), address.get("city")] if p),
        address.get("state"),
        address.get("country"),
    ]
    return "\n".join(line for line in lines if line)


@transaction.atomic
def mark_paid(order, session):
    """Stripe avisó que se pagó: se descuenta el stock y se les avisa al vendedor y al comprador."""
    order = Order.objects.select_for_update().get(pk=order.pk)
    if order.paid_at:
        return order  # aviso repetido
    order.status = OrderStatus.PAID
    order.paid_at = timezone.now()
    order.stripe_session_id = session.get("id") or order.stripe_session_id
    order.stripe_payment_intent_id = session.get("payment_intent") or ""
    customer = session.get("customer_details") or {}
    shipping = (session.get("collected_information") or {}).get("shipping_details") or session.get("shipping_details") or {}
    order.ship_to_name = (shipping.get("name") or customer.get("name") or "")[:120]
    order.ship_to_address = _address(shipping) if order.shipping_kind == ShippingKind.SHIPPING else ""
    order.ship_to_phone = (customer.get("phone") or "")[:40]
    if order.stripe_payment_intent_id:
        try:
            order.stripe_charge_id = stripe.charge_id(order.stripe_payment_intent_id)
        except stripe.StripeError:
            logger.exception("No se pudo leer el cargo del pedido %s", order.pk)
    order.save()
    for item in order.items.all():
        if item.product_id:
            Product.objects.filter(pk=item.product_id, stock__isnull=False).update(stock=F("stock") - item.quantity)
            Product.objects.filter(pk=item.product_id, stock__lt=0).update(stock=0)
    summary = ", ".join(str(i) for i in order.items.all())
    _to_seller(
        order,
        "paid",
        lambda: _("Venta nueva: %(number)s") % {"number": order.number},
        lambda: _("%(items)s. Preparalo y cargá el envío en la app.") % {"items": summary},
    )
    _to_buyer(
        order,
        "paid",
        lambda: _("Compra confirmada: %(number)s") % {"number": order.number},
        lambda: _("%(seller)s ya recibió tu pedido: %(items)s.") % {"seller": order.seller_name, "items": summary},
    )
    return order


@transaction.atomic
def cancel_unpaid(order):
    """Pedido que no se pagó (la página de pago venció o el comprador lo canceló)."""
    order = Order.objects.select_for_update().get(pk=order.pk)
    if order.status != OrderStatus.PENDING:
        return order
    order.status = OrderStatus.CANCELED
    order.canceled_at = timezone.now()
    order.save(update_fields=["status", "canceled_at"])
    return order


# --- Después de pagar -------------------------------------------------------------------------------------------------


@transaction.atomic
def mark_shipped(order, carrier="", tracking_number="", note=""):
    """El vendedor despachó (o dejó listo para retirar): se avisa al comprador y empieza a correr el plazo."""
    order = Order.objects.select_for_update().get(pk=order.pk)
    if order.status != OrderStatus.PAID:
        raise OrderError(_("Este pedido no está para enviar."))
    order.status = OrderStatus.SHIPPED
    order.shipped_at = timezone.now()
    order.carrier, order.tracking_number, order.seller_note = carrier[:80], tracking_number[:120], note[:300]
    order.save()
    pickup = order.shipping_kind == ShippingKind.PICKUP
    _to_buyer(
        order,
        "shipped",
        lambda: (_("Tu pedido %(number)s está listo para retirar") if pickup else _("Tu pedido %(number)s está en camino"))
        % {"number": order.number},
        lambda: " ".join(
            p
            for p in [
                _("Seguimiento: %(carrier)s %(tracking)s.") % {"carrier": carrier, "tracking": tracking_number} if tracking_number else "",
                note,
                _("Cuando lo tengas, confirmalo en la app."),
            ]
            if p
        ),
    )
    return order


@transaction.atomic
def confirm_delivery(order, automatic=False):
    """El comprador confirma que le llegó (o pasaron los días de garantía): se le paga al vendedor."""
    order = Order.objects.select_for_update().get(pk=order.pk)
    if order.status not in (OrderStatus.PAID, OrderStatus.SHIPPED):
        raise OrderError(_("Este pedido ya está cerrado."))
    order.status = OrderStatus.DELIVERED
    order.delivered_at = timezone.now()
    order.save(update_fields=["status", "delivered_at"])
    if automatic:
        _to_buyer(
            order,
            "auto-delivered",
            lambda: _("Cerramos tu pedido %(number)s") % {"number": order.number},
            lambda: _("Pasaron %(days)s días desde el envío sin reclamos.") % {"days": settings.STORE_RELEASE_DAYS},
        )
    if not order.is_open_claim:
        release_payment(order)
    return order


def release_payment(order):
    """Le transfiere al vendedor lo suyo. Si Stripe falla, queda pendiente y se reintenta en la tarea diaria."""
    if order.released_at or order.status != OrderStatus.DELIVERED or not order.seller:
        return False
    try:
        order.stripe_transfer_id = stripe.transfer(order)
    except stripe.StripeError:
        logger.exception("No se pudo transferir el pedido %s", order.pk)
        return False
    order.released_at = timezone.now()
    order.save(update_fields=["stripe_transfer_id", "released_at"])
    _to_seller(
        order,
        "released",
        lambda: _("Te pagamos el pedido %(number)s") % {"number": order.number},
        lambda: _("%(amount)s %(currency)s ya están en tu cuenta de Stripe.")
        % {"amount": order.seller_payout, "currency": order.currency},
    )
    return True


@transaction.atomic
def open_claim(order, text):
    """El comprador reclama antes de que se libere el pago: se frena la liberación y se avisa al equipo."""
    order = Order.objects.select_for_update().get(pk=order.pk)
    if order.released_at or order.status not in (OrderStatus.PAID, OrderStatus.SHIPPED, OrderStatus.DELIVERED):
        raise OrderError(_("Este pedido ya está cerrado: escribinos por email."))
    order.claim = text[:2000]
    order.claimed_at = timezone.now()
    order.save(update_fields=["claim", "claimed_at"])
    _to_seller(
        order,
        "claim",
        lambda: _("Reclamo en el pedido %(number)s") % {"number": order.number},
        lambda: _("El comprador escribió: %(text)s") % {"text": text[:200]},
    )
    team = settings.STORE_ORDERS_EMAIL
    if team:
        body = f"Pedido {order.number} · {order.seller_name}\n\n{text}\n\n{settings.FRONTEND_URL.rstrip('/')}"
        message = EmailMessage(f"MSAIL · Reclamo en el pedido {order.number}", body, settings.DEFAULT_FROM_EMAIL, [team])
        transaction.on_commit(lambda: _send([message]))
    return order


@transaction.atomic
def refund(order, by_seller=False):
    """Devuelve el dinero al comprador y repone el stock."""
    order = Order.objects.select_for_update().get(pk=order.pk)
    if order.status not in (OrderStatus.PAID, OrderStatus.SHIPPED, OrderStatus.DELIVERED):
        raise OrderError(_("Este pedido no se puede reembolsar."))
    if by_seller and order.status != OrderStatus.PAID:
        raise OrderError(_("Ya lo enviaste: si hay que devolverlo, escribinos."))
    order.stripe_refund_id = stripe.refund(order)
    order.status = OrderStatus.REFUNDED
    order.canceled_at = timezone.now()
    order.save(update_fields=["stripe_refund_id", "status", "canceled_at"])
    for item in order.items.all():
        if item.product_id:
            Product.objects.filter(pk=item.product_id, stock__isnull=False).update(stock=F("stock") + item.quantity)
    _to_buyer(
        order,
        "refunded",
        lambda: _("Te devolvimos el pedido %(number)s") % {"number": order.number},
        lambda: (_("%(seller)s canceló el pedido.") % {"seller": order.seller_name} if by_seller else "")
        + " "
        + _("El reembolso de %(amount)s %(currency)s puede tardar unos días en verse en tu tarjeta.")
        % {"amount": order.total, "currency": order.currency},
    )
    if not by_seller:
        _to_seller(
            order,
            "refunded",
            lambda: _("Se reembolsó el pedido %(number)s") % {"number": order.number},
            lambda: _("El equipo de MSAIL le devolvió el dinero al comprador."),
        )
    return order


def release_due(now=None):
    """Tarea diaria: cierra los pedidos enviados hace más de STORE_RELEASE_DAYS días sin reclamos y reintenta pagos."""
    now = now or timezone.now()
    due = Order.objects.filter(
        status=OrderStatus.SHIPPED, shipped_at__lte=now - timedelta(days=settings.STORE_RELEASE_DAYS), claimed_at__isnull=True
    )
    closed = 0
    for order in due:
        confirm_delivery(order, automatic=True)
        closed += 1
    retried = 0
    for order in Order.objects.filter(status=OrderStatus.DELIVERED, released_at__isnull=True, claimed_at__isnull=True):
        retried += release_payment(order)
    # Pedidos que quedaron sin pagar más de un día (la página de pago de Stripe vence a las 24 horas).
    stale = Order.objects.filter(status=OrderStatus.PENDING, created_at__lte=now - timedelta(days=1))
    canceled = stale.update(status=OrderStatus.CANCELED, canceled_at=now)
    return {"closed": closed, "paid_retries": retried, "unpaid_canceled": canceled}


# --- Avisos de Stripe -------------------------------------------------------------------------------------------------


def handle_event(event):
    """Avisos de Stripe que son de la Tienda (los de Premium los atiende apps.premium)."""
    from .models import Seller

    kind = event.get("type", "")
    obj = (event.get("data") or {}).get("object") or {}
    if kind == "account.updated":
        seller = Seller.objects.filter(stripe_account_id=obj.get("id")).first()
        if seller:
            stripe.sync_account(seller, obj)
        return seller
    order_id = (obj.get("metadata") or {}).get("order_id")
    if kind in ("checkout.session.completed", "checkout.session.async_payment_succeeded") and order_id:
        order = Order.objects.filter(pk=order_id).first()
        if order and obj.get("payment_status") == "paid":
            return mark_paid(order, obj)
        return order
    if kind in ("checkout.session.expired", "checkout.session.async_payment_failed") and order_id:
        order = Order.objects.filter(pk=order_id).first()
        return cancel_unpaid(order) if order else None
    if kind == "charge.refunded" and obj.get("payment_intent"):
        # Reembolso hecho directo desde el panel de Stripe.
        order = Order.objects.filter(stripe_payment_intent_id=obj["payment_intent"]).first()
        if order and obj.get("refunded") and order.status != OrderStatus.REFUNDED:
            order.status = OrderStatus.REFUNDED
            order.canceled_at = timezone.now()
            order.save(update_fields=["status", "canceled_at"])
        return order
    return None
