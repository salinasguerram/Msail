from django.http import Http404
from django.utils.translation import gettext as _
from rest_framework.exceptions import NotFound, Throttled
from rest_framework.views import exception_handler


def api_exception_handler(exc, context):
    """
    - Agrega `retry_after` (segundos) cuando se supera un límite, para que la app muestre la espera.
    - «No encontrado»: Django arma un texto técnico en inglés ("No Boat matches the given query."); se reemplaza
      por un mensaje para el usuario, en su idioma.
    """
    response = exception_handler(exc, context)
    if response is None:
        return None
    if isinstance(exc, Throttled):
        response.data["retry_after"] = int(exc.wait or 0) + 1 if exc.wait is not None else None
    if isinstance(exc, (Http404, NotFound)) and isinstance(response.data, dict) and "detail" in response.data:
        response.data["detail"] = _("No encontramos lo que buscás.")
    return response
