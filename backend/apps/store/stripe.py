"""
Cobros de la Tienda con Stripe Connect («cargos y transferencias separados»):

1. Cada vendedor tiene una cuenta Express de Stripe, que crea desde la app (Stripe le pide sus datos y su banco).
2. El comprador le paga a MSAIL con Stripe Checkout (tarjeta, Apple Pay, Google Pay).
3. Cuando el comprador confirma que le llegó (o pasan los días de garantía), MSAIL le transfiere al vendedor el total
   menos la comisión. Si hay que devolver, se reembolsa al comprador (y, si ya se había transferido, se le revierte
   la transferencia al vendedor).

Usa las mismas claves que Premium (STRIPE_SECRET_KEY y el webhook de Stripe).
"""

from django.conf import settings

from apps.premium import stripe as base
from apps.premium.stripe import StripeError, enabled  # noqa: F401  (se reexportan)


def _call(*args, **kwargs):
    return base._call(*args, **kwargs)


def cents(amount):
    return int((amount * 100).to_integral_value())


def create_account(seller):
    """Cuenta Express del vendedor en Stripe, solo para recibir transferencias de MSAIL."""
    data = {
        "type": "express",
        "country": seller.country.iso_code,
        "email": seller.email,
        "capabilities[transfers][requested]": "true",
        "business_profile[name]": seller.name,
        "business_profile[product_description]": "Equipo náutico vendido en la Tienda de MSAIL LEAGUE",
        "metadata[seller_id]": str(seller.pk),
    }
    if seller.country.iso_code != settings.STRIPE_PLATFORM_COUNTRY:
        # Vendedores de otro país que la plataforma: Stripe solo permite recibir transferencias («recipient»).
        data["tos_acceptance[service_agreement]"] = "recipient"
    return _call("POST", "/accounts", data, idempotency_key=f"seller-{seller.pk}-account")["id"]


def onboarding_url(seller, refresh_url, return_url):
    """Página de Stripe donde el vendedor carga (o completa) sus datos y su cuenta bancaria."""
    data = {"account": seller.stripe_account_id, "type": "account_onboarding", "refresh_url": refresh_url, "return_url": return_url}
    return _call("POST", "/account_links", data)["url"]


def dashboard_url(seller):
    """Panel Express del vendedor (ve sus transferencias y cambia su banco)."""
    return _call("POST", f"/accounts/{seller.stripe_account_id}/login_links")["url"]


def account_ready(account):
    capabilities = account.get("capabilities") or {}
    return bool(account.get("details_submitted")) and capabilities.get("transfers") == "active"


def sync_account(seller, account=None):
    """Actualiza si el vendedor ya puede recibir pagos. Devuelve True si cambió."""
    if not seller.stripe_account_id:
        return False
    account = account or _call("GET", f"/accounts/{seller.stripe_account_id}")
    ready = account_ready(account)
    if ready != seller.stripe_ready:
        seller.stripe_ready = ready
        seller.save(update_fields=["stripe_ready"])
        return True
    return False


def create_checkout(order, option, success_url, cancel_url):
    """Página de pago de Stripe para un pedido. Devuelve la sesión (id y url)."""
    currency = order.currency.lower()
    data = {
        "mode": "payment",
        "success_url": success_url,
        "cancel_url": cancel_url,
        "customer_email": order.buyer_email,
        "client_reference_id": str(order.buyer_id),
        "metadata[order_id]": str(order.pk),
        "payment_intent_data[transfer_group]": f"order-{order.pk}",
        "payment_intent_data[metadata][order_id]": str(order.pk),
        "payment_intent_data[description]": f"MSAIL {order.number} · {order.seller_name}",
        "shipping_options[0][shipping_rate_data][type]": "fixed_amount",
        "shipping_options[0][shipping_rate_data][display_name]": order.shipping_name[:100],
        "shipping_options[0][shipping_rate_data][fixed_amount][amount]": cents(order.shipping_cost),
        "shipping_options[0][shipping_rate_data][fixed_amount][currency]": currency,
        "phone_number_collection[enabled]": "true",
    }
    for i, item in enumerate(order.items.all()):
        data[f"line_items[{i}][quantity]"] = item.quantity
        data[f"line_items[{i}][price_data][currency]"] = currency
        data[f"line_items[{i}][price_data][unit_amount]"] = cents(item.unit_price)
        data[f"line_items[{i}][price_data][product_data][name]"] = item.title[:250]
        cover = item.product.cover if item.product else None
        if cover and cover.image.url.startswith("https://"):
            data[f"line_items[{i}][price_data][product_data][images][0]"] = cover.image.url
    if option.kind == "shipping":
        for i, code in enumerate(option.country_codes()):
            data[f"shipping_address_collection[allowed_countries][{i}]"] = code
    return _call("POST", "/checkout/sessions", data, idempotency_key=f"order-{order.pk}-checkout")


def charge_id(payment_intent_id):
    """El cargo de un cobro (para transferir de ese dinero aunque todavía no esté disponible en el saldo)."""
    intent = _call("GET", f"/payment_intents/{payment_intent_id}")
    charge = intent.get("latest_charge")
    return charge if isinstance(charge, str) else (charge or {}).get("id", "")


def transfer(order):
    """Le transfiere al vendedor lo suyo. Devuelve el ID de la transferencia."""
    data = {
        "amount": cents(order.seller_payout),
        "currency": order.currency.lower(),
        "destination": order.seller.stripe_account_id,
        "transfer_group": f"order-{order.pk}",
        "description": f"MSAIL {order.number}",
        "metadata[order_id]": str(order.pk),
    }
    if order.stripe_charge_id:
        data["source_transaction"] = order.stripe_charge_id
    return _call("POST", "/transfers", data, idempotency_key=f"order-{order.pk}-transfer")["id"]


def refund(order):
    """Devuelve todo al comprador; si ya se le había pagado al vendedor, se le revierte la transferencia."""
    if order.stripe_transfer_id:
        _call(
            "POST",
            f"/transfers/{order.stripe_transfer_id}/reversals",
            {"amount": cents(order.seller_payout)},
            idempotency_key=f"order-{order.pk}-reversal",
        )
    data = {"payment_intent": order.stripe_payment_intent_id, "metadata[order_id]": str(order.pk)}
    return _call("POST", "/refunds", data, idempotency_key=f"order-{order.pk}-refund")["id"]


def expire_checkout(order):
    """Cierra la página de pago de un pedido que se canceló antes de pagar."""
    try:
        _call("POST", f"/checkout/sessions/{order.stripe_session_id}/expire")
    except StripeError:
        pass  # ya vencida o pagada: el aviso de Stripe lo resuelve
