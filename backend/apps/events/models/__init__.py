"""
Modelos de las regatas, separados por tema:

- event.py: la regata (Event), sus categorías, seguidores y barcos de MSAIL anotados.
- documents.py: aviso de regata, instrucciones y otros documentos.
- results.py: la clasificación final.
- media.py: fotos y videos de la galería.
- race_tracks.py: el GPS de cada barco en cada carrera.

Todo se sigue importando desde `apps.events.models`, como antes.
"""

from .documents import PDF_MAX_MB, DocumentKind, EventDocument
from .event import (
    YOUTUBE_HOSTS,
    Division,
    Event,
    EventCategory,
    EventEntry,
    EventFollow,
    EventStatus,
    EventType,
    RankingLevel,
    is_youtube_url,
)
from .media import VIDEO_PATTERNS, EventMedia, MediaKind, parse_video_url
from .race_tracks import BoatTrack, RaceTrack
from .results import EventResult, ResultStatus

__all__ = [
    "PDF_MAX_MB",
    "VIDEO_PATTERNS",
    "YOUTUBE_HOSTS",
    "BoatTrack",
    "Division",
    "DocumentKind",
    "Event",
    "EventCategory",
    "EventDocument",
    "EventEntry",
    "EventFollow",
    "EventMedia",
    "EventResult",
    "EventStatus",
    "EventType",
    "MediaKind",
    "RaceTrack",
    "RankingLevel",
    "ResultStatus",
    "is_youtube_url",
    "parse_video_url",
]
