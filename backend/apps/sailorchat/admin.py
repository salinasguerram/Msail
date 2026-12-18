from django.contrib import admin
from unfold.admin import ModelAdmin

from .models import Episode


@admin.register(Episode)
class EpisodeAdmin(ModelAdmin):
    list_display = ["title", "kind", "source", "language", "published_on", "starts_on", "is_featured", "is_published"]
    list_editable = ["is_featured", "is_published"]
    list_filter = ["kind", "language", "source", "is_featured", "is_published"]
    search_fields = ["title", "description", "source"]
    filter_horizontal = ["boat_classes"]
    date_hierarchy = "published_on"
    fieldsets = (
        (None, {"fields": ("kind", "title", "source", "description", "url", "info_url")}),
        ("Imagen", {"fields": ("image", "image_url"), "description": "Los videos de YouTube toman su miniatura solos."}),
        ("Fechas", {"fields": ("published_on", "duration_min", "starts_on", "ends_on"),
                    "description": "Las transmisiones en vivo necesitan el día en que empiezan; se ven hasta el día en que terminan."}),
        ("Para quién", {"fields": ("language", "boat_classes")}),
        (None, {"fields": ("is_featured", "order", "is_published")}),
    )

    def get_queryset(self, request):
        return super().get_queryset(request).prefetch_related("boat_classes")
