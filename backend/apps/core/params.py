"""Ayudas para leer parámetros de la URL sin que un valor raro rompa la consulta."""

# Mayor id que entra en una columna entera de la base (PostgreSQL y SQLite aceptan al menos 2^31 - 1).
MAX_ID = 2**31 - 1


def is_id(value):
    """True si el texto es un id válido: solo dígitos y dentro del rango de la base."""
    return isinstance(value, str) and value.isdigit() and 0 < int(value) <= MAX_ID
