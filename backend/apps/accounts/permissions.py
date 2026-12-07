from django.utils.translation import gettext_lazy as _
from rest_framework import permissions


class VerifiedEmailForActions(permissions.BasePermission):
    """
    Pedir amarre o presupuesto, comprar o abrir una tienda manda emails a terceros (marinas, profesionales,
    vendedores): solo con el email verificado, así una cuenta falsa no puede usarse para mandarles spam.
    """

    message = _("Verificá tu email para hacer esto: te mandamos un código al registrarte (podés pedir otro desde tu perfil).")

    def has_permission(self, request, view):
        if request.method in permissions.SAFE_METHODS:
            return True
        user = request.user
        return bool(user and user.is_authenticated and user.email_verified)
