from datetime import date
from io import StringIO

from django.core.management import call_command
from django.test import TestCase
from rest_framework.test import APITestCase

from apps.geo.models import Country, Region

from .models import BoatClass, Club


class SeedBaseTests(TestCase):
    def test_seed_is_idempotent(self):
        call_command("seed_base", stdout=StringIO())
        counts = (Country.objects.count(), Region.objects.count(), BoatClass.objects.count())
        call_command("seed_base", stdout=StringIO())
        self.assertEqual(counts, (Country.objects.count(), Region.objects.count(), BoatClass.objects.count()))
        self.assertTrue(BoatClass.objects.filter(slug="j70", is_olympic=False).exists())


class ClubTests(TestCase):
    def test_club_with_classes(self):
        call_command("seed_base", stdout=StringIO())
        club = Club.objects.create(
            name="Club de prueba",
            slug="club-de-prueba",
            country=Country.objects.get(iso_code="US"),
            region=Region.objects.filter(country__iso_code="US").first(),
        )
        club.boat_classes.add(*BoatClass.objects.filter(slug__in=["j70", "optimist"]))
        self.assertEqual(club.boat_classes.count(), 2)
        self.assertIn(club, BoatClass.objects.get(slug="j70").clubs.all())


class SeedClubsTests(TestCase):
    def test_loads_real_clubs_idempotently(self):
        call_command("seed_base", stdout=StringIO())
        call_command("seed_clubs", stdout=StringIO())
        total = Club.objects.count()
        call_command("seed_clubs", stdout=StringIO())
        self.assertEqual(Club.objects.count(), total)
        self.assertGreaterEqual(Club.objects.filter(country__iso_code="US", region__slug="rhode-island-newport").count(), 2)
        for iso in ["CL", "AR", "BR", "ES", "IT", "GB"]:
            self.assertTrue(Club.objects.filter(country__iso_code=iso).exists(), iso)
        self.assertFalse(Club.objects.filter(is_verified=True).exists())
        self.assertFalse(Club.objects.filter(latitude__isnull=True).exists())

    def test_requires_countries(self):
        err = StringIO()
        call_command("seed_clubs", stdout=StringIO(), stderr=err)
        self.assertIn("seed_base", err.getvalue())
        self.assertEqual(Club.objects.count(), 0)


class CatalogFilterTests(APITestCase):
    """Eventos → Países filtra por fechas con regatas; Eventos → Clubes pide todos los de un país."""

    @classmethod
    def setUpTestData(cls):
        from apps.events.models import Event

        call_command("seed_base", stdout=StringIO())
        es, us = Country.objects.get(iso_code="ES"), Country.objects.get(iso_code="US")
        Event.objects.create(name="Semana", slug="semana", event_type="inshore", country=es,
                             start_date=date(2027, 3, 5), end_date=date(2027, 3, 7))
        Event.objects.create(name="Larga", slug="larga", event_type="offshore", country=us, start_date=date(2027, 2, 20))
        Event.objects.create(name="Oculta", slug="oculta", event_type="inshore", country=us,
                             start_date=date(2027, 3, 6), is_published=False)
        for i in range(25):
            Club.objects.create(name=f"Club {i}", slug=f"club-{i}", country=es)

    def test_countries_with_events_in_range(self):
        response = self.client.get("/api/countries/", {"events_from": "2027-03-06", "events_to": "2027-03-07"})
        self.assertEqual([c["iso_code"] for c in response.data], ["ES"])
        self.assertGreater(len(self.client.get("/api/countries/").data), 30)
        self.assertEqual(self.client.get("/api/countries/", {"events_from": "mañana"}).status_code, 400)

    def test_clubs_page_size(self):
        self.assertEqual(len(self.client.get("/api/clubs/", {"country": "ES"}).data["results"]), 20)
        self.assertEqual(len(self.client.get("/api/clubs/", {"country": "ES", "page_size": 200}).data["results"]), 25)
