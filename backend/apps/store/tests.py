from datetime import timedelta
from decimal import Decimal
from io import StringIO
from unittest import mock

from django.contrib.auth import get_user_model
from django.core import mail
from django.core.management import call_command
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.geo.models import Country
from apps.moderation.models import Block
from apps.notifications.models import Notification
from apps.notifications.push import link_for
from apps.premium.tests import signed
from apps.sailing.models import BoatClass
from config.dashboard import store_stats

from . import services
from .models import Order, OrderStatus, Product, Seller, SellerStatus, ShippingOption

User = get_user_model()
STRIPE = "apps.premium.stripe._call"


def make_user(email, **extra):
    extra.setdefault("email_verified", True)  # comprar y abrir una tienda piden el email verificado
    return User.objects.create_user(email=email, password="clave-segura-123", **extra)


class StoreBase(APITestCase):
    def setUp(self):
        self.ar = Country.objects.create(iso_code="AR", name_es="Argentina", name_en="Argentina", continent="SA")
        self.us = Country.objects.create(iso_code="US", name_es="Estados Unidos", name_en="United States", continent="NA")
        self.ilca = BoatClass.objects.create(name="ILCA 7", slug="ilca-7", category="dinghy")
        self.opti = BoatClass.objects.create(name="Optimist", slug="optimist", category="dinghy")
        self.owner = make_user("velas@example.com")
        self.buyer = make_user("ana@example.com")
        self.seller = Seller.objects.create(
            user=self.owner,
            name="Velería",
            country=self.ar,
            email="velas@example.com",
            status=SellerStatus.APPROVED,
            stripe_account_id="acct_1",
            stripe_ready=True,
        )
        self.ship = ShippingOption.objects.create(seller=self.seller, name="Envío", price=Decimal("10"))
        self.product = Product.objects.create(seller=self.seller, title="Vela ILCA", category="sails", price=Decimal("100"), stock=3)
        self.product.boat_classes.set([self.ilca])
        self.universal = Product.objects.create(seller=self.seller, title="Guantes", category="sportswear", price=Decimal("20"))


class CatalogTests(StoreBase):
    def test_only_approved_sellers_with_payments_ready_are_listed(self):
        pending = Seller.objects.create(user=make_user("p@x.com"), name="Nueva", country=self.ar, email="p@x.com", stripe_ready=True)
        Product.objects.create(seller=pending, title="Oculto 1", price=5)
        unready = Seller.objects.create(
            user=make_user("u@x.com"), name="Sin Stripe", country=self.ar, email="u@x.com", status=SellerStatus.APPROVED
        )
        Product.objects.create(seller=unready, title="Oculto 2", price=5)
        Product.objects.create(seller=self.seller, title="Pausado", price=5, is_active=False)
        Product.objects.create(seller=self.seller, title="Moderado", price=5, is_hidden=True)
        titles = {p["title"] for p in self.client.get("/api/store/products/").data["results"]}
        self.assertEqual(titles, {"Vela ILCA", "Guantes"})

    def test_class_filter_includes_universal_products(self):
        titles = {p["title"] for p in self.client.get("/api/store/products/?class=optimist").data["results"]}
        self.assertEqual(titles, {"Guantes"})
        titles = {p["title"] for p in self.client.get("/api/store/products/?class=ilca-7").data["results"]}
        self.assertEqual(titles, {"Vela ILCA", "Guantes"})
        self.assertEqual(len(self.client.get("/api/store/products/?q=vela").data["results"]), 1)
        self.assertEqual(len(self.client.get("/api/store/products/?category=sportswear").data["results"]), 1)

    def test_country_filter_and_options(self):
        other = Seller.objects.create(
            user=make_user("us@example.com"), name="US Sails", country=self.us, email="us@example.com",
            status=SellerStatus.APPROVED, stripe_account_id="acct_2", stripe_ready=True,
        )
        Product.objects.create(seller=other, title="Spinnaker", category="sails", price=Decimal("300"))
        titles = {p["title"] for p in self.client.get("/api/store/products/?country=us").data["results"]}
        self.assertEqual(titles, {"Spinnaker"})
        countries = self.client.get("/api/store/options/").data["countries"]
        self.assertEqual([(c["iso_code"], c["total"]) for c in countries], [("AR", 2), ("US", 1)])

    def test_search_ignores_accents_and_finds_the_shop_name(self):
        Product.objects.create(seller=self.seller, title="Cabo de Dyneema para escotín", price=12)
        search = lambda q: {p["title"] for p in self.client.get("/api/store/products/", {"q": q}).data["results"]}  # noqa: E731
        self.assertEqual(search("ESCOTIN dyneema"), {"Cabo de Dyneema para escotín"})
        self.assertEqual(search("escotín"), {"Cabo de Dyneema para escotín"})
        # El nombre de la tienda también se busca, y se actualiza si la tienda lo cambia.
        self.seller.name = "Velería Náutica Sur"
        self.seller.save()
        self.assertEqual(len(search("veleria nautica")), 3)

    def test_blocked_sellers_are_hidden(self):
        Block.objects.create(blocker=self.buyer, blocked=self.owner)
        self.client.force_authenticate(self.buyer)
        self.assertEqual(self.client.get("/api/store/products/").data["results"], [])

    @override_settings(STRIPE_SECRET_KEY="sk_test")
    def test_detail_and_options(self):
        data = self.client.get(f"/api/store/products/{self.product.pk}/").data
        self.assertTrue(data["can_buy"])
        self.assertEqual(data["shipping_options"][0]["name"], "Envío")
        self.assertEqual(data["currency"], "USD")
        options = self.client.get("/api/store/options/").data
        self.assertEqual({c["slug"] for c in options["classes"]}, {"ilca-7"})
        self.assertEqual(next(c for c in options["categories"] if c["key"] == "sails")["total"], 1)

    def test_demo_products_cannot_be_bought(self):
        out = StringIO()
        Country.objects.create(iso_code="BR", name_es="Brasil", name_en="Brazil", continent="SA")
        call_command("seed_demo_store", stdout=out)
        demo = Product.objects.filter(seller__is_demo=True).first()
        with override_settings(STRIPE_SECRET_KEY="sk_test"):
            self.assertFalse(self.client.get(f"/api/store/products/{demo.pk}/").data["can_buy"])
        self.assertTrue(self.client.get("/api/store/options/").data["has_demo"])
        call_command("seed_demo_store", "--remove", stdout=out)
        self.assertFalse(Seller.objects.filter(is_demo=True).exists())
        self.assertFalse(User.objects.filter(email__endswith="ejemplo.msail.invalid").exists())


@override_settings(STRIPE_SECRET_KEY="sk_test", STRIPE_WEBHOOK_SECRET="whsec_test", STORE_COMMISSION_PERCENT=10)
class PurchaseTests(StoreBase):
    def checkout(self, quantity=2):
        self.client.force_authenticate(self.buyer)
        with mock.patch(STRIPE, return_value={"id": "cs_1", "url": "https://checkout.stripe.com/c/1"}) as call:
            response = self.client.post(
                "/api/store/checkout/", {"product": self.product.pk, "quantity": quantity, "shipping_option": self.ship.pk}
            )
        return response, call

    def pay(self, order):
        session = {
            "id": "cs_1",
            "payment_status": "paid",
            "payment_intent": "pi_1",
            "metadata": {"order_id": str(order.pk)},
            "customer_details": {"name": "Ana", "phone": "+54 11 5555"},
            "collected_information": {
                "shipping_details": {"name": "Ana Pérez", "address": {"line1": "Av. Libertador 1", "city": "Buenos Aires", "country": "AR"}}
            },
        }
        body, signature = signed({"type": "checkout.session.completed", "data": {"object": session}})
        with mock.patch(STRIPE, return_value={"latest_charge": "ch_1"}):
            response = self.client.post(
                "/api/premium/stripe/webhook/", body, content_type="application/json", HTTP_STRIPE_SIGNATURE=signature
            )
        self.assertEqual(response.status_code, 200)
        order.refresh_from_db()
        return order

    def test_checkout_creates_order_with_commission_and_stripe_session(self):
        response, call = self.checkout()
        self.assertEqual(response.status_code, 200, response.data)
        order = Order.objects.get(pk=response.data["order"])
        self.assertEqual((order.subtotal, order.shipping_cost, order.total, order.commission), (200, 10, 210, 20))
        self.assertEqual(order.seller_payout, Decimal("190.00"))
        data = call.call_args.args[2]
        self.assertEqual(data["line_items[0][price_data][unit_amount]"], 10000)
        self.assertEqual(data["line_items[0][quantity]"], 2)
        self.assertEqual(data["shipping_options[0][shipping_rate_data][fixed_amount][amount]"], 1000)
        self.assertEqual(data["shipping_address_collection[allowed_countries][0]"], "AR")
        self.assertEqual(data["payment_intent_data[transfer_group]"], f"order-{order.pk}")
        self.assertEqual(order.stripe_session_id, "cs_1")

    def test_checkout_rules(self):
        self.client.force_authenticate(self.owner)
        response = self.client.post("/api/store/checkout/", {"product": self.product.pk, "shipping_option": self.ship.pk})
        self.assertEqual(response.status_code, 400)  # no podés comprarte a vos mismo
        response, _ = self.checkout(quantity=5)
        self.assertEqual(response.status_code, 400)  # no hay stock
        with override_settings(STRIPE_SECRET_KEY=""):
            response, _ = self.checkout()
        self.assertEqual(response.status_code, 503)

    def test_full_flow_paid_shipped_received_releases_payment(self):
        response, _ = self.checkout()
        order = self.pay(Order.objects.get(pk=response.data["order"]))
        self.assertEqual(order.status, OrderStatus.PAID)
        self.assertEqual(order.stripe_charge_id, "ch_1")
        self.assertIn("Av. Libertador 1", order.ship_to_address)
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock, 1)
        self.assertTrue(Notification.objects.filter(user=self.owner, key=f"store:{order.pk}:paid").exists())
        self.assertEqual(link_for(Notification.objects.get(user=self.owner)), f"/store/orders/{order.pk}")
        self.assertEqual(len(mail.outbox), 0)  # los emails salen al confirmar la transacción

        # El comprador no ve la comisión; el vendedor sí.
        self.assertNotIn("commission", self.client.get(f"/api/store/orders/{order.pk}/").data)
        self.client.force_authenticate(self.owner)
        self.assertEqual(self.client.get(f"/api/store/orders/{order.pk}/").data["seller_payout"], "190.00")
        self.assertEqual(len(self.client.get("/api/store/orders/?role=seller").data["results"]), 1)

        response = self.client.post(f"/api/store/orders/{order.pk}/ship/", {"carrier": "Andreani", "tracking_number": "AB123"})
        self.assertEqual(response.data["status"], "shipped")
        self.assertEqual(self.client.post(f"/api/store/orders/{order.pk}/received/").status_code, 403)  # eso lo hace el comprador

        self.client.force_authenticate(self.buyer)
        with mock.patch(STRIPE, return_value={"id": "tr_1"}) as call:
            response = self.client.post(f"/api/store/orders/{order.pk}/received/")
        self.assertEqual(response.data["status"], "delivered")
        transfer = call.call_args.args[2]
        self.assertEqual((transfer["amount"], transfer["destination"], transfer["source_transaction"]), (19000, "acct_1", "ch_1"))
        order.refresh_from_db()
        self.assertEqual(order.stripe_transfer_id, "tr_1")
        self.assertIsNotNone(order.released_at)

    def test_claim_stops_automatic_release_and_refund_restores_stock(self):
        response, _ = self.checkout()
        order = self.pay(Order.objects.get(pk=response.data["order"]))
        services.mark_shipped(order, "Correo", "X1")
        self.client.force_authenticate(self.buyer)
        self.assertEqual(self.client.post(f"/api/store/orders/{order.pk}/claim/", {"text": "corto"}).status_code, 400)
        response = self.client.post(f"/api/store/orders/{order.pk}/claim/", {"text": "Llegó la vela rota en la baluma."})
        self.assertTrue(response.data["has_claim"])
        Order.objects.filter(pk=order.pk).update(shipped_at=timezone.now() - timedelta(days=30))
        with mock.patch(STRIPE) as call:
            services.release_due()
        call.assert_not_called()
        with mock.patch(STRIPE, return_value={"id": "re_1"}):
            services.refund(order)
        order.refresh_from_db()
        self.assertEqual(order.status, OrderStatus.REFUNDED)
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock, 3)

    def test_release_due_closes_old_shipments_and_cancels_unpaid(self):
        response, _ = self.checkout(quantity=1)
        order = self.pay(Order.objects.get(pk=response.data["order"]))
        services.mark_shipped(order)
        Order.objects.filter(pk=order.pk).update(shipped_at=timezone.now() - timedelta(days=15))
        unpaid, _ = self.checkout(quantity=1)
        Order.objects.filter(pk=unpaid.data["order"]).update(created_at=timezone.now() - timedelta(days=2))
        with mock.patch(STRIPE, return_value={"id": "tr_9"}):
            result = services.release_due()
        self.assertEqual(result, {"closed": 1, "paid_retries": 0, "unpaid_canceled": 1})
        order.refresh_from_db()
        self.assertEqual((order.status, order.stripe_transfer_id), (OrderStatus.DELIVERED, "tr_9"))

    def test_seller_cancels_before_shipping_refunds(self):
        response, _ = self.checkout(quantity=1)
        order = self.pay(Order.objects.get(pk=response.data["order"]))
        self.client.force_authenticate(self.owner)
        with mock.patch(STRIPE, return_value={"id": "re_2"}) as call:
            response = self.client.post(f"/api/store/orders/{order.pk}/cancel/")
        self.assertEqual(response.data["status"], "refunded")
        self.assertEqual(call.call_args.args[1], "/refunds")

    def test_expired_checkout_cancels_order_and_stats(self):
        response, _ = self.checkout(quantity=1)
        order = Order.objects.get(pk=response.data["order"])
        body, signature = signed(
            {"type": "checkout.session.expired", "data": {"object": {"id": "cs_1", "metadata": {"order_id": str(order.pk)}}}}
        )
        self.client.post("/api/premium/stripe/webhook/", body, content_type="application/json", HTTP_STRIPE_SIGNATURE=signature)
        order.refresh_from_db()
        self.assertEqual(order.status, OrderStatus.CANCELED)
        self.assertEqual(store_stats()["orders"], 0)

    def test_seller_with_open_sales_cannot_delete_account(self):
        response, _ = self.checkout(quantity=1)
        self.pay(Order.objects.get(pk=response.data["order"]))
        self.client.force_authenticate(self.owner)
        response = self.client.post("/api/auth/delete-account/", {"password": "clave-segura-123"})
        self.assertEqual(response.status_code, 409)


@override_settings(STRIPE_SECRET_KEY="sk_test", FRONTEND_URL="https://app.test")
class SellerTests(StoreBase):
    def test_apply_then_approved_connects_stripe(self):
        user = make_user("nueva@example.com")
        self.client.force_authenticate(user)
        self.assertIsNone(self.client.get("/api/store/seller/").data)
        response = self.client.post(
            "/api/store/seller/", {"name": "Náutica Sur", "country": "US", "city": "Miami", "email": "ventas@sur.com"}
        )
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data["status"], "pending")
        self.assertEqual(self.client.post("/api/store/seller/stripe/").status_code, 403)  # todavía no está aprobada

        seller = Seller.objects.get(user=user)
        seller.status = SellerStatus.APPROVED
        seller.save()
        with mock.patch(STRIPE, side_effect=[{"id": "acct_9"}, {"url": "https://connect.stripe.com/setup/1"}]) as call:
            response = self.client.post("/api/store/seller/stripe/")
        self.assertEqual(response.data["url"], "https://connect.stripe.com/setup/1")
        account = call.call_args_list[0].args[2]
        self.assertEqual(account["country"], "US")
        self.assertNotIn("tos_acceptance[service_agreement]", account)  # mismo país que la plataforma
        self.assertEqual(call.call_args_list[1].args[2]["return_url"], "https://app.test/store/seller?stripe=done")

        # Al volver de Stripe se fija si ya terminó.
        with mock.patch(STRIPE, return_value={"details_submitted": True, "capabilities": {"transfers": "active"}}):
            self.assertTrue(self.client.get("/api/store/seller/").data["stripe_ready"])

    def test_foreign_seller_gets_recipient_agreement(self):
        self.seller.stripe_account_id = ""
        self.seller.stripe_ready = False
        self.seller.save()
        self.client.force_authenticate(self.owner)
        with mock.patch(STRIPE, side_effect=[{"id": "acct_2"}, {"url": "https://connect.stripe.com/setup/2"}]) as call:
            self.client.post("/api/store/seller/stripe/")
        self.assertEqual(call.call_args_list[0].args[2]["tos_acceptance[service_agreement]"], "recipient")

    def test_products_and_shipping_crud(self):
        self.client.force_authenticate(self.owner)
        response = self.client.post(
            "/api/store/seller/products/",
            {"title": "Botavara", "category": "other", "price": "150", "boat_classes": ["optimist"]},
            format="json",
        )
        self.assertEqual(response.status_code, 201, response.data)
        pk = response.data["id"]
        self.assertEqual(response.data["boat_classes"], ["optimist"])
        response = self.client.patch(f"/api/store/seller/products/{pk}/", {"is_active": False}, format="json")
        self.assertFalse(response.data["is_active"])
        self.assertEqual(len(self.client.get("/api/store/seller/products/").data), 3)
        response = self.client.post(
            "/api/store/seller/shipping/", {"kind": "pickup", "name": "Retiro en la regata", "price": "0"}, format="json"
        )
        self.assertEqual(response.status_code, 201, response.data)
        # Nadie más toca los productos de la tienda.
        self.client.force_authenticate(self.buyer)
        self.assertEqual(self.client.patch(f"/api/store/seller/products/{pk}/", {"price": "1"}, format="json").status_code, 404)
        self.assertEqual(self.client.post("/api/store/seller/products/", {"title": "x", "price": "5"}).status_code, 400)

    def test_admin_approval_notifies_seller(self):
        seller = Seller.objects.create(user=make_user("b@x.com"), name="Boyas", country=self.ar, email="b@x.com")
        seller.status = SellerStatus.APPROVED
        seller.save()
        services.notify_seller_review(seller)
        notification = Notification.objects.get(user=seller.user)
        self.assertIn("aprobada", notification.title)
        self.assertEqual(link_for(notification), "/store/seller")


class AdminTests(TestCase):
    def test_store_admin_pages_load(self):
        admin = User.objects.create_superuser(email="admin@x.com", password="clave-segura-123")
        self.client.force_login(admin)
        for url in ["/admin/store/seller/", "/admin/store/product/", "/admin/store/order/", "/admin/store/seller/add/", "/admin/"]:
            self.assertEqual(self.client.get(url).status_code, 200, url)
