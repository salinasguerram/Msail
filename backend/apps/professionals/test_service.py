"""Publicar servicio: el profesional pide su ficha, el equipo la revisa y él responde sus pedidos desde la app."""

from io import StringIO
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core import mail
from django.core.management import call_command
from django.test import override_settings
from rest_framework.test import APITestCase

from apps.geo.models import Country
from apps.notifications.models import Notification, NotificationKind
from apps.notifications.push import link_for

from .models import Professional, QuoteRequest, QuoteStatus, ServiceStatus
from .quotes import notify_service_review, quote_created

User = get_user_model()

PALMA = [{"name": "Palma", "subtitle": "Mallorca, España", "kind": "city", "country": "ES", "lat": 39.57, "lng": 2.65}]


def service(**extra):
    data = {
        "name": "Jarcia Palma",
        "headline": "Rigging de regata y crucero",
        "description": "Cambio de jarcia fija y de labor.",
        "specialties": ["rigging"],
        "country": "ES",
        "city": "Palma",
        "email": "jarcia@example.com",
    }
    data.update(extra)
    return data


@override_settings(QUOTE_REQUESTS_EMAIL="equipo@msail.test")
@patch("apps.map.places.search_places", return_value=PALMA)
class PublishServiceTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("seed_base", stdout=StringIO())
        cls.pro = User.objects.create_user(email="pro@example.com", password="vela-segura-123", first_name="Juan", email_verified=True)
        cls.sailor = User.objects.create_user(email="ana@example.com", password="vela-segura-123", first_name="Ana", email_verified=True)

    def setUp(self):
        self.client.force_authenticate(self.pro)

    def publish(self, **extra):
        with self.captureOnCommitCallbacks(execute=True):
            return self.client.post("/api/professionals/mine/", service(**extra), format="json")

    def test_publish_stays_pending_hidden_and_located(self, _places):
        self.assertIsNone(self.client.get("/api/professionals/mine/").data)
        response = self.publish()
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data["status"], "pending")
        self.assertTrue(response.data["on_map"])
        pro = Professional.objects.get(owner=self.pro)
        self.assertEqual((pro.slug, pro.is_published, pro.verified), ("jarcia-palma", False, True))
        self.assertEqual(float(pro.latitude), 39.57)
        # No se ve en el directorio ni en el planeta hasta que el equipo lo apruebe.
        self.assertEqual(self.client.get("/api/professionals/jarcia-palma/").status_code, 404)
        self.assertIn("rigging", pro.search_text)
        self.assertTrue(any("Servicio nuevo para revisar" in m.subject for m in mail.outbox))

    def test_needs_verified_email_and_one_per_user(self, _places):
        self.pro.email_verified = False
        self.pro.save()
        self.assertEqual(self.publish().status_code, 403)
        self.pro.email_verified = True
        self.pro.save()
        self.assertEqual(self.publish().status_code, 201)
        self.assertEqual(self.publish(name="Otra").status_code, 409)

    def test_validation(self, _places):
        response = self.publish(specialties=[], email="", city=" ")
        self.assertEqual(response.status_code, 400)
        self.assertIn("specialties", response.data)
        self.assertIn("city", response.data)
        response = self.publish(email="", phone="", whatsapp="", website="")
        self.assertIn("email", response.data)  # al menos un dato de contacto

    def test_slug_never_takes_an_api_path(self, _places):
        response = self.publish(name="Mine")
        self.assertEqual(response.data["slug"], "mine-2")

    def test_city_not_found_leaves_it_off_the_map(self, places):
        places.return_value = []
        response = self.publish()
        self.assertFalse(response.data["on_map"])

    def test_edit_relocates_when_the_city_changes(self, places):
        self.publish()
        places.return_value = [{**PALMA[0], "lat": 41.38, "lng": 2.17}]
        response = self.client.patch("/api/professionals/mine/", {"city": "Barcelona", "headline": "Nuevo"}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        pro = Professional.objects.get(owner=self.pro)
        self.assertEqual((pro.city, pro.headline, float(pro.latitude)), ("Barcelona", "Nuevo", 41.38))
        # Editar no cambia la revisión: sigue por aprobar.
        self.assertEqual(pro.review_status, ServiceStatus.PENDING)

    def test_cannot_touch_someone_elses_service(self, _places):
        self.publish()
        self.client.force_authenticate(self.sailor)
        self.assertEqual(self.client.patch("/api/professionals/mine/", {"name": "X"}, format="json").status_code, 404)
        self.assertEqual(Professional.objects.get(owner=self.pro).name, "Jarcia Palma")

    def test_approval_publishes_and_notifies(self, _places):
        self.publish()
        pro = Professional.objects.get(owner=self.pro)
        pro.review_status = ServiceStatus.APPROVED
        pro.is_published = True
        pro.save()
        with self.captureOnCommitCallbacks(execute=True):
            notify_service_review(pro)
        notification = Notification.objects.get(user=self.pro, kind=NotificationKind.SERVICE)
        self.assertIn("publicado", notification.title)
        self.assertEqual(link_for(notification), "/professionals/mine")
        self.assertEqual(self.client.get("/api/professionals/jarcia-palma/").status_code, 200)


@override_settings(QUOTE_REQUESTS_EMAIL="")
class ReceivedQuotesTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("seed_base", stdout=StringIO())
        es = Country.objects.get(iso_code="ES")
        cls.owner = User.objects.create_user(email="pro@example.com", password="vela-segura-123", email_verified=True)
        cls.sailor = User.objects.create_user(email="ana@example.com", password="vela-segura-123", first_name="Ana", email_verified=True)
        cls.other = User.objects.create_user(email="otro@example.com", password="vela-segura-123", email_verified=True)
        # Sin email en la ficha: el pedido le llega igual, a la app y al email de su cuenta.
        cls.pro = Professional.objects.create(name="Jarcia Palma", slug="jarcia-palma", country=es, city="Palma", owner=cls.owner)

    def make_quote(self):
        quote = QuoteRequest.objects.create(
            professional=self.pro, user=self.sailor, details="Cambiar obenques", contact_name="Ana", contact_email="ana@example.com"
        )
        with self.captureOnCommitCallbacks(execute=True):
            quote_created(quote)
        return quote

    def test_owner_gets_the_quote_in_the_app_and_by_email(self):
        quote = self.make_quote()
        quote.refresh_from_db()
        self.assertEqual(quote.status, QuoteStatus.SENT)
        notification = Notification.objects.get(user=self.owner, key=f"proquote:{quote.pk}")
        self.assertEqual(link_for(notification), "/professionals/mine/quotes")
        to_pro = next(m for m in mail.outbox if m.to == ["pro@example.com"])
        self.assertEqual(to_pro.reply_to, ["ana@example.com"])

    def test_owner_lists_and_answers(self):
        quote = self.make_quote()
        self.client.force_authenticate(self.owner)
        listed = self.client.get("/api/professionals/mine/quotes/").data["results"]
        self.assertEqual([q["contact_email"] for q in listed], ["ana@example.com"])
        self.assertEqual(self.client.post(f"/api/professionals/mine/quotes/{quote.pk}/answer/", {}, format="json").status_code, 400)
        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.post(
                f"/api/professionals/mine/quotes/{quote.pk}/answer/", {"response": "Son 800 € con materiales."}, format="json"
            )
        self.assertEqual(response.status_code, 200, response.data)
        quote.refresh_from_db()
        self.assertEqual((quote.status, quote.response), (QuoteStatus.ANSWERED, "Son 800 € con materiales."))
        self.assertTrue(Notification.objects.filter(user=self.sailor, kind=NotificationKind.QUOTE).exists())
        self.assertTrue(any(m.to == ["ana@example.com"] and "800" in m.body for m in mail.outbox))
        # Cerrarlo; después ya no se puede responder.
        self.client.post(f"/api/professionals/mine/quotes/{quote.pk}/answer/", {"close": True}, format="json")
        quote.refresh_from_db()
        self.assertEqual(quote.status, QuoteStatus.CLOSED)
        self.assertEqual(
            self.client.post(f"/api/professionals/mine/quotes/{quote.pk}/answer/", {"response": "Hola"}, format="json").status_code, 400
        )

    def test_others_cannot_see_or_answer(self):
        quote = self.make_quote()
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get("/api/professionals/mine/quotes/").data["results"], [])
        self.assertEqual(
            self.client.post(f"/api/professionals/mine/quotes/{quote.pk}/answer/", {"response": "Hola"}, format="json").status_code, 404
        )

    def test_owner_cannot_review_or_quote_itself(self):
        self.client.force_authenticate(self.owner)
        response = self.client.post("/api/professionals/jarcia-palma/reviews/", {"rating": 5}, format="json")
        self.assertEqual(response.status_code, 403)
