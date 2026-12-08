#!/usr/bin/env python3
"""research/drills.md 의 드릴 표를 앱이 읽는 파일(app/drill_data.json)로 옮긴다.

    python3 tools/export_drills.py

- 원본은 drills.md 하나다. 앱 쪽 파일은 직접 고치지 말고 이 도구를 다시 돌린다.
- "판정" 칸에 "틀림"이라고 적힌 줄은 앱에 넣지 않는다.
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "drills.md"
OUT = ROOT.parent / "app" / "drill_data.json"

STROKES = {"자유형": "free", "배영": "back", "평영": "breast", "접영": "fly"}
FOCUS = {"자세": "body", "호흡": "breath", "발차기": "kick", "팔": "arms", "박자": "timing"}


def main():
    drills, stroke, seen = [], "", set()
    for line in SRC.read_text(encoding="utf-8").splitlines():
        m = re.match(r"^## (\S+)\s*$", line)
        if m:
            stroke = STROKES.get(m.group(1), "")
            continue
        if not stroke or not re.match(r"^\| [a-z]{2}-[a-z0-9]+ ", line):
            continue
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) != 9:
            raise SystemExit(f"칸 수가 다릅니다: {line[:50]}")
        key, focus, en, ko, unit, how, gear, src, verdict = cells
        if len(key) > 16 or key in seen or focus not in FOCUS or unit not in ("m", "회"):
            raise SystemExit(f"키·갈래·단위를 확인하세요: {line[:50]}")
        seen.add(key)
        if "틀림" in verdict:
            continue
        drills.append({"key": key, "stroke": stroke, "focus": FOCUS[focus], "en": en, "ko": ko,
                       "unit": "count" if unit == "회" else "m", "how": how, "gear": gear,
                       "src": src.split(), "judged": bool(verdict)})
    OUT.write_text(json.dumps(drills, ensure_ascii=False, indent=1), encoding="utf-8")
    by = {}
    for d in drills:
        by[d["stroke"]] = by.get(d["stroke"], 0) + 1
    print(f"{len(drills)}개를 {OUT.relative_to(ROOT.parent)} 에 썼습니다. {by}. 사용자 판정 끝난 것 {sum(d['judged'] for d in drills)}")


if __name__ == "__main__":
    main()
