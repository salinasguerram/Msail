from rest_framework import serializers

from apps.msailing.serializers import absolute

from .models import Episode


class EpisodeSerializer(serializers.ModelSerializer):
    """Un episodio. Sin Premium (`locked`) va sin los links: la app muestra el título con el candado."""

    image = serializers.SerializerMethodField()
    boat_classes = serializers.SlugRelatedField(slug_field="slug", many=True, read_only=True)
    live_now = serializers.SerializerMethodField()
    locked = serializers.SerializerMethodField()

    class Meta:
        model = Episode
        fields = [
            "id", "kind", "title", "description", "source", "url", "info_url", "image", "language", "boat_classes",
            "published_on", "duration_min", "starts_on", "ends_on", "is_featured", "live_now", "locked",
        ]

    def get_image(self, episode):
        if episode.image:
            return absolute(self.context.get("request"), episode.image)
        return episode.image_url or episode.youtube_thumbnail

    def get_live_now(self, episode):
        return episode.is_live_now()

    def get_locked(self, episode):
        return bool(self.context.get("locked"))

    def to_representation(self, episode):
        data = super().to_representation(episode)
        if data["locked"]:
            data["url"] = ""
            data["info_url"] = ""
        return data
