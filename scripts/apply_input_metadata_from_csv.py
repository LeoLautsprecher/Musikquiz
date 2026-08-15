from __future__ import annotations

import csv
import re
import sys
import unicodedata
from collections import defaultdict
from pathlib import Path

from mutagen.easyid3 import EasyID3
from mutagen.id3 import ID3NoHeaderError

DUP_SUFFIX_RE = re.compile(r"^(?P<base>.+?)(?:-(?P<index>\d+))?$")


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


def parse_file_selector(stem: str) -> tuple[str, int]:
    m = DUP_SUFFIX_RE.match(stem)
    if not m:
        return stem, 1
    base = m.group("base") or stem
    idx = int(m.group("index") or "1")
    return base, idx


def load_rows(csv_path: Path) -> dict[str, list[dict[str, str]]]:
    grouped: dict[str, list[dict[str, str]]] = defaultdict(list)
    with csv_path.open("r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            track_name = (row.get("Track Name") or "").strip()
            if not track_name:
                continue
            grouped[norm_text(track_name)].append(row)
    return grouped


def find_relaxed_matches(grouped_rows: dict[str, list[dict[str, str]]], key: str) -> list[dict[str, str]]:
    matches: list[dict[str, str]] = []
    for row_key, rows in grouped_rows.items():
        if not row_key:
            continue
        if key == row_key or key in row_key or row_key in key:
            matches.extend(rows)
    return matches


def apply_tags(mp3_path: Path, row: dict[str, str]) -> None:
    try:
        tags = EasyID3(mp3_path)
    except ID3NoHeaderError:
        tags = EasyID3()

    title = (row.get("Track Name") or "").strip()
    album = (row.get("Album Name") or "").strip()
    artists_raw = (row.get("Artist Name(s)") or "").strip()
    date = (row.get("Release Date") or "").strip()
    genre_raw = (row.get("Genres") or "").strip()

    if title:
        tags["title"] = [title]
    if album:
        tags["album"] = [album]

    if artists_raw:
        artists = [a.strip() for a in artists_raw.split(";") if a.strip()]
        if artists:
            tags["artist"] = artists
            tags["albumartist"] = [artists[0]]

    if date:
        tags["date"] = [date]

    if genre_raw:
        genres = [g.strip() for g in genre_raw.split(",") if g.strip()]
        if genres:
            tags["genre"] = genres

    tags.save(mp3_path)


def main() -> int:
    root = Path("Splitter") / "Inputs"
    csv_path = root / "Liedliste.csv"

    if not csv_path.exists():
        print(f"CSV not found: {csv_path}")
        return 1

    grouped_rows = load_rows(csv_path)

    mp3_files = sorted(root.glob("*.mp3"), key=lambda p: p.name.lower())
    tagged = 0
    skipped = 0
    missing = 0

    for mp3 in mp3_files:
        stem = mp3.stem
        base, idx = parse_file_selector(stem)
        key = norm_text(base)
        candidates = grouped_rows.get(key, [])
        if not candidates:
            candidates = find_relaxed_matches(grouped_rows, key)

        if not candidates:
            missing += 1
            print(f"MISS {mp3.name}")
            continue

        row = candidates[min(idx - 1, len(candidates) - 1)]
        apply_tags(mp3, row)
        tagged += 1
        print(f"TAG  {mp3.name} <- {row.get('Track Name','').strip()} / {row.get('Artist Name(s)','').strip()}")

    print(f"DONE tagged={tagged} missing={missing} skipped={skipped} total={len(mp3_files)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
