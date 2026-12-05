from django.utils.translation import gettext_lazy as _
from rest_framework import permissions

from .models import premium_locked


class PremiumForActions(permissions.BasePermission):
    """Mirar es libre; comprar, vender, pedir amarre o presupuesto es para MSAIL Premium (si PREMIUM_GATE está prendido)."""

    message = _("Esto es para miembros de MSAIL Premium.")

    def has_permission(self, request, view):
        return request.method in permissions.SAFE_METHODS or not premium_locked(request.user)
