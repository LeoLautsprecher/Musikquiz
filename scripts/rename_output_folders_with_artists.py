from __future__ import annotations

import csv
import re
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUTPUTS = ROOT / "Splitter" / "Outputs"
CSV_PATH = ROOT / "Splitter" / "Inputs" / "Liedliste.csv"
DUP_SUFFIX_RE = re.compile(r"^(?P<base>.+?)(?:-(?P<index>\d+))?$")


def sanitize_part(value: str) -> str:
    value = value.strip().replace(";", " & ")
    value = re.sub(r'[<>:"/\\|?*]', "_", value)
    value = value.rstrip(". ")
    return value


def parse_folder_selector(name: str) -> tuple[str, int]:
    match = DUP_SUFFIX_RE.match(name)
    if not match:
        return name, 1
    base = match.group("base") or name
    idx = int(match.group("index") or "1")
    return base, idx


def load_track_rows(csv_path: Path) -> dict[str, list[dict[str, str]]]:
    grouped: dict[str, list[dict[str, str]]] = defaultdict(list)
    with csv_path.open("r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            title = (row.get("Track Name") or "").strip()
            if title:
                grouped[title].append(row)
    return grouped


def main() -> None:
    if not OUTPUTS.exists() or not OUTPUTS.is_dir():
        raise SystemExit(f"Outputs folder not found: {OUTPUTS}")
    if not CSV_PATH.exists() or not CSV_PATH.is_file():
        raise SystemExit(f"CSV not found: {CSV_PATH}")

    grouped = load_track_rows(CSV_PATH)

    renamed = 0
    skipped = 0

    for folder in sorted((p for p in OUTPUTS.iterdir() if p.is_dir()), key=lambda p: p.name.lower()):
        base_title, occurrence = parse_folder_selector(folder.name)
        rows = grouped.get(base_title)
        if not rows:
            skipped += 1
            print(f"SKIP {folder.name} (no exact title match)")
            continue

        if occurrence > len(rows):
            skipped += 1
            print(f"SKIP {folder.name} (duplicate index {occurrence} > {len(rows)})")
            continue

        row = rows[occurrence - 1]
        artist = sanitize_part((row.get("Artist Name(s)") or "").strip())
        title = sanitize_part(base_title)
        if not artist or not title:
            skipped += 1
            print(f"SKIP {folder.name} (invalid artist/title)")
            continue

        target_name = f"{artist}_{title}"
        if folder.name == target_name:
            skipped += 1
            print(f"SKIP {folder.name} (already correct)")
            continue

        target = folder.with_name(target_name)
        if target.exists():
            skipped += 1
            print(f"SKIP {folder.name} (target exists: {target_name})")
            continue

        folder.rename(target)
        renamed += 1
        print(f"REN  {folder.name} -> {target_name}")

    print(f"DONE renamed={renamed} skipped={skipped}")


if __name__ == "__main__":
    main()
