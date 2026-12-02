"""Pruebas de los errores encontrados en la revisión de diciembre de 2026 (para que no vuelvan)."""

from io import StringIO

from django.core.cache import cache
from django.core.management import call_command
from django.test import TestCase, override_settings
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.moderation.models import Block


def make_user(email, first="Ana", public=True):
    user = User.objects.create_user(email=email, password="Clave-Segura-2026!", first_name=first, last_name="QA")
    user.email_verified = True
    user.save()
    profile = user.sailor_profile
    profile.is_public = public
    profile.save()
    return user


class FilterParamsTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("seed_base", stdout=StringIO())

    def test_nan_and_infinity_in_marina_filters_are_400(self):
        for value in ["NaN", "nan", "Infinity", "-Infinity", "sNaN"]:
            for param in ["length", "draft"]:
                response = self.client.get("/api/marinas/", {param: value})
                self.assertEqual(response.status_code, 400, (param, value))

    def test_huge_ids_return_empty_lists(self):
        huge = "99999999999999999999"
        for path, param in [("/api/events/", "region"), ("/api/events/", "club"), ("/api/marinas/", "region"),
                            ("/api/professionals/", "region"), ("/api/store/products/", "seller")]:
            response = self.client.get(path, {param: huge})
            self.assertEqual(response.status_code, 200, path)
            self.assertEqual(response.data["count"], 0, path)


class NotFoundMessageTests(APITestCase):
    def test_not_found_message_is_for_people_and_translated(self):
        response = self.client.get("/api/boats/999999/")
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.data["detail"], "No encontramos lo que buscás.")
        english = self.client.get("/api/store/products/999999/", HTTP_ACCEPT_LANGUAGE="en")
        self.assertEqual(english.data["detail"], "We couldn't find what you're looking for.")

    def test_api_messages_follow_the_language(self):
        response = self.client.get("/api/marinas/", {"length": "abc"}, HTTP_ACCEPT_LANGUAGE="en")
        self.assertEqual(response.data["length"], ["Enter a number in meters."])


class AccountValidationTests(APITestCase):
    def setUp(self):
        self.user = make_user("ana@msail.test")
        self.client.force_authenticate(self.user)

    def test_first_name_cannot_be_blank(self):
        self.assertEqual(self.client.patch("/api/auth/me/", {"first_name": "  "}, format="json").status_code, 400)
        self.assertEqual(self.client.patch("/api/auth/me/", {"first_name": " Ana "}, format="json").data["first_name"], "Ana")

    def test_result_year_must_be_plausible(self):
        old = self.client.post("/api/profiles/me/results/", {"event_name": "X", "date": "1700-01-01", "position": 1}, format="json")
        self.assertEqual(old.status_code, 400)
        ok = self.client.post("/api/profiles/me/results/", {"event_name": "X", "date": "1995-01-01", "position": 1}, format="json")
        self.assertEqual(ok.status_code, 201)


class LookupPrivacyTests(APITestCase):
    def setUp(self):
        self.me = make_user("yo@msail.test")
        self.client.force_authenticate(self.me)

    def lookup(self, email):
        return self.client.get("/api/profiles/lookup/", {"email": email})

    def test_public_profile_found_case_insensitive(self):
        make_user("Beto@msail.test", first="Beto")
        self.assertEqual(self.lookup("beto@MSAIL.test").data["first_name"], "Beto")

    def test_blocked_users_are_not_found_but_private_ones_are(self):
        # Decisión de noviembre: con el email exacto se puede sumar a la tripulación a alguien con perfil privado.
        make_user("privado@msail.test", public=False)
        blocked = make_user("bloqueado@msail.test")
        Block.objects.create(blocker=blocked, blocked=self.me)
        self.assertEqual(self.lookup("privado@msail.test").status_code, 200)
        self.assertEqual(self.lookup("bloqueado@msail.test").status_code, 404)
        self.assertEqual(self.lookup("yo@MSAIL.TEST").status_code, 400)  # el propio email, con otras mayúsculas


@override_settings(CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "qa-throttle"}})
class SuccessOnlyThrottleTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("seed_base", stdout=StringIO())
        call_command("seed_marinas", stdout=StringIO())

    def setUp(self):
        cache.clear()
        self.client.force_authenticate(make_user("navegante@msail.test"))

    def test_failed_attempts_do_not_count(self):
        bad = {"boat_name": "QA", "length_m": "10", "arrival": "2099-02-10", "departure": "2099-02-08"}
        for _ in range(15):  # más que el límite de 10 por hora
            self.assertEqual(self.client.post("/api/marinas/puerto-portals/requests/", bad, format="json").status_code, 400)
        good = {**bad, "departure": "2099-02-12"}
        self.assertEqual(self.client.post("/api/marinas/puerto-portals/requests/", good, format="json").status_code, 201)

    def test_successful_requests_still_count(self):
        good = {"boat_name": "QA", "length_m": "10", "arrival": "2099-02-10", "departure": "2099-02-12"}
        codes = [self.client.post("/api/marinas/puerto-portals/requests/", good, format="json").status_code for _ in range(11)]
        self.assertEqual(codes[:10], [201] * 10)
        self.assertEqual(codes[10], 429)


@override_settings(CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "qa-admin"}})
class AdminLoginLimitTests(TestCase):
    def setUp(self):
        cache.clear()
        self.staff = make_user("staff@msail.test")
        self.staff.is_staff = True
        self.staff.save()

    def login(self, password):
        return self.client.post("/admin/login/?next=/admin/", {"username": "staff@msail.test", "password": password})

    def test_blocks_after_ten_failures_even_with_right_password(self):
        for _ in range(10):
            self.assertEqual(self.login("mala").status_code, 200)  # vuelve al formulario con el error
        blocked = self.login("Clave-Segura-2026!")
        self.assertEqual(blocked.status_code, 200)
        self.assertContains(blocked, "Demasiados intentos fallidos")

    def test_right_password_works_before_the_limit(self):
        for _ in range(3):
            self.login("mala")
        self.assertEqual(self.login("Clave-Segura-2026!").status_code, 302)


class DataRulesTests(TestCase):
    """Reglas que controla la propia base (CheckConstraint): ni el panel ni un script pueden guardar datos imposibles."""

    def test_review_rating_and_result_position_are_enforced_by_the_database(self):
        from django.db import IntegrityError, transaction

        from apps.professionals.models import Professional, Review
        from apps.profiles.models import RaceResult

        call_command("seed_base", stdout=StringIO())
        user = make_user("reglas@msail.test")
        from apps.geo.models import Country

        pro = Professional.objects.create(name="Velería", slug="veleria", country=Country.objects.get(iso_code="AR"), city="X")
        with self.assertRaises(IntegrityError), transaction.atomic():
            Review.objects.create(professional=pro, user=user, rating=9)
        with self.assertRaises(IntegrityError), transaction.atomic():
            RaceResult.objects.create(profile=user.sailor_profile, event_name="X", date="2025-01-01", position=5, fleet_size=3)


class CleanupTests(TestCase):
    def test_cleanup_removes_old_codes(self):
        from datetime import timedelta

        from django.utils import timezone

        from apps.accounts.models import EmailCode

        user = make_user("limpieza@msail.test")
        old = timezone.now() - timedelta(days=3)
        EmailCode.objects.create(user=user, purpose=EmailCode.Purpose.choices[0][0], code_hash="x", expires_at=old)
        EmailCode.objects.create(user=user, purpose=EmailCode.Purpose.choices[0][0], code_hash="y", expires_at=timezone.now() + timedelta(hours=1))
        call_command("cleanup_expired", stdout=StringIO())
        self.assertEqual(EmailCode.objects.count(), 1)
