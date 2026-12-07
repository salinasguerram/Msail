from io import StringIO
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import override_settings
from rest_framework.test import APITestCase

from apps.events.models import Event, RaceTrack
from apps.geo.models import Country
from apps.marinas.models import Marina

from .models import Status, Subscription

User = get_user_model()


@override_settings(PREMIUM_GATE=True)
class PremiumGateTests(APITestCase):
    """Con el bloqueo prendido: mirar es libre; pedir amarre, comprar, vender y ver el contacto es Premium."""

    @classmethod
    def setUpTestData(cls):
        call_command("seed_base", stdout=StringIO())
        cls.marina = Marina.objects.create(
            name="Marina Test", slug="marina-test", country=Country.objects.get(iso_code="ES"), city="Palma",
            phone="+34 600 000 000", email="info@marina.test", website="https://marina.test",
        )
        cls.event = Event.objects.create(
            name="Regata Test", slug="regata-test", event_type="inshore", start_date="2027-01-10",
            country=Country.objects.get(iso_code="ES"), city="Palma", description="Texto completo", website="https://regata.test",
        )
        cls.race = RaceTrack.objects.create(event=cls.event, name="Carrera 1")
        cls.free = User.objects.create_user(email="free@example.com", password="vela-segura-123", email_verified=True)
        cls.paid = User.objects.create_user(email="paid@example.com", password="vela-segura-123", email_verified=True)
        Subscription.objects.create(user=cls.paid, status=Status.ACTIVE, current_period_end=None)

    def test_premium_info_says_gate(self):
        self.assertTrue(self.client.get("/api/premium/").data["gate"])
        with override_settings(PREMIUM_GATE=False):
            self.assertFalse(self.client.get("/api/premium/").data["gate"])

    def test_marina_contact_only_for_premium(self):
        guest = self.client.get("/api/marinas/marina-test/").data
        self.assertTrue(guest["contact_locked"])
        self.assertEqual((guest["phone"], guest["email"], guest["website"]), ("", "", ""))
        self.client.force_authenticate(self.paid)
        paid = self.client.get("/api/marinas/marina-test/").data
        self.assertFalse(paid["contact_locked"])
        self.assertEqual(paid["phone"], "+34 600 000 000")

    def test_actions_need_premium(self):
        self.client.force_authenticate(self.free)
        for url, data in (
            ("/api/marinas/marina-test/requests/", {"arrival": "2027-01-10", "departure": "2027-01-12", "boat_length_m": 10}),
            ("/api/store/checkout/", {"product": 1}),
            ("/api/store/seller/", {"name": "Mi tienda"}),
        ):
            response = self.client.post(url, data, format="json")
            self.assertEqual(response.status_code, 403, url)
            self.assertIn("Premium", str(response.data["detail"]))
        # Mirar sigue libre.
        self.assertEqual(self.client.get("/api/store/products/").status_code, 200)
        self.assertEqual(self.client.get("/api/marinas/marina-test/").status_code, 200)

    def test_premium_passes_the_gate(self):
        self.client.force_authenticate(self.paid)
        # Pasa el bloqueo: lo que contesta ya es del pedido (sin pagos configurados o datos que faltan), no un 403.
        self.assertNotEqual(self.client.post("/api/store/checkout/", {"product": 1}, format="json").status_code, 403)

    def test_event_page_only_calendar_without_premium(self):
        guest = self.client.get("/api/events/regata-test/").data
        self.assertTrue(guest["premium_locked"])
        self.assertEqual(guest["name"], "Regata Test")  # el nombre y el lugar se ven
        self.assertEqual((guest["description"], guest["website"], guest["tracks"]), ("", "", []))
        self.client.force_authenticate(self.paid)
        paid = self.client.get("/api/events/regata-test/").data
        self.assertFalse(paid["premium_locked"])
        self.assertEqual(paid["description"], "Texto completo")
        self.assertEqual(len(paid["tracks"]), 1)

    def test_premium_sections_closed_without_premium(self):
        urls = ["/api/events/regata-test/fleet/", f"/api/events/tracks/{self.race.pk}/", "/api/events/regata-test/media/"]
        for url in urls:
            self.assertIn(self.client.get(url).status_code, (401, 403), url)  # sin sesión: 401
        self.client.force_authenticate(self.free)
        self.assertEqual(self.client.get(urls[0]).status_code, 403)
        self.client.force_authenticate(self.paid)
        for url in urls:
            self.assertNotEqual(self.client.get(url).status_code, 403, url)

    def test_msailing_empty_without_premium(self):
        self.assertTrue(self.client.get("/api/msailing/").data["premium_locked"])
        self.assertEqual(self.client.get("/api/msailing/").data["videos"], [])
        self.client.force_authenticate(self.paid)
        self.assertNotIn("premium_locked", self.client.get("/api/msailing/").data)

    def test_ranking_only_podium_without_premium(self):
        with patch("apps.ranking.scoring.with_movement", return_value=[{"position": i} for i in range(1, 9)]):
            guest = self.client.get("/api/ranking/?class=ilca-7").data
            self.assertEqual((len(guest["entries"]), guest["total"], guest["premium_locked"]), (3, 8, True))
            self.client.force_authenticate(self.paid)
            self.assertEqual(len(self.client.get("/api/ranking/?class=ilca-7").data["entries"]), 8)

    def test_calendar_list_stays_free(self):
        # El inicio (gratis) muestra la regata de la semana con la lista del calendario.
        self.assertEqual(self.client.get("/api/events/?when=upcoming").status_code, 200)

    def test_requests_need_verified_email(self):
        unverified = User.objects.create_user(email="nuevo@example.com", password="vela-segura-123")
        Subscription.objects.create(user=unverified, status=Status.ACTIVE, current_period_end=None)
        self.client.force_authenticate(unverified)
        response = self.client.post(
            "/api/marinas/marina-test/requests/", {"arrival": "2027-01-10", "departure": "2027-01-12", "boat_length_m": 10}, format="json"
        )
        self.assertEqual(response.status_code, 403)
        self.assertIn("email", str(response.data["detail"]))
