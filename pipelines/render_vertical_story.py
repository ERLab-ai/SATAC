"""Stage 6 Dual-Output 9:16 Vertical Story Renderer (ADR-016 §2.10).

Renders any StoryScript v2 directly from the built IllustratedHexAtlas web bundle
(`apps/web/dist`) into a broadcast-ready 1080x1920 (9:16) H.264 MP4 video, a WebP
poster thumbnail, a time-synced Arabic SRT subtitle track, and a SHA-256 manifest.

Single Source of Truth:
  Story metadata, hookTitle, verticalVideoSpec, and beat captions are queried live
  from `window.__SATAC_STORY__` inside the built app—zero duplication between TS
  and Python, zero runtime LLM dependency (ADR-006).

Usage:
  python pipelines/render_vertical_story.py --list
  python pipelines/render_vertical_story.py --story year-92-three-continents
  python pipelines/render_vertical_story.py --story darb-zubaydah-hydrology --beat-sec 6.0
  python pipelines/render_vertical_story.py --all
"""

from __future__ import annotations

import argparse
import functools
import hashlib
import http.server
import json
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import urlencode

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DIST_DIR = REPO_ROOT / "apps" / "web" / "dist"
DEFAULT_OUT_DIR = REPO_ROOT / "artifacts" / "vertical_stories"

VIEWPORT_W = 540
VIEWPORT_H = 960
SCALE_FACTOR = 2
VIDEO_W = VIEWPORT_W * SCALE_FACTOR  # 1080
VIDEO_H = VIEWPORT_H * SCALE_FACTOR  # 1920


class _QuietStaticHandler(http.server.SimpleHTTPRequestHandler):
    """Silent static file handler serving apps/web/dist."""

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        return


def _start_static_server(dist_dir: Path) -> tuple[http.server.ThreadingHTTPServer, str]:
    handler = functools.partial(_QuietStaticHandler, directory=str(dist_dir))
    server = http.server.ThreadingHTTPServer(("localhost", 0), handler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, f"http://localhost:{port}"


def _resolve_ffmpeg(explicit_bin: str | None) -> str:
    if explicit_bin:
        p = Path(explicit_bin)
        if not p.exists():
            raise FileNotFoundError(f"FFmpeg binary not found: {explicit_bin}")
        return str(p)
    found = shutil.which("ffmpeg")
    if found:
        return found
    try:
        import imageio_ffmpeg  # type: ignore

        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception as exc:
        raise RuntimeError(
            "FFmpeg not found on PATH and imageio_ffmpeg is unavailable. "
            "Install FFmpeg or pass --ffmpeg-bin."
        ) from exc


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def _format_srt_ts(seconds: float) -> str:
    ms_total = max(0, int(round(seconds * 1000)))
    hrs, rem = divmod(ms_total, 3_600_000)
    mins, rem = divmod(rem, 60_000)
    secs, ms = divmod(rem, 1000)
    return f"{hrs:02d}:{mins:02d}:{secs:02d},{ms:03d}"


def _write_srt(beat_timings: list[dict[str, Any]], srt_path: Path) -> None:
    lines: list[str] = []
    for idx, b in enumerate(beat_timings, start=1):
        start_ts = _format_srt_ts(b["start_sec"])
        end_ts = _format_srt_ts(max(b["start_sec"] + 0.5, b["end_sec"] - 0.15))
        hook = str(b.get("paradoxHook") or "").strip()
        caption = str(b.get("caption") or "").strip()
        text = f"{hook}\n{caption}" if hook and caption else (hook or caption)
        lines.append(f"{idx}\n{start_ts} --> {end_ts}\n{text}\n")
    srt_path.write_text("\n".join(lines), encoding="utf-8")


def _compute_beat_durations(story: dict[str, Any], override_sec: float | None) -> list[float]:
    beats = story.get("beats") or []
    count = max(1, len(beats))
    if override_sec is not None:
        base = max(2.0, float(override_sec))
        return [base for _ in range(count)]

    spec = story.get("verticalVideoSpec") or {}
    target_sec = float(spec.get("targetSec") or (count * 8.0))
    base = max(4.5, min(11.0, target_sec / count))
    durations = [round(base, 2) for _ in range(count)]
    if count >= 2:
        # Slight extra dwell on opening hook & closing beat for pacing
        durations[0] = round(base + 1.0, 2)
        durations[-1] = round(base + 0.8, 2)
    return durations


def _fetch_catalog(base_url: str) -> list[dict[str, Any]]:
    from playwright.sync_api import sync_playwright

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page(viewport={"width": VIEWPORT_W, "height": VIEWPORT_H})
        page.goto(f"{base_url}/?studio=9x16", wait_until="domcontentloaded", timeout=30000)
        page.wait_for_function("() => Boolean(window.__SATAC_STORY__)", timeout=20000)
        stories = page.evaluate("() => window.__SATAC_STORY__.listStories()")
        browser.close()
        return stories


def render_story(
    *,
    base_url: str,
    story: dict[str, Any],
    out_dir: Path,
    ffmpeg_bin: str,
    beat_sec_override: float | None,
    fps: int,
    crf: int,
    audio_path: Path | None,
    keep_raw: bool,
) -> dict[str, Any]:
    from playwright.sync_api import sync_playwright

    story_id = str(story["id"])
    beats: list[dict[str, Any]] = list(story["beats"])
    durations = _compute_beat_durations(story, beat_sec_override)
    out_dir.mkdir(parents=True, exist_ok=True)

    mp4_path = out_dir / f"{story_id}_9x16.mp4"
    poster_webp_path = out_dir / f"{story_id}_9x16_poster.webp"
    srt_path = out_dir / f"{story_id}_9x16_ar.srt"
    manifest_path = out_dir / f"{story_id}_9x16.manifest.json"

    beat_timings: list[dict[str, Any]] = []

    with tempfile.TemporaryDirectory(prefix=f"satac_9x16_{story_id}_") as tmp_dir_str:
        tmp_dir = Path(tmp_dir_str)
        raw_video_dir = tmp_dir / "raw_video"
        raw_video_dir.mkdir(parents=True, exist_ok=True)
        poster_png_path = tmp_dir / "poster.png"

        qs = urlencode({"story": story_id, "beat": "0", "studio": "9x16"})
        story_url = f"{base_url}/?{qs}"

        with sync_playwright() as p:
            browser = p.chromium.launch(
                headless=True,
                args=[
                    "--use-gl=angle",
                    "--enable-webgl",
                    "--font-render-hinting=none",
                ],
            )
            context = browser.new_context(
                viewport={"width": VIEWPORT_W, "height": VIEWPORT_H},
                device_scale_factor=SCALE_FACTOR,
                record_video_dir=str(raw_video_dir),
                record_video_size={"width": VIDEO_W, "height": VIDEO_H},
            )
            page = context.new_page()
            rec_start_wall = time.perf_counter()
            page.goto(story_url, wait_until="domcontentloaded", timeout=30000)
            page.wait_for_function(
                "() => Boolean(window.__SATAC_STORY__) && window.__SATAC_STORY__.getState().activeStoryId !== null",
                timeout=20000,
            )
            # Wait for world + arabia relief images to hydrate cleanly
            page.wait_for_function(
                "() => { const st = window.__SATAC_STORY__.getState(); return st.worldImgLoaded && st.arabiaImgLoaded; }",
                timeout=20000,
            )
            # Allow initial camera ease & font paint to settle before trimming intro
            time.sleep(1.2)
            trim_start_sec = round(time.perf_counter() - rec_start_wall, 3)

            cursor_sec = 0.0
            for idx, beat in enumerate(beats):
                if idx > 0:
                    page.evaluate("(i) => window.__SATAC_STORY__.setBeat(i)", idx)
                dwell = durations[idx]
                if idx == 0:
                    # Capture crisp 1080x1920 poster after beat 0 settles
                    time.sleep(min(1.6, dwell * 0.4))
                    page.screenshot(path=str(poster_png_path), type="png")
                    rem = max(0.2, dwell - min(1.6, dwell * 0.4))
                    time.sleep(rem)
                else:
                    time.sleep(dwell)

                beat_timings.append(
                    {
                        "index": idx,
                        "id": beat["id"],
                        "stepTitle": beat["stepTitle"],
                        "yearBadge": beat["yearBadge"],
                        "effect": beat["effect"],
                        "paradoxHook": beat["paradoxHook"],
                        "caption": beat["caption"],
                        "start_sec": round(cursor_sec, 3),
                        "end_sec": round(cursor_sec + dwell, 3),
                        "duration_sec": dwell,
                    }
                )
                cursor_sec += dwell

            video_handle = page.video
            context.close()
            raw_webm = Path(video_handle.path()) if video_handle else None
            browser.close()

        if raw_webm is None or not raw_webm.exists():
            raise RuntimeError(f"Playwright failed to produce raw video for {story_id}")

        if keep_raw:
            shutil.copy2(raw_webm, out_dir / f"{story_id}_9x16_raw.webm")

        total_duration = round(cursor_sec, 3)

        # 1. Convert poster PNG -> WebP (1080x1920)
        subprocess.run(
            [
                ffmpeg_bin,
                "-y",
                "-i",
                str(poster_png_path),
                "-c:v",
                "libwebp",
                "-quality",
                "86",
                str(poster_webp_path),
            ],
            check=True,
            capture_output=True,
            text=True,
        )

        # 2. Transcode raw WebM -> H.264 MP4 (+faststart, 1080x1920, yuv420p)
        vf = (
            f"scale={VIDEO_W}:{VIDEO_H}:force_original_aspect_ratio=decrease,"
            f"pad={VIDEO_W}:{VIDEO_H}:(ow-iw)/2:(oh-ih)/2:color=#080e16,"
            f"fps={fps}"
        )
        cmd = [
            ffmpeg_bin,
            "-y",
            "-ss",
            f"{trim_start_sec:.3f}",
            "-i",
            str(raw_webm),
        ]
        if audio_path is not None:
            cmd.extend(["-i", str(audio_path)])

        cmd.extend(
            [
                "-t",
                f"{total_duration:.3f}",
                "-vf",
                vf,
                "-c:v",
                "libx264",
                "-preset",
                "medium",
                "-crf",
                str(crf),
                "-pix_fmt",
                "yuv420p",
                "-movflags",
                "+faststart",
            ]
        )
        if audio_path is not None:
            cmd.extend(["-c:a", "aac", "-b:a", "192k", "-shortest"])
        else:
            cmd.append("-an")
        cmd.append(str(mp4_path))

        res = subprocess.run(cmd, capture_output=True, text=True)
        if res.returncode != 0:
            raise RuntimeError(f"FFmpeg transcode failed ({res.returncode}):\n{res.stderr}")

    _write_srt(beat_timings, srt_path)

    manifest = {
        "schema_version": "1.0",
        "adr_ref": "ADR-016 §2.10",
        "story_id": story_id,
        "archetype": story.get("archetype"),
        "archetype_label": story.get("archetypeLabel"),
        "title": story.get("title"),
        "hook_title": story.get("hookTitle"),
        "era_badge": story.get("eraBadge"),
        "vertical_video_spec": story.get("verticalVideoSpec"),
        "output": {
            "mp4": mp4_path.name,
            "mp4_sha256": _sha256_file(mp4_path),
            "mp4_bytes": mp4_path.stat().st_size,
            "poster_webp": poster_webp_path.name,
            "poster_sha256": _sha256_file(poster_webp_path),
            "srt_ar": srt_path.name,
            "resolution": f"{VIDEO_W}x{VIDEO_H}",
            "aspect": "9:16",
            "fps": fps,
            "total_duration_sec": total_duration,
            "has_audio": audio_path is not None,
        },
        "beats": beat_timings,
        "rendered_at_utc": datetime.now(timezone.utc).isoformat(),
    }
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    return manifest


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Render SATAC StoryScript v2 stories into 9:16 vertical videos (Stage 6)."
    )
    parser.add_argument("--story", help="Single StoryScript v2 ID to render.")
    parser.add_argument("--all", action="store_true", help="Render all available stories.")
    parser.add_argument("--list", action="store_true", help="List available stories and exit.")
    parser.add_argument("--dist-dir", type=Path, default=DEFAULT_DIST_DIR, help="Built web dist directory.")
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR, help="Output directory for MP4/WebP/SRT.")
    parser.add_argument("--beat-sec", type=float, default=None, help="Override dwell seconds per beat.")
    parser.add_argument("--fps", type=int, default=30, help="Output frames per second (default: 30).")
    parser.add_argument("--crf", type=int, default=18, help="H.264 CRF quality (default: 18).")
    parser.add_argument("--audio", type=Path, default=None, help="Optional Arabic narration audio file to mux.")
    parser.add_argument("--ffmpeg-bin", default=None, help="Explicit path to ffmpeg executable.")
    parser.add_argument("--keep-raw", action="store_true", help="Keep raw Playwright WebM capture.")
    args = parser.parse_args(argv)

    if not args.dist_dir.exists() or not (args.dist_dir / "index.html").exists():
        print(
            f"ERROR: Built dist directory not found at {args.dist_dir}. Run `npm run build` in apps/web first.",
            file=sys.stderr,
        )
        return 2

    if args.audio is not None and not args.audio.exists():
        print(f"ERROR: Audio file not found: {args.audio}", file=sys.stderr)
        return 2

    server, base_url = _start_static_server(args.dist_dir)
    try:
        catalog = _fetch_catalog(base_url)
        if args.list:
            print(f"Discovered {len(catalog)} StoryScript v2 entries:")
            for s in catalog:
                spec = s.get("verticalVideoSpec") or {}
                print(
                    f"  - {s['id']} | {s['archetype']} ({s['beatCount']} beats, "
                    f"target={spec.get('targetSec', '?')}s) | {s.get('hookTitle')}"
                )
            return 0

        if not args.story and not args.all:
            parser.error("Specify --story <id>, --all, or --list.")

        if args.all:
            targets = catalog
        else:
            targets = [s for s in catalog if s["id"] == args.story]
            if not targets:
                available = ", ".join(s["id"] for s in catalog)
                print(f"ERROR: Unknown story '{args.story}'. Available: {available}", file=sys.stderr)
                return 2

        ffmpeg_bin = _resolve_ffmpeg(args.ffmpeg_bin)
        print(f"Using FFmpeg: {ffmpeg_bin}")

        for story in targets:
            t0 = time.perf_counter()
            print(f"Rendering 9:16 vertical story: {story['id']} ({story['beatCount']} beats)...")
            manifest = render_story(
                base_url=base_url,
                story=story,
                out_dir=args.out_dir,
                ffmpeg_bin=ffmpeg_bin,
                beat_sec_override=args.beat_sec,
                fps=args.fps,
                crf=args.crf,
                audio_path=args.audio,
                keep_raw=args.keep_raw,
            )
            elapsed = time.perf_counter() - t0
            out = manifest["output"]
            print(
                f"DONE {story['id']}: {out['mp4']} ({out['mp4_bytes']:,} bytes, "
                f"{out['total_duration_sec']}s, {out['resolution']} @ {out['fps']}fps) in {elapsed:.1f}s"
            )
        return 0
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    raise SystemExit(main())
