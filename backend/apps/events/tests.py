from datetime import timedelta
from io import StringIO

from django.core.exceptions import ValidationError
from django.core.management import call_command
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.geo.models import Country, Region
from apps.sailing.models import BoatClass, Club

from .models import Event, EventStatus, EventType


def days(n):
    return timezone.localdate() + timedelta(days=n)


class CalendarTestCase(APITestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("seed_base", stdout=StringIO())
        cls.es = Country.objects.get(iso_code="ES")
        cls.us = Country.objects.get(iso_code="US")
        cls.miami = Region.objects.get(slug="florida-miami")
        cls.club = Club.objects.create(name="Club Test", slug="club-test", country=cls.us)
        j70 = BoatClass.objects.get(slug="j70")
        ilca = BoatClass.objects.get(slug="ilca-7")

        def event(name, start, end=None, country=None, kind=EventType.INSHORE, classes=(), **extra):
            e = Event.objects.create(
                name=name, slug=name.lower().replace(" ", "-"), event_type=kind,
                start_date=start, end_date=end, country=country or cls.es, **extra,
            )
            e.boat_classes.set(classes)
            return e

        cls.past = event("Pasada", days(-30), days(-28), classes=[ilca])
        cls.older = event("Muy pasada", days(-200), days(-198))
        cls.live = event("En curso", days(-1), days(2), country=cls.us, region=cls.miami, organizer_club=cls.club, classes=[j70])
        cls.soon = event("Pronto", days(10), days(12), kind=EventType.OFFSHORE, classes=[j70])
        cls.later = event("Lejana", days(90), None, country=cls.us, kind=EventType.OFFSHORE)
        cls.hidden = event("Oculta", days(5), days(6), is_published=False)

    def names(self, **params):
        response = self.client.get("/api/events/", params)
        self.assertEqual(response.status_code, 200, response.data)
        return [e["name"] for e in response.data["results"]]


class CalendarFilterTests(CalendarTestCase):
    def test_upcoming_includes_live_in_date_order(self):
        self.assertEqual(self.names(when="upcoming"), ["En curso", "Pronto", "Lejana"])

    def test_live_and_past(self):
        self.assertEqual(self.names(when="live"), ["En curso"])
        self.assertEqual(self.names(when="past"), ["Pasada", "Muy pasada"])  # la más reciente primero

    def test_unpublished_never_shown(self):
        self.assertNotIn("Oculta", self.names())

    def test_filter_by_country_class_type_club_region(self):
        self.assertEqual(self.names(country="us", when="upcoming"), ["En curso", "Lejana"])
        self.assertEqual(self.names(**{"class": "j70"}), ["En curso", "Pronto"])
        self.assertEqual(self.names(type="offshore"), ["Pronto", "Lejana"])
        self.assertEqual(self.names(club=self.club.id), ["En curso"])
        self.assertEqual(self.names(region=self.miami.id), ["En curso"])

    def test_date_range_includes_overlapping_events(self):
        # Un rango que empieza en medio de la regata en curso también la incluye.
        self.assertEqual(self.names(**{"from": days(1).isoformat(), "to": days(11).isoformat()}), ["En curso", "Pronto"])

    def test_filters_combine(self):
        self.assertEqual(self.names(country="es", type="offshore", when="upcoming"), ["Pronto"])

    def test_invalid_params(self):
        self.assertEqual(self.client.get("/api/events/", {"when": "ayer"}).status_code, 400)
        self.assertEqual(self.client.get("/api/events/", {"type": "pirata"}).status_code, 400)
        self.assertEqual(self.client.get("/api/events/", {"from": "15/03/2027"}).status_code, 400)
        self.assertEqual(self.names(club="abc"), [])

    def test_row_data(self):
        row = next(e for e in self.client.get("/api/events/").data["results"] if e["name"] == "En curso")
        self.assertEqual(row["status"], "live")
        self.assertEqual(row["country"], "US")
        self.assertEqual(row["organizer"], "Club Test")
        self.assertEqual(row["boat_classes"], ["j70"])


class LiveStreamTests(CalendarTestCase):
    def test_button_only_when_link_is_loaded(self):
        url = "https://www.youtube.com/live/abcdefghijk"
        Event.objects.filter(pk__in=[self.live.pk, self.soon.pk]).update(live_stream_url=url)
        rows = {e["name"]: e["live_stream"] for e in self.client.get("/api/events/").data["results"]}
        self.assertEqual(rows["En curso"], url)
        self.assertEqual(rows["Pronto"], url)  # lo decide el panel, no las fechas
        self.assertIsNone(rows["Lejana"])
        self.assertEqual(self.client.get(f"/api/events/{self.live.slug}/").data["live_stream"], url)

    def test_only_youtube_links(self):
        self.live.live_stream_url = "https://vimeo.com/123"
        with self.assertRaises(ValidationError):
            self.live.clean()
        for ok in ["https://youtu.be/abcdefghijk", "https://www.youtube.com/@SailGP/live", "https://m.youtube.com/watch?v=abcdefghijk"]:
            self.live.live_stream_url = ok
            self.live.clean()


class LiveTrackingTests(CalendarTestCase):
    def test_button_only_when_link_is_loaded(self):
        url = "https://yb.tl/sydneyhobart2026"
        Event.objects.filter(pk=self.soon.pk).update(live_tracking_url=url)
        rows = {e["name"]: e["live_tracking"] for e in self.client.get("/api/events/").data["results"]}
        self.assertEqual(rows["Pronto"], url)
        self.assertIsNone(rows["En curso"])
        self.assertEqual(self.client.get(f"/api/events/{self.soon.slug}/").data["live_tracking"], url)

    def test_only_secure_links(self):
        self.live.live_tracking_url = "http://yb.tl/race"
        with self.assertRaises(ValidationError):
            self.live.clean()
        self.live.live_tracking_url = "https://racesense.vakaros.com/race/123"
        self.live.clean()


class EventModelTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("seed_base", stdout=StringIO())

    def test_status_with_and_without_end_date(self):
        es = Country.objects.get(iso_code="ES")
        one_day = Event(name="X", slug="x", event_type=EventType.OFFSHORE, start_date=timezone.localdate(), country=es)
        self.assertEqual(one_day.status, EventStatus.LIVE)
        one_day.start_date = days(1)
        self.assertEqual(one_day.status, EventStatus.UPCOMING)

    def test_validation(self):
        es = Country.objects.get(iso_code="ES")
        bad = Event(name="X", slug="x", event_type=EventType.INSHORE, start_date=days(5), end_date=days(1), country=es)
        with self.assertRaises(ValidationError):
            bad.clean()
        wrong_region = Event(
            name="Y", slug="y", event_type=EventType.INSHORE, start_date=days(1), country=es,
            region=Region.objects.get(slug="florida-miami"),
        )
        with self.assertRaises(ValidationError):
            wrong_region.clean()

    def test_seed_events_is_idempotent_and_links_clubs(self):
        call_command("seed_clubs", stdout=StringIO())
        call_command("seed_events", stdout=StringIO())
        total = Event.objects.count()
        call_command("seed_events", stdout=StringIO())
        self.assertEqual(Event.objects.count(), total)
        self.assertEqual(Event.objects.get(slug="bacardi-cup-2027-100a-edicion").organizer, "Coral Reef Yacht Club")
        self.assertTrue(Event.objects.filter(organizer_club__isnull=True).exclude(organizer_name="").exists())


class CalendarSearchTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("seed_base", stdout=StringIO())
        cls.es = Country.objects.get(iso_code="ES")
        cls.br = Country.objects.get(iso_code="BR")
        cls.club = Club.objects.create(name="Real Club Náutico Test", slug="rcn-test", country=cls.es)
        cls.sofia = Event.objects.create(
            name="Trofeo Princesa Sofía", slug="sofia", event_type=EventType.OLYMPIC,
            start_date=days(20), end_date=days(25), country=cls.es, city="Palma", organizer_club=cls.club,
        )
        cls.sofia.boat_classes.set([BoatClass.objects.get(slug="49er")])
        cls.rio = Event.objects.create(
            name="Regata Buenos Aires – Río", slug="ba-rio", event_type=EventType.OFFSHORE,
            start_date=days(40), country=cls.br, city="Río de Janeiro", organizer_name="Yacht Club Argentino",
        )

    def names(self, q):
        return [e["name"] for e in self.client.get("/api/events/", {"q": q}).data["results"]]

    def test_ignores_accents_and_case(self):
        self.assertEqual(self.names("sofia"), ["Trofeo Princesa Sofía"])
        self.assertEqual(self.names("SOFÍA"), ["Trofeo Princesa Sofía"])
        self.assertEqual(self.names("rio"), ["Regata Buenos Aires – Río"])

    def test_searches_city_country_organizer_and_class(self):
        self.assertEqual(self.names("palma"), ["Trofeo Princesa Sofía"])
        self.assertEqual(self.names("españa"), ["Trofeo Princesa Sofía"])
        self.assertEqual(self.names("brazil"), ["Regata Buenos Aires – Río"])  # nombre del país en inglés
        self.assertEqual(self.names("yacht club argentino"), ["Regata Buenos Aires – Río"])
        self.assertEqual(self.names("nautico"), ["Trofeo Princesa Sofía"])
        self.assertEqual(self.names("49er"), ["Trofeo Princesa Sofía"])

    def test_every_word_must_match(self):
        self.assertEqual(self.names("sofia palma"), ["Trofeo Princesa Sofía"])
        self.assertEqual(self.names("sofia janeiro"), [])

    def test_combines_with_filters(self):
        response = self.client.get("/api/events/", {"q": "regata", "country": "ES"})
        self.assertEqual(response.data["count"], 0)

    def test_index_updates_when_classes_or_club_change(self):
        self.sofia.boat_classes.add(BoatClass.objects.get(slug="nacra-17"))
        self.assertEqual(self.names("nacra"), ["Trofeo Princesa Sofía"])
        self.club.name = "Club de Vela Renombrado"
        self.club.save()
        self.assertEqual(self.names("renombrado"), ["Trofeo Princesa Sofía"])


class EventDetailTests(CalendarTestCase):
    def test_detail_by_slug_with_categories_and_organizer(self):
        from .models import EventCategory

        EventCategory.objects.create(event=self.live, name="J/70 Open", boat_class=BoatClass.objects.get(slug="j70"), order=1)
        EventCategory.objects.create(event=self.live, name="Sub-21", order=2)
        response = self.client.get(f"/api/events/{self.live.slug}/")
        self.assertEqual(response.status_code, 200)
        data = response.data
        self.assertEqual(data["status"], "live")
        self.assertEqual(data["duration_days"], 4)
        self.assertEqual(data["organizer_club"]["name"], "Club Test")
        self.assertEqual(data["region"], self.miami.name)
        self.assertEqual([c["name"] for c in data["categories"]], ["J/70 Open", "Sub-21"])
        self.assertEqual(data["categories"][0]["boat_class"], "j70")

    def test_professionals_nearby_or_chosen(self):
        from apps.professionals.models import Professional

        Event.objects.filter(pk=self.live.pk).update(latitude=25.77, longitude=-80.13)  # Miami
        near = Professional.objects.create(name="Velería Miami", slug="veleria-miami", country=self.us, city="Miami", latitude=25.8, longitude=-80.2)
        Professional.objects.create(name="Rigging Lejos", slug="rigging-lejos", country=self.us, city="Newport", latitude=41.49, longitude=-71.31)
        Professional.objects.create(name="Oculto", slug="oculto", country=self.us, city="Miami", latitude=25.8, longitude=-80.2, is_published=False)

        # Sin elegidos en el panel: los publicados cerca de la sede, con la distancia.
        data = self.client.get(f"/api/events/{self.live.slug}/").data["professionals"]
        self.assertFalse(data["linked"])
        self.assertEqual([p["name"] for p in data["items"]], ["Velería Miami"])
        self.assertLess(data["items"][0]["distance_km"], 20)

        # Elegidos en el panel: solo esos, aunque estén lejos.
        lejos = Professional.objects.get(slug="rigging-lejos")
        self.live.professionals.set([lejos])
        data = self.client.get(f"/api/events/{self.live.slug}/").data["professionals"]
        self.assertTrue(data["linked"])
        self.assertEqual([p["name"] for p in data["items"]], ["Rigging Lejos"])
        self.assertNotIn(near.name, [p["name"] for p in data["items"]])

    def test_cover_falls_back_to_first_gallery_photo(self):
        from io import BytesIO

        from django.core.files.uploadedfile import SimpleUploadedFile
        from django.test import override_settings
        from PIL import Image

        from apps.core.tests import MEDIA

        def jpeg(name):
            buffer = BytesIO()
            Image.new("RGB", (800, 500), "navy").save(buffer, "JPEG")
            return SimpleUploadedFile(name, buffer.getvalue(), content_type="image/jpeg")

        with override_settings(MEDIA_ROOT=MEDIA):
            find = lambda: next(e for e in self.client.get("/api/events/?when=live").data["results"] if e["slug"] == self.live.slug)
            self.assertIsNone(find()["cover"])
            from .models import EventMedia

            EventMedia.objects.create(event=self.live, image=jpeg("galeria.jpg"))
            self.assertIn("event_media/thumbs/", find()["cover"])
            self.live.cover = jpeg("portada.jpg")
            self.live.save()
            self.assertIn("events/thumbs/", find()["cover"])

    def test_start_only_event_has_no_duration(self):
        data = self.client.get(f"/api/events/{self.later.slug}/").data
        self.assertIsNone(data["duration_days"])
        self.assertIsNone(data["organizer_club"])

    def test_unpublished_or_missing_is_404(self):
        self.assertEqual(self.client.get(f"/api/events/{self.hidden.slug}/").status_code, 404)
        self.assertEqual(self.client.get("/api/events/no-existe/").status_code, 404)



class RaceTrackTests(CalendarTestCase):
    """Track de la carrera: GPX por barco y la repetición en la app."""

    GPX = b"""<?xml version="1.0"?>
<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg>
<trkpt lat="25.7700" lon="-80.1300"><time>2026-10-29T13:00:00Z</time></trkpt>
<trkpt lat="25.7701" lon="-80.1300"><time>2026-10-29T13:00:02Z</time></trkpt>
<trkpt lat="25.7710" lon="-80.1302"><time>2026-10-29T13:00:30Z</time></trkpt>
<trkpt lat="25.7720" lon="-80.1304"><time>2026-10-29T13:01:00Z</time></trkpt>
</trkseg></trk></gpx>"""

    def test_gpx_is_read_every_five_seconds(self):
        from django.core.files.uploadedfile import SimpleUploadedFile

        from .models import BoatTrack, RaceTrack

        race = RaceTrack.objects.create(event=self.live, name="Día 1 · Carrera 1")
        boat = BoatTrack(race=race, boat_name="Garm", gpx=SimpleUploadedFile("garm.gpx", self.GPX))
        boat.full_clean()
        boat.save()
        self.assertEqual([p[0] - boat.points[0][0] for p in boat.points], [0, 30, 60])  # el de los 2 s se descarta
        self.assertTrue(boat.color.startswith("#"))

    def test_bad_gpx_is_rejected(self):
        from django.core.exceptions import ValidationError
        from django.core.files.uploadedfile import SimpleUploadedFile

        from .models import BoatTrack, RaceTrack

        race = RaceTrack.objects.create(event=self.live, name="Carrera")
        with self.assertRaises(ValidationError):
            BoatTrack(race=race, boat_name="X", gpx=SimpleUploadedFile("x.gpx", b"no es un gpx")).full_clean()

    def test_demo_race_in_event_and_track_endpoint(self):
        from io import StringIO

        from django.core.management import call_command

        Event.objects.filter(pk=self.live.pk).update(latitude=25.77, longitude=-80.13)
        call_command("seed_demo_track", self.live.slug, "--boats", "3", stdout=StringIO())
        tracks = self.client.get(f"/api/events/{self.live.slug}/").data["tracks"]
        self.assertEqual(len(tracks), 1)
        self.assertTrue(tracks[0]["is_demo"])
        data = self.client.get(f"/api/events/tracks/{tracks[0]['id']}/").data
        self.assertEqual(len(data["boats"]), 3)
        self.assertLess(data["start"], data["end"])
        first = data["boats"][0]
        self.assertGreater(len(first["points"]), 100)
        self.assertGreater(first["max_speed_kn"], 4)
        # Sin publicar no se ve.
        from .models import RaceTrack

        RaceTrack.objects.update(is_published=False)
        self.assertEqual(self.client.get(f"/api/events/tracks/{tracks[0]['id']}/").status_code, 404)
        self.assertEqual(self.client.get(f"/api/events/{self.live.slug}/").data["tracks"], [])


class EventFleetTests(CalendarTestCase):
    """Barcos de MSAIL en la flota de una regata, con su posición AIS (servicio simulado)."""

    def setUp(self):
        from django.contrib.auth import get_user_model

        from apps.boats.models import Boat

        User = get_user_model()
        self.owner = User.objects.create_user(email="dueno@example.com", password="vela-segura-123", first_name="Dana")
        self.other = User.objects.create_user(email="otro@example.com", password="vela-segura-123")
        self.boat = Boat.objects.create(owner=self.owner, name="Viento Sur", mmsi="725000123", share_position=True)
        self.private = Boat.objects.create(owner=self.owner, name="Privado", mmsi="725000124")

    def fleet(self, event):
        return self.client.get(f"/api/events/{event.slug}/fleet/").data

    def test_owner_enters_and_leaves_until_it_finishes(self):
        url = f"/api/events/{self.live.slug}/fleet/"
        self.assertEqual(self.client.post(url, {"boat": self.boat.pk}, format="json").status_code, 401)
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.post(url, {"boat": self.boat.pk}, format="json").status_code, 404)  # no es suyo
        self.client.force_authenticate(self.owner)
        data = self.client.post(url, {"boat": self.boat.pk}, format="json").data
        self.assertEqual([b["name"] for b in data["boats"]], ["Viento Sur"])
        self.assertTrue(next(b for b in data["my_boats"] if b["id"] == self.boat.pk)["entered"])
        data = self.client.delete(url, {"boat": self.boat.pk}, format="json").data
        self.assertEqual(data["boats"], [])
        past = self.client.post(f"/api/events/{self.past.slug}/fleet/", {"boat": self.boat.pk}, format="json")
        self.assertEqual(past.status_code, 400)

    def test_live_refreshes_positions_and_finished_keeps_the_track(self):
        from datetime import timedelta
        from unittest import mock

        from django.test import override_settings

        from apps.boats.models import BoatPosition

        from .models import EventEntry, EventResult

        EventEntry.objects.create(event=self.live, boat=self.boat)
        EventEntry.objects.create(event=self.live, boat=self.private)
        now = timezone.now().replace(microsecond=0)
        rows = [{"mmsi": "725000123", "lat": -33.0, "lng": -71.6, "speed": 7.5, "course": 200, "received": now.isoformat()}]
        response = mock.Mock(content=b"{}")
        response.json.return_value = {"status": "success", "data": rows}
        with override_settings(MYSHIPTRACKING_API_KEY="test"), mock.patch("apps.boats.ais.requests.get", return_value=response) as get:
            data = self.fleet(self.live)
        # Solo se pide la del barco que comparte la posición (el privado no lo ve un visitante).
        self.assertEqual(get.call_args.kwargs["params"]["mmsi"], "725000123")
        boats = {b["name"]: b for b in data["boats"]}
        self.assertEqual(boats["Viento Sur"]["pos"], [-33.0, -71.6])
        self.assertEqual(boats["Viento Sur"]["speed"], 7.5)
        self.assertIsNone(boats["Privado"]["pos"])
        self.assertFalse(boats["Privado"]["position_visible"])

        # Regata terminada: queda el recorrido guardado durante la regata; un barco de los resultados también aparece.
        BoatPosition.objects.create(boat=self.boat, lat=-33.1, lng=-71.7, received=timezone.make_aware(
            timezone.datetime.combine(self.past.start_date, timezone.datetime.min.time())) + timedelta(hours=12))
        EventResult.objects.create(event=self.past, boat_name="Viento Sur", boat=self.boat, position=1)
        finished = {b["name"]: b for b in self.fleet(self.past)["boats"]}
        self.assertEqual(finished["Viento Sur"]["track"], [[-33.1, -71.7]])
        self.assertFalse(self.fleet(self.past)["can_enter"])


class FeaturedEventsTests(APITestCase):
    """Eventos → Destacados: hasta 8 por año; primero las marcadas en esa vista y después por importancia."""

    @classmethod
    def setUpTestData(cls):
        call_command("seed_base", stdout=StringIO())
        cls.es = Country.objects.get(iso_code="ES")
        cls.us = Country.objects.get(iso_code="US")
        cls.club = Club.objects.create(name="Club Test", slug="club-test", country=cls.es)
        cls.j24 = BoatClass.objects.get(slug="j24")
        cls.year = timezone.localdate().year + 1

        def event(name, month, level="national", country=None, classes=(), **extra):
            e = Event.objects.create(
                name=name, slug=name.lower().replace(" ", "-"), event_type=EventType.INSHORE,
                start_date=timezone.datetime(cls.year, month, 1).date(), country=country or cls.es,
                ranking_level=level, **extra,
            )
            e.boat_classes.set(classes)
            return e

        event("Nacional", 2)
        event("Mundial", 9, level="world")
        event("Continental", 5, level="continental", classes=[cls.j24])
        event("Club chica", 1, level="club", featured=True)
        event("Regional J24", 3, level="regional", classes=[cls.j24], featured_in_class=True)
        event("Del club", 4, level="club", organizer_club=cls.club, featured_in_club=True)
        event("Otra", 6, country=cls.us)
        for i in range(6):
            event(f"Relleno {i}", 7, level="club")
        event("Demo", 3, level="world", is_demo=True)
        event("Oculta", 3, level="world", is_published=False)
        Event.objects.create(name="Año anterior", slug="anio-anterior", event_type=EventType.INSHORE,
                             start_date=timezone.datetime(cls.year - 1, 3, 1).date(), country=cls.es, ranking_level="world")

    def featured(self, **params):
        response = self.client.get("/api/events/featured/", {"year": self.year, **params})
        self.assertEqual(response.status_code, 200, response.data)
        return response.data

    def test_marked_first_then_by_level_and_date(self):
        names = [e["name"] for e in self.featured()["results"]]
        self.assertEqual(names[:5], ["Club chica", "Mundial", "Continental", "Nacional", "Otra"])
        self.assertEqual(len(names), 8)
        self.assertNotIn("Demo", names)
        self.assertNotIn("Oculta", names)

    def test_class_view_uses_class_flag(self):
        names = [e["name"] for e in self.featured(**{"class": "j24"})["results"]]
        self.assertEqual(names, ["Regional J24", "Continental"])

    def test_country_and_club_views(self):
        self.assertEqual([e["name"] for e in self.featured(country="us")["results"]], ["Otra"])
        names = [e["name"] for e in self.featured(club=str(self.club.pk))["results"]]
        self.assertEqual(names, ["Del club"])
        self.assertEqual(self.featured(club="abc")["results"], [])

    def test_years_and_validation(self):
        self.assertEqual(self.featured()["years"], [self.year - 1, self.year])
        self.assertEqual(self.client.get("/api/events/featured/", {"year": "27"}).status_code, 400)
