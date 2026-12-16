from django.apps import AppConfig


class OffersConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.offers"
    verbose_name = "Ofertas"

    def ready(self):
        # Al borrar una foto (o el aviso) se borra también el archivo del bucket.
        from apps.core.signals import connect

        from .models import OfferPhoto

        connect(OfferPhoto)
