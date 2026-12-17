"""Speaks section 4 of the demo script with Kokoro, one sentence per file, with word timings.

    <kokoro venv>/python demo/narrate.py

The words come from the demo script and nowhere else. That script is not part of this repository, so this
file shows how the voice was made but does not run from a fresh copy. Output goes to demo/out/record/voice/.
"""

import json
import re
from pathlib import Path

import numpy as np
import soundfile as sf
from kokoro import KPipeline

REPO = Path(__file__).resolve().parent.parent
SCRIPT = REPO / "docs" / "demo" / "2026-12-16-demo-script.md"
OUT = REPO / "demo" / "out" / "record" / "voice"
RATE = 24000
VOICE = "af_heart"

# How a word is said, where the spelling would mislead the engine. Captions keep the spelling.
SAID = [("OnTime", "On Time"), ("naira", "[naira](/nˈIɹə/)")]


def lines():
    text = SCRIPT.read_text(encoding="utf-8")
    section = text.split("## 4 — Narration script", 1)[1].split("## 5 — ", 1)[0]
    return re.findall(r"^\*\*(S\d+)\*\* — (.+)$", section, flags=re.M)


def speak(pipeline, sentence):
    said = sentence
    for spelling, sound in SAID:
        said = said.replace(spelling, sound)
    audio, words, phonemes, offset = [], [], [], 0.0
    for result in pipeline(said, voice=VOICE, speed=1.0, split_pattern=None):
        chunk = result.audio.numpy()
        for token in result.tokens:
            if token.start_ts is not None and token.end_ts is not None:
                words.append({"text": token.text, "start": offset + token.start_ts, "end": offset + token.end_ts})
        phonemes.append(result.phonemes)
        audio.append(chunk)
        offset += len(chunk) / RATE
    audio = np.concatenate(audio)
    # Cut the silence at both ends, and move the word times with it.
    loud = np.flatnonzero(np.abs(audio) > 0.004)
    first = max(loud[0] - int(0.03 * RATE), 0)
    last = min(loud[-1] + int(0.12 * RATE), len(audio))
    audio = audio[first:last]
    lead = first / RATE
    for word in words:
        word["start"] = round(max(word["start"] - lead, 0.0), 3)
        word["end"] = round(min(word["end"] - lead, len(audio) / RATE), 3)
    return audio, words, " ".join(phonemes)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    pipeline = KPipeline(lang_code="a", repo_id="hexgrad/Kokoro-82M")
    scenes = {}
    for scene, text in lines():
        sentences = re.split(r"(?<=[.?!])\s+", text.strip())
        scenes[scene] = []
        for number, sentence in enumerate(sentences, start=1):
            audio, words, phonemes = speak(pipeline, sentence)
            name = f"{scene}-{number}.wav"
            sf.write(OUT / name, audio, RATE)
            scenes[scene].append(
                {"text": sentence, "file": name, "seconds": round(len(audio) / RATE, 3), "words": words, "phonemes": phonemes}
            )
            print(f"{name:10} {len(audio) / RATE:5.2f}s  {sentence}")
    (OUT / "voice.json").write_text(json.dumps(scenes, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
