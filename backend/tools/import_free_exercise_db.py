"""Convert free-exercise-db (public domain, https://github.com/yuhonas/free-exercise-db)
into the app's library files: cavvie/data/exercises.json and cavvie/data/stretches.json.

Usage (from backend/):
    curl -fsSL -o exercises.json https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json
    python tools/import_free_exercise_db.py exercises.json

The hand-written entries in cavvie/library_seed.py stay first in every list ("common").
Dataset entries that duplicate one of them are merged into it (the dataset's
instructions fill in) instead of being added twice. `flask seed-library` loads the
result; re-running both is safe.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "cavvie" / "data"

# Dataset muscle names -> the app's muscle groups (frontend/src/data/types.ts Muscle).
MUSCLE = {
    "abdominals": "core",
    "quadriceps": "quads",
    "lower back": "back",
    "middle back": "back",
    "lats": "back",
    "traps": "back",
    "adductors": "hips",
    "abductors": "hips",
}
EQUIPMENT = {
    "body only": "bodyweight",
    "kettlebells": "kettlebell",
    "bands": "band",
    "medicine ball": "medicine-ball",
    "exercise ball": "stability-ball",
    "foam roll": "foam-roller",
    "e-z curl bar": "ez-bar",
    None: "none",
}
CATEGORY = {
    "strength": "strength",
    "powerlifting": "strength",
    "strongman": "strength",
    "olympic weightlifting": "olympic",
    "plyometrics": "plyometrics",
    "cardio": "cardio",
}

# Hand-written key -> the dataset entry it duplicates.
EXERCISE_TWINS = {
    "bench": "Barbell_Bench_Press_-_Medium_Grip",
    "incline-db": "Incline_Dumbbell_Press",
    "pushup": "Pushups",
    "ohp": "Standing_Military_Press",
    "lat-raise": "Side_Lateral_Raise",
    "squat": "Barbell_Squat",
    "goblet": "Goblet_Squat",
    "leg-press": "Leg_Press",
    "rdl": "Romanian_Deadlift",
    "deadlift": "Barbell_Deadlift",
    "leg-curl": "Lying_Leg_Curls",
    "calf-raise": "Standing_Calf_Raises",
    "row": "Bent_Over_Barbell_Row",
    "lat-pull": "Wide-Grip_Lat_Pulldown",
    "pullup": "Pullups",
    "curl": "Dumbbell_Bicep_Curl",
    "hammer": "Hammer_Curls",
    "pushdown": "Triceps_Pushdown",
    "plank": "Plank",
    "crunch": "Cable_Crunch",
    "bike": "Bicycling_Stationary",
    "rower": "Rowing_Stationary",
    "db-bench": "Dumbbell_Bench_Press",
    "chest-fly": "Cable_Crossover",
    "dip": "Dips_-_Triceps_Version",
    "face-pull": "Face_Pull",
    "cable-row": "Seated_Cable_Rows",
    "db-row": "One-Arm_Dumbbell_Row",
    "hip-thrust": "Barbell_Hip_Thrust",
    "leg-ext": "Leg_Extensions",
    "skull": "EZ-Bar_Skullcrusher",
    "situp": "Sit-Up",
    "band-pull": "Band_Pull_Apart",
    "elliptical": "Elliptical_Trainer",
    "stairs": "Stairmaster",
    "jump-rope": "Rope_Jumping",
    "lunge": "Bodyweight_Walking_Lunge",
}
STRETCH_TWINS = {
    "neck-tilt": "Side_Neck_Stretch",
    "child-pose": "Childs_Pose",
    "cat-cow": "Cat_Stretch",
    "hip-flexor": "Kneeling_Hip_Flexor",
    "hamstring-fold": "Standing_Toe_Touches",
    "seated-ham": "Seated_Hamstring",
    "quad-pull": "Quad_Stretch",
    "calf-wall": "Calf_Stretch_Hands_Against_Wall",
    "tricep-overhead": "Overhead_Triceps",
    "wrist-flexor": "Kneeling_Forearm_Stretch",
    "lat-wall": "One_Arm_Against_Wall",
}

# Words that keep their capital when names go to sentence case.
KEEP_CASE = {
    "Arnold", "Bosu", "Bradford", "Conan's", "Cuban", "EZ", "EZ-Bar", "Frankenstein", "Gironda", "IT",
    "JM", "Janda", "Jefferson", "London", "Otis-Up", "Pallof", "Rocky", "Romanian", "Russian", "Smith",
    "Svend", "Tate", "T-Bar", "Turkish", "V-Bar", "Zercher", "Zottman", "SMR", "DB", "Achilles", "Bulgarian",
}
DISTANCE_WORDS = re.compile(r"\b(run|running|jog|jogging|walk|walking|bicycling|cycling|rowing|swim|swimming|hiking|skating|sprint|sprints)\b", re.I)
HOLD_WORDS = re.compile(r"\b(plank|hold|hang|wall sit|isometric|iso|vacuum|bridge hold|static)\b", re.I)
MOVING_WORDS = re.compile(r"\b(push|up to|jack|jacks|walk|row|rows|raise|raises|crunch|clean|snatch|swing|pull|pulls)\b", re.I)
PER_SIDE = re.compile(r"\b(other side|each side|switch sides|opposite side|other leg|other arm|each leg|each arm|repeat (with|on) the other|alternate sides|per side)\b", re.I)


def sentence_case(name: str) -> str:
    name = name.replace(" - ", ", ").replace("Pushups", "Push-ups").replace("Pullups", "Pull-ups").strip()
    out = []
    for i, word in enumerate(name.split(" ")):
        bare = word.strip("(),/")
        if bare in KEEP_CASE or (bare.isupper() and len(bare) > 1):
            out.append(word)
            continue
        parts = [p if p.strip("(),/") in KEEP_CASE else p.lower() for p in word.split("-")]
        if i == 0:
            parts[0] = parts[0][:1].upper() + parts[0][1:]
        out.append("-".join(parts))
    text = " ".join(out)
    text = text.replace("EZ-Bar", "EZ-bar").replace("V-Bar", "V-bar").replace("T-Bar", "T-bar")
    return re.sub(r"-smr\b", " (foam roller)", text, flags=re.I).replace("  ", " ")


def slug(raw: str) -> str:
    return re.sub(r"-+", "-", re.sub(r"[^a-z0-9]+", "-", raw.lower())).strip("-")[:80]


def muscles(names: list[str]) -> list[str]:
    seen: list[str] = []
    for n in names:
        m = MUSCLE.get(n, n)
        if m not in seen:
            seen.append(m)
    return seen


def clean_steps(steps: list[str]) -> list[str]:
    return [re.sub(r"\s+", " ", s).strip() for s in steps if s and s.strip()][:12]


def convert_exercise(x: dict) -> dict:
    category = CATEGORY[x["category"]]
    equipment = EQUIPMENT.get(x["equipment"], x["equipment"])
    primary, secondary = muscles(x["primaryMuscles"]), muscles(x["secondaryMuscles"])
    if category == "cardio":
        secondary = [m for m in primary + secondary if m != "cardio"]
        primary = ["cardio"]
        if equipment == "machine":
            equipment = "cardio-machine"
        metric = "distance-duration" if DISTANCE_WORDS.search(x["name"]) else "duration"
    elif HOLD_WORDS.search(x["name"]) and not MOVING_WORDS.search(x["name"]) and equipment in ("bodyweight", "other", "stability-ball"):
        metric = "duration"
    elif equipment in ("bodyweight", "band", "stability-ball", "foam-roller") or (category == "plyometrics" and equipment in ("other", "none")):
        metric = "reps"
    else:
        metric = "weight-reps"
    if category == "strength" and equipment == "bodyweight":
        category = "bodyweight"
    return {
        "key": slug(x["id"]),
        "name": sentence_case(x["name"]),
        "primary": primary,
        "secondary": [m for m in secondary if m not in primary],
        "equipment": equipment,
        "category": category,
        "metric": metric,
        "level": x.get("level"),
        "mechanic": x.get("mechanic"),
        "instructions": clean_steps(x.get("instructions") or []),
    }


def convert_stretch(x: dict) -> dict:
    steps = clean_steps(x.get("instructions") or [])
    foam = x["equipment"] == "foam roll" or x["name"].endswith("-SMR")
    text = " ".join(steps)
    name = sentence_case(x["name"])
    if foam and "foam roller" not in name:
        name += " (foam roller)"
    return {
        "key": slug(x["id"]),
        "name": name,
        "area": muscles(x["primaryMuscles"])[0],
        "hold_sec": 60 if foam else 30,
        "per_side": bool(PER_SIDE.search(text)),
        "instructions": steps,
    }


def main(path: str) -> None:
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    by_id = {x["id"]: x for x in data}
    twins_ex = {v: k for k, v in EXERCISE_TWINS.items()}
    twins_st = {v: k for k, v in STRETCH_TWINS.items()}
    for wanted in [*twins_ex, *twins_st]:
        if wanted not in by_id:
            raise SystemExit(f"Dataset has no entry {wanted!r}; update the twin maps.")

    exercises, stretches = [], []
    for x in sorted(data, key=lambda e: e["name"].lower()):
        if x["category"] == "stretching":
            if x["id"] not in twins_st:
                stretches.append(convert_stretch(x))
        elif x["id"] not in twins_ex:
            exercises.append(convert_exercise(x))

    extra = {
        "exercises": {k: {"instructions": clean_steps(by_id[v]["instructions"]), "level": by_id[v]["level"], "mechanic": by_id[v]["mechanic"]} for k, v in EXERCISE_TWINS.items()},
        "stretches": {k: {"instructions": clean_steps(by_id[v]["instructions"])} for k, v in STRETCH_TWINS.items()},
    }
    for name, rows in (("exercises", exercises), ("stretches", stretches)):
        keys = [r["key"] for r in rows]
        if len(keys) != len(set(keys)):
            raise SystemExit(f"Duplicate keys in {name}")
    OUT.mkdir(parents=True, exist_ok=True)
    note = "Generated by tools/import_free_exercise_db.py from free-exercise-db (public domain). Do not edit by hand."
    for name, rows in (("exercises", exercises), ("stretches", stretches)):
        (OUT / f"{name}.json").write_text(json.dumps({"_note": note, "items": rows, "twins": extra[name]}, ensure_ascii=False, indent=0) + "\n", encoding="utf-8", newline="\n")
    print(f"Wrote {len(exercises)} exercises and {len(stretches)} stretches (+{len(EXERCISE_TWINS)} / +{len(STRETCH_TWINS)} merged into the hand-written ones).")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    main(sys.argv[1])
