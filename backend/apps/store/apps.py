from django.apps import AppConfig


class StoreConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.store"
    verbose_name = "Tienda"

    def ready(self):
        # Al borrar una foto (o el producto) se borra también el archivo del bucket.
        from apps.core.signals import connect

        from .models import ProductPhoto

        connect(ProductPhoto)
