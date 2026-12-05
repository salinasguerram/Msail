from io import StringIO

from django.contrib.auth import get_user_model
from django.core.management import call_command
from rest_framework.test import APITestCase

from apps.geo.models import Country
from apps.moderation.models import Report

from .models import Marina, MarinaReview

User = get_user_model()


class MarinaReviewTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("seed_base", stdout=StringIO())
        cls.marina = Marina.objects.create(name="Marina Test", slug="marina-test", country=Country.objects.get(iso_code="ES"), city="Palma")
        cls.ana = User.objects.create_user(email="ana@example.com", password="vela-segura-123", first_name="Ana", last_name="Soto", email_verified=True)
        cls.bob = User.objects.create_user(email="bob@example.com", password="vela-segura-123", first_name="Bob", email_verified=True)
        cls.sin_verificar = User.objects.create_user(email="nv@example.com", password="vela-segura-123")
        cls.url = "/api/marinas/marina-test/reviews/"

    def test_leave_edit_and_delete_review(self):
        self.client.force_authenticate(self.ana)
        first = self.client.post(self.url, {"rating": 4, "comment": " Buen amarre "}, format="json")
        self.assertEqual(first.status_code, 201, first.data)
        self.assertEqual(first.data["author"], "Ana S.")
        self.assertEqual(first.data["comment"], "Buen amarre")
        again = self.client.post(self.url, {"rating": 5}, format="json")
        self.assertEqual(again.status_code, 200)  # una por navegante: se actualiza
        self.assertEqual(MarinaReview.objects.count(), 1)

        detail = self.client.get("/api/marinas/marina-test/").data
        self.assertEqual(detail["rating"], 5.0)
        self.assertEqual(detail["reviews_count"], 1)
        self.assertEqual(detail["my_review"]["rating"], 5)
        row = next(m for m in self.client.get("/api/marinas/?q=marina test").data["results"] if m["slug"] == "marina-test")
        self.assertEqual(row["reviews_count"], 1)

        self.assertEqual(self.client.delete(f"{self.url}mine/").status_code, 204)
        self.assertEqual(MarinaReview.objects.count(), 0)

    def test_rules(self):
        self.assertEqual(self.client.post(self.url, {"rating": 4}, format="json").status_code, 401)
        self.client.force_authenticate(self.sin_verificar)
        self.assertEqual(self.client.post(self.url, {"rating": 4}, format="json").status_code, 403)
        self.client.force_authenticate(self.ana)
        self.assertEqual(self.client.post(self.url, {"comment": "sin puntaje"}, format="json").status_code, 400)
        self.assertEqual(self.client.post(self.url, {"rating": 6}, format="json").status_code, 400)

    def test_hidden_reviews_and_reports(self):
        review = MarinaReview.objects.create(marina=self.marina, user=self.bob, rating=1, comment="Malísimo")
        self.client.force_authenticate(self.ana)
        self.assertEqual(len(self.client.get(self.url).data["results"]), 1)
        response = self.client.post("/api/moderation/reports/", {"target_type": "marina_rev", "target_id": review.pk, "reason": "offensive"})
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(Report.objects.get().reported_user, self.bob)
        MarinaReview.objects.filter(pk=review.pk).update(is_visible=False)
        self.assertEqual(len(self.client.get(self.url).data["results"]), 0)
        self.assertEqual(self.client.get("/api/marinas/marina-test/").data["reviews_count"], 0)
