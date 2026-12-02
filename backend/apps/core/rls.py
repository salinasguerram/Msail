"""Seguridad a nivel de fila (RLS) en Supabase.

Supabase expone todas las tablas del esquema `public` por su API automática (PostgREST), con la clave pública
del proyecto. La app no usa esa API: Django se conecta directo como dueño de las tablas, y al dueño no lo limita
RLS. Por eso alcanza con activar RLS sin ninguna regla: la API no puede leer ni escribir nada y Django sigue igual.
"""

from django.db import connections
from django.db.models.signals import post_migrate


def enable_rls(using="default"):
    """Activa RLS en las tablas de `public` que todavía no lo tienen. Devuelve los nombres de las tablas cambiadas."""
    connection = connections[using]
    if connection.vendor != "postgresql":
        return []
    with connection.cursor() as cursor:
        cursor.execute("SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND NOT rowsecurity")
        tables = [row[0] for row in cursor.fetchall()]
        for table in tables:
            cursor.execute(f"ALTER TABLE public.{connection.ops.quote_name(table)} ENABLE ROW LEVEL SECURITY")
    return tables


API_ROLES = ("anon", "authenticated")  # los roles con los que entra la API automática de Supabase
STORAGE_MAX_BYTES = 25 * 1024 * 1024  # el archivo más grande que sube la app es un PDF de 20 MB


def revoke_api_access(using="default"):
    """
    Segunda capa además de RLS: la API automática de Supabase (roles anon y authenticated) pierde todo permiso
    sobre tablas, secuencias y funciones de `public`, también las que se creen después. Django no se ve afectado:
    entra con el usuario dueño de las tablas. Devuelve True si hizo cambios.
    """
    connection = connections[using]
    if connection.vendor != "postgresql":
        return False
    with connection.cursor() as cursor:
        cursor.execute("SELECT rolname FROM pg_roles WHERE rolname = ANY(%s)", [list(API_ROLES)])
        roles = [row[0] for row in cursor.fetchall()]
        if not roles:  # no es Supabase
            return False
        cursor.execute(
            "SELECT count(*) FROM information_schema.role_table_grants WHERE table_schema = 'public' AND grantee = ANY(%s)",
            [roles],
        )
        if cursor.fetchone()[0] == 0:
            return False
        who = ", ".join(roles)
        cursor.execute(f"REVOKE ALL ON ALL TABLES IN SCHEMA public FROM {who}")
        cursor.execute(f"REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM {who}")
        cursor.execute(f"REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM {who}")
        cursor.execute(f"ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM {who}")
        cursor.execute(f"ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM {who}")
        cursor.execute(f"ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM {who}")
    return True


def limit_storage_uploads(using="default"):
    """Tamaño máximo de archivo en el bucket de fotos y documentos (antes no tenía límite)."""
    from django.conf import settings

    bucket = getattr(settings, "SUPABASE_STORAGE_BUCKET", "")
    connection = connections[using]
    if not bucket or connection.vendor != "postgresql":
        return False
    with connection.cursor() as cursor:
        cursor.execute("SELECT to_regclass('storage.buckets') IS NOT NULL")
        if not cursor.fetchone()[0]:
            return False
        cursor.execute(
            "UPDATE storage.buckets SET file_size_limit = %s WHERE id = %s AND file_size_limit IS DISTINCT FROM %s",
            [STORAGE_MAX_BYTES, bucket, STORAGE_MAX_BYTES],
        )
        return cursor.rowcount > 0


def secure_database(using="default"):
    return {"rls": enable_rls(using), "api_revoked": revoke_api_access(using), "storage_limited": limit_storage_uploads(using)}


def _after_migrate(sender, using="default", **kwargs):
    # post_migrate llega una vez por app (solo las que tienen modelos). La primera hace los cambios pendientes;
    # las siguientes no encuentran nada para hacer.
    secure_database(using)


def connect_rls():
    post_migrate.connect(_after_migrate, dispatch_uid="msail_enable_rls")
