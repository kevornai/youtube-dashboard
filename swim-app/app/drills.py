"""드릴 목록. 루틴을 짤 때도, 훈련 중에 다른 드릴로 바꿀 때도, 따로 한 수영을 적을 때도 여기서 고른다.

- 드릴: app/drill_data.json (원본은 research/drills.md, `python3 research/tools/export_drills.py` 로 다시 만든다)
- 기본 영법: 아래 BASICS (자유형·배영처럼 설명이 필요 없는 것)
영어 이름은 출처에 적힌 그대로다. 화면에는 한국어 이름과 영어 이름을 함께 보여 준다.
"""
import json
from pathlib import Path

# (저장용 이름, (한국어, 영어)) — 화면에 보이는 순서
STROKES = [
    ("swim", ("기본 영법", "Strokes")),
    ("free", ("자유형 드릴", "Freestyle drills")),
    ("back", ("배영 드릴", "Backstroke drills")),
    ("breast", ("평영 드릴", "Breaststroke drills")),
    ("fly", ("접영 드릴", "Butterfly drills")),
]
STROKE_NAMES = dict(STROKES)
FOCUS_NAMES = {"body": ("자세", "Body position"), "breath": ("호흡", "Breathing"), "kick": ("발차기", "Kick"),
               "arms": ("팔", "Pull"), "timing": ("박자", "Timing"), "": ("", "")}

BASICS = [
    ("free", "자유형", "Freestyle"), ("back", "배영", "Backstroke"), ("breast", "평영", "Breaststroke"),
    ("fly", "접영", "Butterfly"), ("im", "개인혼영", "Individual medley"), ("choice", "편한 영법", "Any stroke"),
    ("kickboard", "킥판 발차기", "Kick with a board"), ("pull", "풀부이 끼고 팔만", "Pull with a buoy"),
    ("walk", "물속 걷기", "Water walking"),
]


def _load():
    items = [{"key": k, "stroke": "swim", "focus": "", "ko": ko, "en": en, "unit": "m", "how": "", "gear": "",
              "src": [], "judged": True} for k, ko, en in BASICS]
    path = Path(__file__).with_name("drill_data.json")
    if path.exists():
        items += json.loads(path.read_text(encoding="utf-8"))
    return items


ALL = _load()
BY_KEY = {d["key"]: d for d in ALL}
KEYS = set(BY_KEY)


def get(key):
    return BY_KEY.get(key)


def name(key, lang="ko"):
    d = BY_KEY.get(key)
    return d["en" if lang == "en" else "ko"] if d else key


def unit_label(key, lang="ko"):
    counted = (BY_KEY.get(key) or {}).get("unit") == "count"
    if lang == "en":
        return "times" if counted else "m"
    return "회" if counted else "m"


def grouped(lang="ko"):
    """영법별로 묶은 목록: [(영법, 영법 이름, [드릴, …]), …]"""
    i = 1 if lang == "en" else 0
    out = []
    for stroke, names in STROKES:
        rows = [dict(d, focus_name=FOCUS_NAMES[d["focus"]][i]) for d in ALL if d["stroke"] == stroke]
        if rows:
            out.append((stroke, names[i], rows))
    return out
