from rest_framework import permissions
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.msailing.models import Video, VideoKind
from apps.msailing.serializers import VideoSerializer
from apps.premium.models import can_see_premium, premium_locked

from .models import Episode, EpisodeKind
from .serializers import EpisodeSerializer

LIVE_LIMIT = 20
EPISODES_LIMIT = 40


class SailorChatView(APIView):
    """
    Toda la sala en un pedido: transmisiones que vienen, videos, podcasts y consejos (los tips de MSailing).
    Es de MSAIL Premium: sin Premium van los títulos sin los links (`premium_locked`), para mostrar qué hay.
    """

    permission_classes = [permissions.AllowAny]

    def get(self, request):
        locked = premium_locked(request.user)
        context = {"request": request, "locked": locked}
        episodes = Episode.objects.published().prefetch_related("boat_classes")
        lang = request.query_params.get("lang")
        if lang in ("es", "en"):
            episodes = episodes.filter(language=lang)

        def of_kind(kind):
            return EpisodeSerializer(episodes.filter(kind=kind)[:EPISODES_LIMIT], many=True, context=context).data

        tips = Video.objects.filter(is_published=True, kind=VideoKind.TIP).prefetch_related("boat_classes")
        tips_context = {"request": request, "premium": can_see_premium(request.user) or not locked}
        tips_data = VideoSerializer(tips[:EPISODES_LIMIT], many=True, context=tips_context).data
        if locked:
            for tip in tips_data:
                tip["url"], tip["locked"] = "", True
        return Response(
            {
                "live": EpisodeSerializer(episodes.upcoming_live()[:LIVE_LIMIT], many=True, context=context).data,
                "videos": of_kind(EpisodeKind.VIDEO),
                "podcasts": of_kind(EpisodeKind.PODCAST),
                "tips": tips_data,
                "premium_locked": locked,
            }
        )
