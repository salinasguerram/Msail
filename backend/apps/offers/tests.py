from datetime import timedelta
from io import StringIO
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core import mail
from django.core.management import call_command
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.geo.models import Country
from apps.moderation.models import Block
from apps.notifications.models import Notification, NotificationKind
from apps.notifications.push import link_for

from .models import Offer, OfferInterest, OfferStatus
from .services import notify_offer_review

User = get_user_model()
PALMA = [{"name": "Palma", "subtitle": "", "kind": "city", "country": "ES", "lat": 39.57, "lng": 2.65}]


def offer_data(**extra):
    data = {
        "kind": "boat",
        "title": "Vendo J/24 listo para regatas",
        "description": "Casco en buen estado, velas de dos temporadas, remolque incluido.",
        "country": "ES",
        "city": "Palma",
        "price": "14500",
        "currency": "EUR",
    }
    data.update(extra)
    return data


@override_settings(MODERATION_EMAIL="equipo@msail.test")
@patch("apps.map.places.search_places", return_value=PALMA)
class OffersTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("seed_base", stdout=StringIO())
        cls.owner = User.objects.create_user(email="owner@example.com", password="vela-segura-123", first_name="Juan", last_name="Pérez", email_verified=True)
        cls.sailor = User.objects.create_user(email="ana@example.com", password="vela-segura-123", first_name="Ana", email_verified=True)

    def publish(self, **extra):
        self.client.force_authenticate(self.owner)
        with self.captureOnCommitCallbacks(execute=True):
            return self.client.post("/api/offers/mine/", offer_data(**extra), format="json")

    def approve(self, offer):
        offer.approve()
        offer.save()
        return offer

    def test_publish_stays_pending_until_approved(self, _places):
        response = self.publish()
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data["status"], "pending")
        offer = Offer.objects.get()
        self.assertEqual(float(offer.latitude), 39.57)
        self.assertTrue(any("Aviso nuevo en Ofertas" in m.subject for m in mail.outbox))
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get("/api/offers/").data["count"], 0)
        self.assertEqual(self.client.get(f"/api/offers/{offer.pk}/").status_code, 404)

        self.approve(offer)
        listed = self.client.get("/api/offers/", {"kind": "boat", "q": "j/24 regatas"}).data
        self.assertEqual(listed["count"], 1)
        detail = self.client.get(f"/api/offers/{offer.pk}/").data
        self.assertEqual(detail["author"], "Juan P.")
        self.assertNotIn("email", detail)  # el email de quien publicó no se muestra
        filters = self.client.get("/api/offers/filters/").data
        self.assertEqual({k["value"]: k["count"] for k in filters["kinds"]}["boat"], 1)

    def test_validation(self, _places):
        response = self.publish(price=None, title="J24", description="corto")
        self.assertEqual(response.status_code, 400)
        self.assertIn("title", response.data)
        self.assertIn("description", response.data)
        # Un trabajo puede no tener paga indicada.
        self.assertEqual(self.publish(kind="job", price=None, title="Busco tripulante").status_code, 201)
        self.assertEqual(self.publish(kind="boat", price=None).status_code, 400)

    def test_needs_verified_email(self, _places):
        self.owner.email_verified = False
        self.owner.save()
        self.assertEqual(self.publish().status_code, 403)

    def test_expires_and_renews(self, _places):
        offer = self.approve(Offer.objects.get(pk=self.publish().data["id"]))
        self.assertFalse(offer.can_renew)
        self.assertEqual(self.client.post(f"/api/offers/mine/{offer.pk}/renew/").status_code, 400)
        Offer.objects.filter(pk=offer.pk).update(expires_at=timezone.now() - timedelta(days=1))
        self.assertEqual(self.client.get("/api/offers/").data["count"], 0)
        response = self.client.post(f"/api/offers/mine/{offer.pk}/renew/")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["is_visible"])
        self.assertEqual(self.client.get("/api/offers/").data["count"], 1)

    def test_owner_closes_it(self, _places):
        offer = self.approve(Offer.objects.get(pk=self.publish().data["id"]))
        self.client.patch(f"/api/offers/mine/{offer.pk}/", {"is_active": False}, format="json")
        self.assertEqual(self.client.get("/api/offers/").data["count"], 0)
        # Quien lo publicó lo sigue viendo.
        self.assertEqual(self.client.get(f"/api/offers/{offer.pk}/").status_code, 200)

    def test_interest_reaches_the_owner(self, _places):
        offer = self.approve(Offer.objects.get(pk=self.publish().data["id"]))
        self.client.force_authenticate(self.sailor)
        url = f"/api/offers/{offer.pk}/interest/"
        self.assertEqual(self.client.post(url, {"message": "hola"}, format="json").status_code, 400)
        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.post(url, {"message": "Hola, ¿se puede ver el barco el sábado?"}, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        to_owner = next(m for m in mail.outbox if m.to == ["owner@example.com"])
        self.assertEqual(to_owner.reply_to, ["ana@example.com"])
        notification = Notification.objects.get(user=self.owner, kind=NotificationKind.OFFER)
        self.assertEqual(link_for(notification), f"/offers/mine/{offer.pk}")
        # Escribir de nuevo actualiza el mensaje (uno por persona).
        self.client.post(url, {"message": "Otra pregunta: ¿tiene motor fuera de borda?"}, format="json")
        self.assertEqual(OfferInterest.objects.count(), 1)
        self.assertEqual(self.client.get(f"/api/offers/{offer.pk}/").data["my_interest"]["message"], "Otra pregunta: ¿tiene motor fuera de borda?")
        # Quien publicó ve a los interesados con su email.
        self.client.force_authenticate(self.owner)
        interests = self.client.get(f"/api/offers/mine/{offer.pk}/interests/").data
        self.assertEqual([i["email"] for i in interests], ["ana@example.com"])
        self.assertEqual(self.client.post(url, {"message": "Me interesa mi propio aviso"}, format="json").status_code, 400)

    def test_others_cannot_touch_it(self, _places):
        offer = Offer.objects.get(pk=self.publish().data["id"])
        self.client.force_authenticate(self.sailor)
        self.assertEqual(self.client.patch(f"/api/offers/mine/{offer.pk}/", {"title": "Robado"}, format="json").status_code, 404)
        self.assertEqual(self.client.get(f"/api/offers/mine/{offer.pk}/interests/").data, [])
        self.assertEqual(self.client.delete(f"/api/offers/mine/{offer.pk}/").status_code, 404)

    def test_blocked_users_do_not_see_each_other(self, _places):
        offer = self.approve(Offer.objects.get(pk=self.publish().data["id"]))
        Block.objects.create(blocker=self.owner, blocked=self.sailor)
        self.client.force_authenticate(self.sailor)
        self.assertEqual(self.client.get("/api/offers/").data["count"], 0)
        self.assertEqual(self.client.get(f"/api/offers/{offer.pk}/").status_code, 404)

    def test_review_notifies_the_owner(self, _places):
        offer = Offer.objects.get(pk=self.publish().data["id"])
        offer.status = OfferStatus.REJECTED
        offer.review_note = "Falta una foto del barco."
        offer.save()
        with self.captureOnCommitCallbacks(execute=True):
            notify_offer_review(offer)
        notification = Notification.objects.get(user=self.owner)
        self.assertEqual(notification.body, "Falta una foto del barco.")

    def test_open_offers_limit(self, _places):
        for i in range(Offer.MAX_OPEN_PER_USER):
            Offer.objects.create(user=self.owner, kind="job", title=f"Aviso {i}", description="x" * 30, country=Country.objects.get(iso_code="ES"), city="Palma")
        response = self.publish()
        self.assertEqual(response.status_code, 400)

    def test_report_hides_it(self, _places):
        offer = self.approve(Offer.objects.get(pk=self.publish().data["id"]))
        self.client.force_authenticate(self.sailor)
        response = self.client.post("/api/moderation/reports/", {"target_type": "offer", "target_id": offer.pk, "reason": "false"}, format="json")
        self.assertEqual(response.status_code, 201, response.data)
