from __future__ import annotations

import argparse
import re
from pathlib import Path

PATTERN = re.compile(r"\(([^()]+)\)\s*$")


def unique_target(base_dir: Path, stem_name: str, suffix: str) -> Path:
    candidate = base_dir / f"{stem_name}{suffix}"
    if not candidate.exists():
        return candidate

    i = 2
    while True:
        candidate = base_dir / f"{stem_name}_{i}{suffix}"
        if not candidate.exists():
            return candidate
        i += 1


def planned_target(path: Path) -> Path | None:
    match = PATTERN.search(path.stem)
    if not match:
        return None

    new_stem = match.group(1).strip()
    if not new_stem:
        return None

    return path.with_name(f"{new_stem}{path.suffix}")


def run(root: Path, dry_run: bool) -> tuple[int, int]:
    renamed = 0
    skipped = 0

    files = sorted([p for p in root.rglob("*") if p.is_file()])
    for src in files:
        target = planned_target(src)
        if target is None:
            skipped += 1
            continue

        if src.name == target.name:
            skipped += 1
            continue

        safe_target = unique_target(src.parent, target.stem, target.suffix)

        if dry_run:
            print(f"DRY  {src} -> {safe_target}")
        else:
            src.rename(safe_target)
            print(f"REN  {src} -> {safe_target}")

        renamed += 1

    return renamed, skipped


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Rename files to keep only trailing bracket content, e.g. '10_Aus uns_(Bass).mp3' -> 'Bass.mp3'."
    )
    parser.add_argument("root", type=Path, help="Root folder to scan recursively (e.g. Music)")
    parser.add_argument("--dry-run", action="store_true", help="Show what would be renamed without changing files")
    args = parser.parse_args()

    root = args.root.resolve()
    if not root.exists() or not root.is_dir():
        raise SystemExit(f"Invalid folder: {root}")

    renamed, skipped = run(root, args.dry_run)
    mode = "DRY RUN" if args.dry_run else "DONE"
    print(f"{mode}: renamed={renamed}, skipped={skipped}")


if __name__ == "__main__":
    main()
