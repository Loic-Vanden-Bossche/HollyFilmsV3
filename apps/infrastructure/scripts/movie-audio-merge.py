"""Add a verified French soundtrack to an existing Radarr movie."""

import argparse
import fcntl
import json
import os
import shutil
import statistics
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np


FRENCH = {"fr", "fra", "fre"}
ENGLISH = {"en", "eng"}
RADARR = "http://radarr.radarr.svc.cluster.local:7878/api/v3"
SAB = "http://sabnzbd.sabnzbd.svc.cluster.local:8080/api"
JELLYFIN = "http://jellyfin.jellyfin.svc.cluster.local:8096"


def api(service, url, headers=None, method="GET", payload=None):
    body = None if payload is None else json.dumps(payload).encode()
    request = urllib.request.Request(url, data=body, headers=headers or {}, method=method)
    if body is not None:
        request.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(request, timeout=75) as response:
            result = response.read()
            return json.loads(result) if result else None
    except urllib.error.HTTPError as error:
        raise RuntimeError(f"{service} {method} returned HTTP {error.code}") from None
    except (urllib.error.URLError, TimeoutError):
        raise RuntimeError(f"{service} {method} could not complete") from None


def checked_path(path, root):
    resolved = Path(path).resolve(strict=True)
    if not resolved.is_relative_to(root) or resolved == root:
        raise RuntimeError(f"Path is outside {root}")
    return resolved


def command(args, timeout, success_codes=(0,)):
    result = subprocess.run(args, capture_output=True, timeout=timeout, check=False)
    if result.returncode not in success_codes:
        raise RuntimeError(f"{args[0]} failed: {result.stderr.decode(errors='replace')[-600:]}")
    return result.stdout


def probe(path):
    return json.loads(command([
        "ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(path)
    ], timeout=90))


def tracks(info, kind):
    return [stream for stream in info["streams"] if stream["codec_type"] == kind]


def language(stream):
    return stream.get("tags", {}).get("language", "").lower()


def sample(path, start, duration, rate):
    frames = command([
        "ffmpeg", "-nostdin", "-v", "error", "-ss", f"{start:.5f}", "-threads", "2",
        "-i", str(path), "-t", f"{duration:.5f}", "-map", "0:v:0", "-an", "-sn", "-dn",
        "-filter_threads", "1", "-vf", f"fps={rate},crop=iw*0.7:ih*0.7,scale=40:24:flags=area,format=gray",
        "-threads", "1", "-f", "rawvideo", "pipe:1",
    ], timeout=300)
    pixels = np.frombuffer(frames, dtype=np.uint8).reshape(-1, 960).astype(np.float32)
    pixels -= pixels.mean(axis=1, keepdims=True)
    deviation = pixels.std(axis=1, keepdims=True)
    return pixels / np.maximum(deviation, 4), deviation[:, 0] >= 8


def best_match(reference, candidate, rate):
    frames, textured = reference
    other, _ = candidate
    if len(frames) != rate * 4 or len(other) < len(frames) or textured.sum() < rate * 2:
        return None
    scores = np.array([
        np.mean(frames[textured] * other[index:index + len(frames)][textured])
        for index in range(len(other) - len(frames) + 1)
    ])
    best = int(np.argmax(scores))
    distant = scores[np.abs(np.arange(len(scores)) - best) >= rate]
    if scores[best] < 0.74 or (distant.size and distant.max() >= scores[best] - 0.025):
        return None
    return best / rate, float(scores[best])


def align(source, donor, duration, donor_duration, radius=30):
    if abs(duration - donor_duration) > radius:
        raise RuntimeError("Movie durations differ too much for a constant audio offset")
    offsets = []
    for fraction in (0.07, 0.25, 0.5, 0.75, 0.92):
        anchor = round(duration * fraction, 3)
        start = max(0, anchor - radius)
        coarse = best_match(sample(source, anchor, 4, 8), sample(donor, start, 2 * radius + 4, 8), 8)
        if coarse is None:
            print(f"No reliable image match at {fraction:.0%}", flush=True)
            continue
        fine_start = max(0, start + coarse[0] - 0.5)
        fine = best_match(sample(source, anchor, 4, 24), sample(donor, fine_start, 5, 24), 24)
        if fine is not None:
            shift = fine_start + fine[0] - anchor
            offsets.append((fraction, shift))
            print(f"Image match at {fraction:.0%}: audio offset {shift:+.3f}s, score {fine[1]:.2f}", flush=True)
    shifts = [shift for _, shift in offsets]
    if len(shifts) < 4 or offsets[0][0] > 0.25 or offsets[-1][0] < 0.75 or max(shifts) - min(shifts) > 0.125:
        raise RuntimeError("The sources do not have a verified common edit and constant offset")
    return statistics.median(shifts)


def write_french_audio(donor, output, duration, donor_track, offset):
    if offset >= 0:
        delay = f"atrim=start={offset:.5f},asetpts=PTS-STARTPTS"
    else:
        delay = f"asetpts=PTS-STARTPTS,adelay={round(-offset * 1000)}:all=1"
    audio_filter = f"[0:{donor_track['index']}]{delay},apad,atrim=duration={duration:.5f}[french]"
    command([
        "ffmpeg", "-nostdin", "-v", "error", "-y", "-i", str(donor), "-filter_complex", audio_filter,
        "-map", "[french]", "-c:a", "aac", "-b:a", "384k" if donor_track["channels"] > 2 else "192k",
        "-metadata:s:a:0", "language=fra", "-metadata:s:a:0", "title=Français", str(output),
    ], timeout=5400)


def interleaved(path, info):
    video = tracks(info, "video")[0]["index"]
    french = next(stream["index"] for stream in tracks(info, "audio") if language(stream) in FRENCH)
    duration = float(info["format"]["duration"])
    for start in (0, duration * 0.25, duration * 0.8):
        interval = f"{start:.3f}%+#256"
        packets = json.loads(command([
            "ffprobe", "-v", "error", "-read_intervals", interval, "-show_packets",
            "-show_entries", "packet=stream_index,pts_time,pos", "-of", "json", str(path),
        ], timeout=90))["packets"]
        first = {}
        for packet in packets:
            if "pts_time" in packet and "pos" in packet:
                first.setdefault(packet["stream_index"], packet)
        if video not in first or french not in first:
            return False
        if (abs(float(first[video]["pts_time"]) - float(first[french]["pts_time"])) > 0.5
                or abs(int(first[video]["pos"]) - int(first[french]["pos"])) > 1_000_000):
            return False
    return True


def merge(source, french_audio, output, source_info):
    duration = float(source_info["format"]["duration"])
    track_number = len(tracks(source_info, "audio"))
    mkvmerge = "/tools/mkvmerge"
    identification = json.loads(command([mkvmerge, "-J", str(source)], timeout=90))
    order = ",".join(f"0:{track['id']}" for track in identification["tracks"]) + ",1:0"
    command([
        mkvmerge, "--quiet", "--output", str(output), "--track-order", order, str(source),
        "--no-global-tags", "--no-chapters", "--language", "0:fre", "--track-name", "0:Français",
        "--default-track-flag", "0:no", str(french_audio),
    ], timeout=5400, success_codes=(0, 1))
    result = probe(output)
    audio = tracks(result, "audio")
    if (len(audio) != track_number + 1 or language(audio[-1]) not in FRENCH
            or not any(language(track) in ENGLISH for track in audio[:-1])
            or len(tracks(result, "video")) != len(tracks(source_info, "video"))
            or tracks(result, "video")[0]["codec_name"] != tracks(source_info, "video")[0]["codec_name"]
            or abs(float(result["format"]["duration"]) - duration) > 1
            or output.stat().st_size > source.stat().st_size + 700_000_000
            or not interleaved(output, result)):
        raise RuntimeError("The merged file did not pass media verification")


def get_donor(radarr, sab, movie_id, title, indexer, name, max_donor_bytes):
    def matching_jobs():
        queued = sab("queue", cat="audio", search=name)["queue"]["slots"]
        history = sab("history", cat="audio", search=name)["history"]["slots"]
        return [job for job in queued if job["filename"] == name], [job for job in history if job["name"] == name]

    queued, completed = matching_jobs()
    if not queued and not completed:
        candidates = [release for release in radarr(f"/release?movieId={movie_id}")
                      if release["title"] == title and release["indexer"] == indexer
                      and release["protocol"] == "usenet" and 0 < release["size"] <= max_donor_bytes]
        if len(candidates) != 1:
            raise RuntimeError("The designated French source is missing or ambiguous")
        url = candidates[0]["downloadUrl"]
        parts = urllib.parse.urlsplit(url)
        if parts.scheme != "http" or parts.netloc != "prowlarr.prowlarr.svc.cluster.local:9696":
            raise RuntimeError("Unexpected source URL for SABnzbd")
        result = sab("addurl", name=url, nzbname=name, cat="audio", script="None", pp=3, priority=0)
        if not result.get("status") or len(result.get("nzo_ids", [])) != 1:
            raise RuntimeError("SABnzbd did not accept the source")

    deadline = time.monotonic() + 10800
    while time.monotonic() < deadline:
        queued, completed = matching_jobs()
        if len(queued) + len(completed) > 1:
            raise RuntimeError("Multiple SABnzbd jobs have the same source identifier")
        if completed:
            job = completed[0]
            if job["status"] == "Failed":
                raise RuntimeError("SABnzbd could not complete the French source")
            if job["status"] == "Completed":
                storage = checked_path(job["storage"], Path("/downloads/complete"))
                if storage.is_file() and storage.suffix.lower() in {".mkv", ".mp4"}:
                    return storage
                files = [file for file in storage.rglob("*") if file.suffix.lower() in {".mkv", ".mp4"} and file.is_file()]
                if len(files) != 1:
                    raise RuntimeError("The completed source has no unique video file")
                return checked_path(files[0], storage)
        time.sleep(20)
    raise RuntimeError("Timed out waiting for SABnzbd")


def sync_catalogues(radarr, jellyfin, source, file_id, tmdb, published=False):
    file = radarr(f"/moviefile/{file_id}")
    if not any(entry["id"] == 2 for entry in file["languages"]):
        file["languages"].append({"id": 2, "name": "French"})
        radarr(f"/moviefile/{file_id}", "PUT", file)
    if not {1, 2}.issubset(entry["id"] for entry in radarr(f"/moviefile/{file_id}")["languages"]):
        raise RuntimeError("Radarr has not recorded both languages")

    lookup = "/Items?Recursive=true&IncludeItemTypes=Movie&Fields=Path,MediaStreams,ProviderIds&AnyProviderIdEquals=Tmdb." + str(tmdb)
    refreshed = None
    for _ in range(30):
        items = [item for item in jellyfin(lookup)["Items"] if item.get("Path") == str(source)]
        if len(items) == 1:
            item = items[0]
            langs = {stream.get("Language", "").lower() for stream in item.get("MediaStreams", []) if stream["Type"] == "Audio"}
            if langs & FRENCH and langs & ENGLISH and (not published or refreshed):
                print(f"Jellyfin lists French and English on item {item['Id']}", flush=True)
                return
            if refreshed != item["Id"]:
                refresh = ("Recursive=false&MetadataRefreshMode=FullRefresh&ImageRefreshMode=None"
                           "&ReplaceAllMetadata=false&ReplaceAllImages=false")
                jellyfin(f"/Items/{item['Id']}/Refresh?{refresh}", "POST")
                refreshed = item["Id"]
        time.sleep(10)
    raise RuntimeError("Jellyfin has not indexed both tracks; the source backup is retained")


def clean_staging(sab, donors):
    completed = Path("/downloads/complete")
    for _, _, name in donors:
        jobs = sab("history", cat="audio", search=name)["history"]["slots"]
        for job in jobs:
            if job["name"] != name or job["status"] != "Completed":
                continue
            storage = Path(job["storage"]).resolve()
            if not storage.is_relative_to(completed) or storage == completed:
                raise RuntimeError("Refusing to clean a download outside the staging directory")
            folder = storage.relative_to(completed).parts[0]
            if folder != name:
                raise RuntimeError("Refusing to clean a download outside its dedicated folder")
            if not sab("history", name="delete", value=job["nzo_id"], del_files=1).get("status"):
                raise RuntimeError(f"SABnzbd could not clean {name}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--movie", type=int, required=True)
    parser.add_argument("--tmdb", type=int, required=True)
    parser.add_argument("--donor", action="append", nargs=3, metavar=("TITLE", "INDEXER", "JOB"), required=True)
    parser.add_argument("--max-donor-bytes", type=int, required=True)
    parser.add_argument("--repair-interleave", action="store_true")
    args = parser.parse_args()
    api_key = ET.parse("/radarr-config/config.xml").findtext("ApiKey")
    if not api_key:
        raise RuntimeError("Radarr API key is missing")
    auth = 'MediaBrowser Client="HollyFilms", Device="Kubernetes", DeviceId="hollyfilms-movie-audio", Version="1", Token="' + os.environ["JELLYFIN_API_KEY"] + '"'

    def radarr(path, method="GET", payload=None):
        return api("Radarr", RADARR + path, {"X-Api-Key": api_key}, method, payload)

    def sab(mode, **params):
        query = urllib.parse.urlencode({"mode": mode, "output": "json", "apikey": os.environ["SAB_API_KEY"], **params})
        return api("SABnzbd", SAB + "?" + query)

    def jellyfin(path, method="GET"):
        return api("Jellyfin", JELLYFIN + path, {"Authorization": auth}, method)

    movie = radarr(f"/movie/{args.movie}")
    if movie["tmdbId"] != args.tmdb or movie["originalLanguage"]["name"] != "English" or not movie["hasFile"]:
        raise RuntimeError("The movie does not match the expected English-language library entry")
    file_id = movie["movieFileId"]
    source = checked_path(Path(movie["path"]) / movie["movieFile"]["relativePath"], Path("/media/movies"))
    if source.suffix.lower() != ".mkv":
        raise RuntimeError("The source must be a Matroska file")
    work = Path(f"/media/.hollyfilms-audio/{args.tmdb}")
    work.mkdir(parents=True, exist_ok=True)
    with (work / "lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        original = source.stat()
        info = probe(source)
        audio = tracks(info, "audio")
        if not any(language(stream) in ENGLISH for stream in audio):
            raise RuntimeError("The installed file has no verified English track")
        french_tracks = [stream for stream in audio if language(stream) in FRENCH]
        repair = bool(args.repair_interleave and french_tracks and not interleaved(source, info))
        published = False
        if repair or not french_tracks:
            if shutil.disk_usage(work).free < original.st_size + args.max_donor_bytes + 2_000_000_000:
                raise RuntimeError("Insufficient staging space on the media disk")
            duration = float(info["format"]["duration"])
            french_audio = work / "french.mka"
            backup = work / f"original-{file_id}.mkv"
            if repair:
                if not backup.is_file() or len(french_tracks) != 1:
                    raise RuntimeError("Cannot identify the original source and French track for repair")
                print("Rebuilding the Matroska layout using the existing French track", flush=True)
                command([
                    "ffmpeg", "-nostdin", "-v", "error", "-y", "-i", str(source), "-map", f"0:{french_tracks[0]['index']}",
                    "-c", "copy", "-avoid_negative_ts", "make_zero", str(french_audio),
                ], timeout=5400)
                base, base_info = backup, probe(backup)
            else:
                for title, indexer, name in args.donor:
                    print(f"Checking French source {title} from {indexer}", flush=True)
                    try:
                        donor = get_donor(radarr, sab, args.movie, title, indexer, name, args.max_donor_bytes)
                        donor_info = probe(donor)
                        french = [stream for stream in tracks(donor_info, "audio")
                                  if language(stream) in FRENCH and not stream.get("disposition", {}).get("comment")]
                        if not french:
                            raise RuntimeError("The source file does not contain a verified French track")
                        offset = align(source, donor, duration, float(donor_info["format"]["duration"]))
                        break
                    except RuntimeError as error:
                        print(f"Skipping source: {error}", flush=True)
                else:
                    raise RuntimeError("No French source passed verification")
                write_french_audio(donor, french_audio, duration, french[0], offset)
                base, base_info = source, info
            output = work / "merged.mkv"
            merge(base, french_audio, output, base_info)
            current = source.stat()
            current_movie = radarr(f"/movie/{args.movie}")
            if ((current.st_ino, current.st_size, current.st_mtime_ns) != (original.st_ino, original.st_size, original.st_mtime_ns)
                    or current_movie["movieFileId"] != file_id
                    or radarr(f"/queue/details?movieId={args.movie}")):
                raise RuntimeError("Radarr changed or is replacing this movie during preparation")
            if not backup.exists():
                os.link(source, backup)
            elif not repair and backup.stat().st_ino != original.st_ino:
                raise RuntimeError("Existing source backup belongs to another file")
            output.chmod(original.st_mode & 0o777)
            with output.open("rb") as handle:
                os.fsync(handle.fileno())
            os.replace(output, source)
            french_audio.unlink()
            published = True
            print(f"Published verified file atomically ({source.stat().st_size} bytes)", flush=True)
        sync_catalogues(radarr, jellyfin, source, file_id, args.tmdb, published)
        clean_staging(sab, args.donor)


if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, OSError, subprocess.TimeoutExpired, ValueError) as error:
        raise SystemExit(str(error)) from None
