from __future__ import annotations

import argparse
import json
import re
import unicodedata
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

try:
    from mutagen import File as MutagenFile
except Exception as exc:  # pragma: no cover
    raise SystemExit(
        "mutagen is required. Install with: python -m pip install mutagen"
    ) from exc

AUDIO_EXTS = {".mp3", ".wav", ".flac", ".ogg", ".m4a", ".aac", ".opus"}

# Fixed display order; anything else is sorted alphabetically underneath.
STEM_ORDER = ["drums", "bass", "guitar", "piano", "other", "vocals"]


def stem_sort_key(name: str) -> tuple[int, str]:
    normalized = name.strip().lower()
    rank = STEM_ORDER.index(normalized) if normalized in STEM_ORDER else len(STEM_ORDER)
    return (rank, normalized)


@dataclass
class StemRow:
    file: str
    name: str


@dataclass
class SongRow:
    sourcePrefix: str
    title: str
    artist: str
    folder: str
    albumName: str | None = None
    releaseDate: str | None = None
    duration: str | None = None
    stems: list[StemRow] = field(default_factory=list)


def normalize_key(value: str) -> str:
    text = unicodedata.normalize("NFKD", value)
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    text = re.sub(r"\s+", " ", text.strip().lower())
    return text


def get_song_prefix(filename: str) -> str:
    base = Path(filename).stem
    idx = base.lower().find("_stem_")
    if idx == -1:
        return base.strip()
    return base[:idx].strip()


def extract_stem_name(filename: str) -> str:
    base = Path(filename).stem
    match = re.search(r"_STEM_(.+)$", base, flags=re.IGNORECASE)
    if match:
        return re.sub(r"[_-]+", " ", match.group(1)).strip()
    pretty = re.sub(r"^\d+[_\s-]?", "", base)
    return re.sub(r"[_-]+", " ", pretty).strip()


def to_duration_string(seconds: float | int | None) -> str | None:
    if not seconds:
        return None
    total = int(round(float(seconds)))
    if total <= 0:
        return None
    return f"{total // 60}:{str(total % 60).zfill(2)}"


def read_text_value(values: Any) -> str | None:
    if isinstance(values, list):
        for item in values:
            if isinstance(item, str) and item.strip():
                return item.strip()
        return None
    if isinstance(values, str) and values.strip():
        return values.strip()
    return None


def parse_release_date(tag_value: str | None) -> str | None:
    if not tag_value:
        return None
    match = re.search(r"\b(19|20)\d{2}\b", tag_value)
    if match:
        return match.group(0)
    return tag_value.strip() if tag_value.strip() else None


def read_audio_metadata(file_path: Path) -> dict[str, Any]:
    title = get_song_prefix(file_path.name)
    artist = "Unbekannt"
    album_name = None
    release_date = None
    duration = None

    try:
        audio_any = MutagenFile(file_path)
        info = getattr(audio_any, "info", None)
        duration = to_duration_string(getattr(info, "length", None))
    except Exception:
        pass

    try:
        audio_easy = MutagenFile(file_path, easy=True)
        if audio_easy:
            title = read_text_value(audio_easy.get("title")) or title
            artist = read_text_value(audio_easy.get("artist")) or artist
            album_name = read_text_value(audio_easy.get("album")) or album_name

            release_date = (
                parse_release_date(read_text_value(audio_easy.get("date")))
                or parse_release_date(read_text_value(audio_easy.get("year")))
                or release_date
            )
    except Exception:
        pass

    return {
        "title": title,
        "artist": artist,
        "albumName": album_name,
        "releaseDate": release_date,
        "duration": duration,
    }


def collect_audio_files(root: Path) -> list[Path]:
    return sorted(
        path for path in root.rglob("*") if path.is_file() and path.suffix.lower() in AUDIO_EXTS
    )


def build_catalog_rows(music_dir: Path) -> list[SongRow]:
    files = collect_audio_files(music_dir)
    grouped: dict[str, SongRow] = {}

    for file_path in files:
        prefix = get_song_prefix(file_path.name)
        group_key = normalize_key(prefix)
        folder = file_path.parent.relative_to(music_dir).as_posix()

        if group_key not in grouped:
            meta = read_audio_metadata(file_path)
            grouped[group_key] = SongRow(
                sourcePrefix=prefix,
                title=meta["title"],
                artist=meta["artist"],
                albumName=meta["albumName"],
                releaseDate=meta["releaseDate"],
                duration=meta["duration"],
                folder=folder,
            )

        grouped[group_key].stems.append(
            StemRow(file=file_path.name, name=extract_stem_name(file_path.name))
        )

    rows = list(grouped.values())
    for row in rows:
        row.stems.sort(key=lambda stem: stem_sort_key(stem.name))

    rows.sort(key=lambda row: (row.artist.lower(), row.title.lower()))
    return rows


def write_catalog(rows: list[SongRow], output_path: Path) -> None:
    payload = {
        "version": 1,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "songs": [
            {
                "sourcePrefix": row.sourcePrefix,
                "title": row.title,
                "artist": row.artist,
                "albumName": row.albumName,
                "releaseDate": row.releaseDate,
                "duration": row.duration,
                "folder": row.folder,
                "stems": [{"file": stem.file, "name": stem.name} for stem in row.stems],
            }
            for row in rows
        ],
    }

    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Generate 001_Songs_Catalog.json for fast metadata loading in the web app."
    )
    parser.add_argument(
        "--music-dir",
        type=Path,
        default=Path("Music"),
        help="Path to the music root folder (default: Music)",
    )
    parser.add_argument(
        "--out",
        type=Path,
        default=Path("Music") / "001_Songs_Catalog.json",
        help="Output JSON path (default: Music/001_Songs_Catalog.json)",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    music_dir = args.music_dir.resolve()
    out_path = args.out.resolve()

    if not music_dir.exists():
        print(f"Music folder not found: {music_dir}")
        return 1

    rows = build_catalog_rows(music_dir)
    write_catalog(rows, out_path)

    print(f"Wrote catalog: {out_path}")
    print(f"Songs: {len(rows)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
