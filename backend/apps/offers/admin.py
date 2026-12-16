from django.conf import settings
from django.contrib import admin, messages
from django.utils.html import format_html
from unfold.admin import ModelAdmin, TabularInline
from unfold.decorators import display

from apps.core.images import thumbnail_html

from .models import Offer, OfferInterest, OfferPhoto, OfferStatus
from .services import notify_offer_review


def pending_offers_badge(request):
    """Avisos de Ofertas que esperan la revisión del equipo."""
    count = Offer.objects.filter(status=OfferStatus.PENDING).count()
    return str(count) if count else ""


class OfferPhotoInline(TabularInline):
    model = OfferPhoto
    extra = 0
    fields = ["preview", "order", "image"]
    readonly_fields = ["preview"]

    @admin.display(description="Vista previa")
    def preview(self, obj):
        return thumbnail_html(obj.image) if obj and obj.pk else "—"


class OfferInterestInline(TabularInline):
    model = OfferInterest
    extra = 0
    fields = ["user", "message", "updated_at"]
    readonly_fields = fields
    can_delete = False

    def has_add_permission(self, request, obj=None):
        return False


@admin.register(Offer)
class OfferAdmin(ModelAdmin):
    """
    Los avisos llegan desde la app «Por aprobar». Al aprobarlos se publican 60 días y se le avisa a quien publicó;
    al rechazarlos u ocultarlos se le muestra la nota.
    """

    list_display = ["title", "kind", "city", "country", "user", "status_label", "is_active", "expires_at", "created_at"]
    list_filter = ["status", "kind", "is_active", "country"]
    search_fields = ["title", "description", "city", "user__email"]
    list_select_related = ["country", "user"]
    autocomplete_fields = ["country"]
    raw_id_fields = ["user", "boat_class"]
    readonly_fields = ["app_link", "approved_at", "created_at", "updated_at"]
    inlines = [OfferPhotoInline, OfferInterestInline]
    actions = ["approve", "reject", "hide"]
    fieldsets = (
        ("Revisión", {"fields": ("status", "review_note", "is_active", "approved_at", "expires_at", "app_link")}),
        ("Aviso", {"fields": ("kind", "title", "description", "boat_class", "price", "currency", "date")}),
        ("Dónde", {"fields": ("country", "city", "latitude", "longitude")}),
        ("Publicado por", {"fields": ("user", "created_at", "updated_at")}),
    )

    @display(
        description="Revisión",
        label={"Por aprobar": "warning", "Aprobado": "success", "Rechazado": "danger", "Ocultado por MSAIL": "danger"},
    )
    def status_label(self, obj):
        return obj.get_status_display()

    @admin.display(description="En la app")
    def app_link(self, obj):
        if not obj or not obj.pk:
            return "—"
        url = f"{settings.FRONTEND_URL.rstrip('/')}/offers/{obj.pk}"
        return format_html('<a href="{}" target="_blank" rel="noopener">{}</a>', url, url)

    def save_model(self, request, obj, form, change):
        changed = change and "status" in form.changed_data
        if changed and obj.status == OfferStatus.APPROVED:
            obj.approve()
        super().save_model(request, obj, form, change)
        if changed:
            notify_offer_review(obj)

    def _review(self, request, queryset, new_status, verb):
        done = 0
        for offer in queryset.exclude(status=new_status).select_related("user"):
            if new_status == OfferStatus.APPROVED:
                offer.approve()
            else:
                offer.status = new_status
            offer.save()
            notify_offer_review(offer)
            done += 1
        self.message_user(request, f"{done} aviso(s) {verb}. Se avisó a quien los publicó.", messages.SUCCESS)

    @admin.action(description="Aprobar y publicar 60 días (avisa a quien lo publicó)", permissions=["change"])
    def approve(self, request, queryset):
        self._review(request, queryset, OfferStatus.APPROVED, "aprobados")

    @admin.action(description="Rechazar (avisa a quien lo publicó)", permissions=["change"])
    def reject(self, request, queryset):
        self._review(request, queryset, OfferStatus.REJECTED, "rechazados")

    @admin.action(description="Ocultar de Ofertas (avisa a quien lo publicó)", permissions=["change"])
    def hide(self, request, queryset):
        self._review(request, queryset, OfferStatus.HIDDEN, "ocultados")
