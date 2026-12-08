"""cards/ 아래 모든 카드의 머리말을 읽어 index.csv를 다시 만든다."""
import os, re, csv, glob
BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
rows = []
for p in sorted(glob.glob(os.path.join(BASE, "cards", "*", "*.md"))):
    t = open(p, encoding="utf-8").read()
    m = re.match(r"---\n(.*?)\n---", t, re.S)
    if not m: continue
    d = dict(l.split(": ", 1) for l in m.group(1).splitlines() if ": " in l)
    rows.append([d.get("id", ""), d.get("종류", ""), d.get("근거종류", ""), d.get("제목", ""), d.get("링크", ""),
                 d.get("신뢰도", ""), d.get("원문확인", ""), d.get("변수", "").strip("[]"), os.path.relpath(p, BASE)])
with open(os.path.join(BASE, "index.csv"), "w", newline="", encoding="utf-8-sig") as f:
    w = csv.writer(f); w.writerow(["id", "종류", "근거종류", "제목", "링크", "신뢰도", "원문확인", "변수", "파일"]); w.writerows(rows)
from collections import Counter
print("카드", len(rows), "| 종류", dict(Counter(r[1] for r in rows)), "| 원문확인", dict(Counter(r[6] for r in rows)), "| 신뢰도", dict(Counter(r[5] for r in rows)))
