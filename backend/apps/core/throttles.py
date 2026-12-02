from rest_framework.throttling import ScopedRateThrottle


class SuccessOnlyThrottle(ScopedRateThrottle):
    """
    Límite por hora que cuenta solo los envíos que salieron bien (un pedido creado), no los intentos con errores
    de tipeo: así un navegante que corrige una fecha varias veces no queda bloqueado.
    La vista llama a `SuccessOnlyThrottle.record(request, view)` después de guardar.
    """

    def throttle_success(self):
        return True  # revisa el límite pero no anota el intento

    @classmethod
    def record(cls, request, view):
        throttle = cls()
        throttle.allow_request(request, view)  # calcula la clave y el historial (sin anotar)
        if getattr(throttle, "key", None) is None or throttle.rate is None:
            return
        throttle.history.insert(0, throttle.now)
        throttle.cache.set(throttle.key, throttle.history, throttle.duration)
