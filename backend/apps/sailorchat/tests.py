from datetime import date, timedelta
from io import StringIO

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.management import call_command
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.msailing.models import Video, VideoKind
from apps.premium.models import Status, Subscription

from .models import Episode, EpisodeKind

User = get_user_model()
URL = "/api/sailor-chat/"


class SailorChatTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        today = timezone.localdate()
        cls.past_live = Episode.objects.create(
            kind=EpisodeKind.LIVE, title="Ya terminó", source="SailGP", url="https://sailgp.com/a",
            starts_on=today - timedelta(days=5), ends_on=today - timedelta(days=4),
        )
        cls.now_live = Episode.objects.create(
            kind=EpisodeKind.LIVE, title="Hoy", source="SailGP", url="https://sailgp.com/b",
            starts_on=today - timedelta(days=1), ends_on=today + timedelta(days=1),
        )
        cls.next_live = Episode.objects.create(
            kind=EpisodeKind.LIVE, title="Próxima", source="America's Cup", url="https://americascup.com/",
            starts_on=today + timedelta(days=30),
        )
        cls.video = Episode.objects.create(
            kind=EpisodeKind.VIDEO, title="Video", source="SailGP", url="https://www.youtube.com/watch?v=cjHqj1VVugM",
            published_on=today, language="en",
        )
        cls.podcast = Episode.objects.create(
            kind=EpisodeKind.PODCAST, title="Podcast", source="Tripulante18", url="https://podcasts.apple.com/x",
            image_url="https://img.test/a.jpg", published_on=today, language="es", duration_min=35,
        )
        Episode.objects.create(kind=EpisodeKind.VIDEO, title="Borrador", source="X", url="https://x.test", is_published=False)
        Video.objects.create(title="Tip de trimado", kind=VideoKind.TIP, url="https://www.youtube.com/watch?v=abcdefghijk")
        cls.paid = User.objects.create_user(email="paid@example.com", password="vela-segura-123", email_verified=True)
        Subscription.objects.create(user=cls.paid, status=Status.ACTIVE, current_period_end=None)

    def test_room_lists_everything(self):
        data = self.client.get(URL).data
        self.assertEqual([e["title"] for e in data["live"]], ["Hoy", "Próxima"])  # lo que ya terminó no aparece
        self.assertEqual([e["live_now"] for e in data["live"]], [True, False])
        self.assertEqual([e["title"] for e in data["videos"]], ["Video"])  # el borrador no
        self.assertEqual(data["videos"][0]["image"], "https://img.youtube.com/vi/cjHqj1VVugM/hqdefault.jpg")
        self.assertEqual(data["podcasts"][0]["image"], "https://img.test/a.jpg")
        self.assertEqual([t["title"] for t in data["tips"]], ["Tip de trimado"])
        self.assertFalse(data["premium_locked"])

    def test_language_filter(self):
        data = self.client.get(URL, {"lang": "es"}).data
        self.assertEqual((len(data["videos"]), len(data["podcasts"])), (0, 1))

    @override_settings(PREMIUM_GATE=True)
    def test_without_premium_only_titles(self):
        data = self.client.get(URL).data
        self.assertTrue(data["premium_locked"])
        self.assertEqual(data["videos"][0]["title"], "Video")
        for group in ("live", "videos", "podcasts", "tips"):
            for item in data[group]:
                self.assertEqual(item["url"], "", group)
                self.assertTrue(item["locked"], group)

    @override_settings(PREMIUM_GATE=True)
    def test_premium_sees_links(self):
        self.client.force_authenticate(self.paid)
        data = self.client.get(URL).data
        self.assertFalse(data["premium_locked"])
        self.assertEqual(data["podcasts"][0]["url"], "https://podcasts.apple.com/x")
        self.assertEqual(data["tips"][0]["url"], "https://www.youtube.com/watch?v=abcdefghijk")

    def test_live_needs_start_date(self):
        episode = Episode(kind=EpisodeKind.LIVE, title="Sin fecha", source="X", url="https://x.test")
        with self.assertRaises(ValidationError):
            episode.full_clean()
        episode.starts_on, episode.ends_on = date(2027, 2, 2), date(2027, 2, 1)
        with self.assertRaises(ValidationError):
            episode.full_clean()

    def test_seed_is_idempotent(self):
        call_command("seed_sailorchat", stdout=StringIO())
        count = Episode.objects.count()
        call_command("seed_sailorchat", stdout=StringIO())
        self.assertEqual(Episode.objects.count(), count)
        self.assertTrue(Episode.objects.filter(kind=EpisodeKind.LIVE, source="SailGP", starts_on=date(2027, 1, 23)).exists())
