from __future__ import annotations

import subprocess
from pathlib import Path

import imageio_ffmpeg

ROOT = Path(__file__).resolve().parents[1]
SOURCE_DIR = ROOT / "Splitter" / "Outputs"
TARGET_DIR = ROOT / "Splitter" / "Compressed Outputs"
BITRATE = "128k"
CHANNELS = 1


def iter_mp3_files(root: Path):
    return sorted(p for p in root.rglob("*.mp3") if p.is_file())


def compress_file(ffmpeg_exe: str, src: Path, dst: Path) -> None:
    dst.parent.mkdir(parents=True, exist_ok=True)

    cmd = [
        ffmpeg_exe,
        "-y",
        "-i",
        str(src),
        "-vn",
        "-codec:a",
        "libmp3lame",
        "-b:a",
        BITRATE,
        "-ac",
        str(CHANNELS),
        "-map_metadata",
        "0",
        str(dst),
    ]

    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def main() -> int:
    if not SOURCE_DIR.exists():
        print(f"Source folder not found: {SOURCE_DIR}")
        return 1

    ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
    files = iter_mp3_files(SOURCE_DIR)

    if not files:
        print("No MP3 files found in Outputs.")
        return 0

    converted = 0
    failed = 0

    for src in files:
        rel = src.relative_to(SOURCE_DIR)
        dst = TARGET_DIR / rel
        try:
            compress_file(ffmpeg_exe, src, dst)
            converted += 1
            print(f"OK   {rel}")
        except subprocess.CalledProcessError:
            failed += 1
            print(f"FAIL {rel}")

    print(f"DONE converted={converted} failed={failed} target='{TARGET_DIR}' bitrate={BITRATE} channels={CHANNELS}")
    return 0 if failed == 0 else 2


if __name__ == "__main__":
    raise SystemExit(main())
