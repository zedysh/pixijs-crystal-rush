#!/usr/bin/env python3
"""Build the audio sprite: every sampled sound in one MP3 plus a JSON map of offsets.
One request and one decode instead of a dozen. Source: Kenney "Casino Audio" (CC0).

    python3 scripts/build-audio-sprite.py /path/to/kenney_casino-audio/Audio
"""
import json, subprocess, sys, tempfile, os

SRC = sys.argv[1]
OUT = os.path.join(os.path.dirname(__file__), "..", "src", "assets", "audio")
CUES = [  # name in the game, file in the pack
    ("chip1", "chip-lay-1"), ("chip2", "chip-lay-2"), ("chip3", "chip-lay-3"),
    ("stack1", "chips-stack-1"), ("stack2", "chips-stack-3"), ("stack3", "chips-stack-5"),
    ("collide1", "chips-collide-1"), ("collide2", "chips-collide-3"),
    ("handle1", "chips-handle-3"), ("handle2", "chips-handle-4"), ("sweep", "chips-handle-5"),
]
GAP = 0.08  # silence between cues so a neighbour never bleeds in
RATE = 44100

def duration(path):
    out = subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path])
    return float(out)

inputs, filters, sprite, t = [], [], {}, 0.0
for i, (name, file) in enumerate(CUES):
    path = os.path.join(SRC, file + ".ogg")
    d = duration(path)
    inputs += ["-i", path]
    # mono, common rate, short fades against clicks, then padded with the gap
    filters.append(f"[{i}:a]aformat=sample_rates={RATE}:channel_layouts=mono,afade=t=in:d=0.003,afade=t=out:st={max(0, d - 0.02):.3f}:d=0.02,apad=pad_dur={GAP}[a{i}]")
    sprite[name] = [round(t, 4), round(d, 4)]
    t += d + GAP
graph = ";".join(filters) + ";" + "".join(f"[a{i}]" for i in range(len(CUES))) + f"concat=n={len(CUES)}:v=0:a=1,loudnorm=I=-18:TP=-2[out]"
os.makedirs(OUT, exist_ok=True)
subprocess.check_call(["ffmpeg", "-y", "-v", "error", *inputs, "-filter_complex", graph, "-map", "[out]",
                       "-ar", str(RATE), "-ac", "1", "-c:a", "libmp3lame", "-b:a", "96k", os.path.join(OUT, "sfx.mp3")])
json.dump(sprite, open(os.path.join(OUT, "sfx.json"), "w"), indent=1)
print("sprite", round(t, 2), "s,", os.path.getsize(os.path.join(OUT, "sfx.mp3")), "bytes,", len(sprite), "cues")
