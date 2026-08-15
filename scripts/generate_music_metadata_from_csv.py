from __future__ import annotations

import csv
import json
import re
import unicodedata
from pathlib import Path
from typing import Any

from mutagen import File as MutagenFile

ROOT = Path(__file__).resolve().parents[1]
MUSIC_DIR = ROOT / "Music"
CSV_PATH = ROOT / "Splitter" / "Inputs" / "Liedliste.csv"
AUDIO_EXTS = {".mp3", ".wav", ".flac", ".ogg", ".m4a", ".aac", ".opus", ".mp4"}


def norm_text(value: str) -> str:
    value = unicodedata.normalize("NFKC", value)
    value = (
        value.replace("\u2019", "'")
        .replace("\u2018", "'")
        .replace("\u201c", '"')
        .replace("\u201d", '"')
        .replace("\x92", "'")
    )
    value = value.lower().strip()
    value = re.sub(r"[^a-z0-9]+", " ", value)
    value = re.sub(r"\s+", " ", value).strip()
    return value


def parse_folder_name(folder_name: str) -> tuple[str, str]:
    idx = folder_name.find("_")
    if idx == -1:
        clean = folder_name.replace("_", " ").strip()
        return clean, clean
    artist = folder_name[:idx].replace("_", " ").strip()
    title = folder_name[idx + 1 :].replace("_", " ").strip()
    return artist, title


def format_duration(seconds: float | int | None) -> str:
    if not seconds or seconds <= 0:
        return "-"
    total = int(round(float(seconds)))
    return f"{total // 60}:{str(total % 60).zfill(2)}"


def probe_duration(audio_file: Path) -> str:
    try:
        meta = MutagenFile(audio_file)
        duration = getattr(getattr(meta, "info", None), "length", None)
        return format_duration(duration)
    except Exception:
        return "-"


def load_csv_rows(csv_path: Path) -> list[dict[str, str]]:
    with csv_path.open("r", encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def select_row(rows: list[dict[str, str]], artist: str, title: str) -> dict[str, str] | None:
    title_key = norm_text(title)
    artist_key = norm_text(artist)

    exact_title = [r for r in rows if norm_text((r.get("Track Name") or "").strip()) == title_key]
    if not exact_title:
        return None

    if len(exact_title) == 1:
        return exact_title[0]

    artist_matches: list[dict[str, str]] = []
    for row in exact_title:
        artists_raw = (row.get("Artist Name(s)") or "").strip()
        artists = [norm_text(a) for a in artists_raw.split(";") if a.strip()]
        if artist_key in artists:
            artist_matches.append(row)

    return artist_matches[0] if artist_matches else exact_title[0]


def build_metadata(folder: Path, csv_rows: list[dict[str, str]]) -> tuple[dict[str, Any], bool]:
    artist, title = parse_folder_name(folder.name)
    audio_files = sorted([p for p in folder.iterdir() if p.is_file() and p.suffix.lower() in AUDIO_EXTS])

    duration = probe_duration(audio_files[0]) if audio_files else "-"
    track_count = len(audio_files)

    matched_row = select_row(csv_rows, artist, title)
    release_date = (matched_row.get("Release Date") or "").strip() if matched_row else ""
    album_name = (matched_row.get("Album Name") or "").strip() if matched_row else ""

    metadata = {
        "artist": artist,
        "title": title,
        "trackCount": track_count,
        "duration": duration,
        "releaseDate": release_date,
        "albumName": album_name,
    }
    return metadata, matched_row is not None


def main() -> int:
    if not MUSIC_DIR.exists():
        print(f"Music folder not found: {MUSIC_DIR}")
        return 1
    if not CSV_PATH.exists():
        print(f"CSV not found: {CSV_PATH}")
        return 1

    csv_rows = load_csv_rows(CSV_PATH)
    folders = sorted([p for p in MUSIC_DIR.iterdir() if p.is_dir()])

    written = 0
    matched = 0

    for folder in folders:
        metadata, is_matched = build_metadata(folder, csv_rows)
        target = folder / "metadata.json"
        target.write_text(json.dumps(metadata, ensure_ascii=False, indent=2), encoding="utf-8")
        written += 1
        matched += int(is_matched)
        status = "MATCH" if is_matched else "NOCSV"
        print(f"{status} {folder.name} -> metadata.json")

    print(f"DONE written={written} csvMatched={matched} csvMissing={written - matched}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
