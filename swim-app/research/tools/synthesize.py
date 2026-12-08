"""카드를 주제별로 모아 synthesis/ 아래 근거 표를 다시 만든다(자동 생성. 손으로 고치지 않는다).
해석과 결론은 여기에 넣지 않는다. 그건 분석 단계에서 synthesis/00_현황.md와 algorithm/spec.md에 쓴다."""
import os, re, glob
BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOPICS = [("01_횟수_시간_거리", ["빈도", "시간", "거리"]), ("02_휴식", ["휴식"]), ("03_늘리는_속도", ["증가율"]),
          ("04_강도_자기보고", ["강도", "자기보고"]), ("05_안전_어깨", ["안전", "어깨"]),
          ("06_배우기_호흡_물공포", ["학습", "호흡", "물공포"]), ("07_꾸준히_하기", ["지속"]), ("08_연습_순서", ["연습순서"])]
cards = []
for p in sorted(glob.glob(os.path.join(BASE, "cards", "*", "*.md"))):
    t = open(p, encoding="utf-8").read()
    m = re.match(r"---\n(.*?)\n---\n(.*)", t, re.S)
    if not m: continue
    d = dict(l.split(": ", 1) for l in m.group(1).splitlines() if ": " in l)
    body = m.group(2)
    sec = re.search(r"## (?:주장과 수치|주장[^\n]*)\n+(.*?)(?=\n## |\Z)", body, re.S)
    claim = re.sub(r"\s+", " ", sec.group(1)).strip() if sec else ""
    d["claim"] = claim[:230] + ("…" if len(claim) > 230 else "")
    d["vars"] = [v.strip() for v in d.get("변수", "").strip("[]").split(",") if v.strip()]
    d["path"] = os.path.relpath(p, os.path.join(BASE, "synthesis"))
    cards.append(d)
rank = {"상": 0, "중": 1, "하": 2, "미정": 3}
for name, vs in TOPICS:
    rows = [c for c in cards if set(vs) & set(c["vars"])]
    rows.sort(key=lambda c: (rank.get(c.get("신뢰도", "미정"), 3), c.get("id", "")))
    cnt = {k: sum(1 for c in rows if c.get("신뢰도") == k) for k in rank}
    read = {k: sum(1 for c in rows if c.get("원문확인") == k) for k in ("전문", "초록만", "웹페이지", "아니오")}
    out = [f"# {name.replace('_', ' ')} (근거 표, 자동 생성)", "",
           f"카드 {len(rows)}장 · 신뢰도 상 {cnt['상']} / 중 {cnt['중']} / 하 {cnt['하']} / 미정 {cnt['미정']} · 읽은 정도 전문 {read['전문']} / 초록만 {read['초록만']} / 웹페이지 {read['웹페이지']} / 안 읽음 {read['아니오']}", "",
           "신뢰도 순으로 나열했다. 초록만 읽은 카드와 안 읽은 카드의 숫자는 본문 확인 전에는 후보일 뿐이다.", "",
           "| 카드 | 신뢰도 | 읽은 정도 | 대상 | 알아낸 것 |", "|---|---|---|---|---|"]
    for c in rows:
        who = c.get("대상", "")[:70].replace("|", "/")
        out.append(f"| [{c.get('id')}]({c['path']}) | {c.get('신뢰도', '')} | {c.get('원문확인', '')} | {who} | {c['claim'].replace('|', '/')} |")
    open(os.path.join(BASE, "synthesis", name + ".md"), "w", encoding="utf-8").write("\n".join(out) + "\n")
    print(f"{name:14s} 카드 {len(rows):3d} | 상 {cnt['상']:2d} 중 {cnt['중']:3d} 하 {cnt['하']:3d} 미정 {cnt['미정']:2d} | 전문 {read['전문']:2d} 초록만 {read['초록만']:3d}")
