"""
Limpieza diaria de datos vencidos, para que las tablas no crezcan sin fin:
- tokens de sesión de la app ya vencidos (y su lista de bloqueados),
- sesiones vencidas del panel,
- códigos por email vencidos o usados hace más de un día.
Lo corre el cron diario (apps/core/cron.py); también se puede correr a mano.
"""

from datetime import timedelta

from django.core.management import call_command
from django.core.management.base import BaseCommand
from django.db.models import Q
from django.utils import timezone


class Command(BaseCommand):
    help = "Borra tokens, sesiones y códigos vencidos."

    def handle(self, *args, **options):
        from rest_framework_simplejwt.token_blacklist.models import OutstandingToken

        from apps.accounts.models import EmailCode

        now = timezone.now()
        tokens = OutstandingToken.objects.filter(expires_at__lt=now).count()
        call_command("flushexpiredtokens", verbosity=0)
        call_command("clearsessions", verbosity=0)
        old = now - timedelta(days=1)
        codes, _detail = EmailCode.objects.filter(Q(expires_at__lt=old) | Q(used_at__lt=old)).delete()
        self.stdout.write(f"{tokens} tokens vencidos y {codes} códigos borrados; sesiones vencidas limpias.")
