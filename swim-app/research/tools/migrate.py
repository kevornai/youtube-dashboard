"""한 번만 쓰는 옮기기 도구: 기존 장부 2개와 첨부 문서의 논문 표를 근거 카드로 바꾼다.
사용: python3 tools/migrate.py <첨부 문서 경로>
이미 있는 카드는 덮어쓰지 않는다."""
import re, sys, os
BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def cells(line):
    return [c.strip() for c in line.strip().strip("|").split("|")]

def link_of(src):
    m = re.search(r"https?://[^\s)]+", src)
    if m: return m.group(0).rstrip(".,")
    m = re.search(r"doi:\s*(10\.[^\s)]+)", src)
    return "https://doi.org/" + m.group(1).rstrip(".,") if m else ""

def read_state(src):
    tail = src[-80:]
    if "전문 읽음" in src: return "전문"
    if "초록만" in src: return "초록만"
    if "웹페이지 읽음" in src: return "웹페이지"
    return "아니오"

def grade(text):
    t = text.strip()
    if t.startswith("높음"): return "상"
    if t.startswith("중간"): return "중"
    if t.startswith("낮음"): return "하"
    return "미정"

def write(path, text):
    if os.path.exists(path): return False
    open(path, "w", encoding="utf-8").write(text); return True

def fm(d):
    out = ["---"]
    for k, v in d.items():
        if isinstance(v, list): v = "[" + ", ".join(v) + "]"
        out.append(f"{k}: {v}")
    return "\n".join(out) + "\n---\n"

made = {"papers": 0, "attached": 0, "coaching": 0}
problems = []

# 1) 논문 장부
VARS = [("질문 1", ["거리", "시간", "빈도"]), ("질문 2", ["휴식"]), ("질문 3", ["증가율"]),
        ("### 어깨", ["안전", "어깨"]), ("### 준비운동", ["안전"]), ("질문 6", ["강도", "자기보고"])]
cur = []
for line in open(os.path.join(BASE, "evidence-papers.md"), encoding="utf-8"):
    if line.startswith("#"):
        for key, v in VARS:
            if key in line: cur = v
        continue
    if not line.startswith("| P-"): continue
    c = cells(line)
    if len(c) != 7: problems.append(("papers", c[0], len(c))); continue
    old, found, who, kind, trust, fit, src = c
    n = int(old.split("-")[1]); cid = f"P-{n:04d}"
    q = re.search(r'"([^"]{8,})"', src)
    title = q.group(1) if q else src.split(". http")[0][:90]
    body = fm({"id": cid, "종류": "논문" if "의견" not in kind and "지침" not in kind else ("지침" if "지침" in kind else "코칭자료"),
               "근거종류": kind, "제목": title, "출처": src, "링크": link_of(src), "대상": who,
               "신뢰도": grade(trust), "원문확인": read_state(src), "변수": cur, "옛번호": f"{old} (evidence-papers.md)"})
    body += f"\n## 주장과 수치\n\n{found}\n\n## 한계\n\n- 믿을 만한 정도: {trust}\n- 우리 대상에 맞는 정도: {fit}\n"
    made["papers"] += write(os.path.join(BASE, "cards/papers", cid + ".md"), body)

# 2) 첨부 문서의 논문 표
if len(sys.argv) > 1:
    SECT = {"1.": ["빈도", "시간", "강도"], "2.": ["빈도", "시간"], "3.": ["증가율", "강도"],
            "4.": ["안전", "어깨"], "5.": ["학습"], "6.": ["지속"]}
    n = 100; cur = []; head = []; on = False
    for line in open(sys.argv[1], encoding="utf-8"):
        if line.startswith("## "): on = line.startswith("## 논문 조사")
        if not on: continue
        if line.startswith("### "):
            for k, v in SECT.items():
                if line[4:].startswith(k): cur = v
            head = []; continue
        if not line.startswith("|"): continue
        c = cells(line)
        if not head: head = c; continue
        if set(c[0]) <= set("- :"): continue
        m = re.match(r"\[(.+?)\]\((.+?)\)", c[0])
        if not m: problems.append(("attached", c[0][:40], 0)); continue
        title, url = m.group(1), m.group(2)
        if "이보애" in title:   # 장부 P-08과 같은 논문
            continue
        n += 1; cid = f"P-{n:04d}"
        row = dict(zip(head[1:], c[1:]))
        body = fm({"id": cid, "종류": "논문", "근거종류": "미정", "제목": title, "출처": url, "링크": url,
                   "대상": row.get("대상", "원문 확인 필요"), "신뢰도": "미정", "원문확인": "아니오", "변수": cur,
                   "옛번호": "첨부 문서(2026-12-03 연구 자료집)에서 옮김"})
        body += "\n## 주장과 수치\n\n" + "\n".join(f"- {k}: {v.replace(chr(92)+'~','~')}" for k, v in row.items() if k != "대상") + "\n"
        body += "\n## 한계\n\n- 첨부 문서가 초록·검색 요약에서 가져온 내용이다. 원문을 열어 확인하기 전에는 숫자를 쓰지 않는다.\n"
        made["attached"] += write(os.path.join(BASE, "cards/papers", cid + ".md"), body)

# 3) 연습 장부의 출처 68개
text = open(os.path.join(BASE, "evidence-drills.md"), encoding="utf-8").read()
rows = []; sec = ""
for line in text.splitlines():
    if line.startswith("## "): sec = line[3:].strip()
    if line.startswith("| D-"):
        c = cells(line); rows.append((c[0], c[1], sec, line))
srcpart = text[text.index("## 출처 목록"):]
group = ""; n = 0
for line in srcpart.splitlines():
    if line.startswith("### "): group = line[4:].strip(); continue
    m = re.match(r"- ([A-Z]+\d*) — (.+) — (https?://\S+)$", line.strip())
    if not m: continue
    sym, title, url = m.groups(); n += 1; cid = f"C-{n:04d}"
    used = [(d, name, s) for d, name, s, raw in rows if re.search(rf"(?<![A-Za-z0-9]){re.escape(sym)}(?![A-Za-z0-9])", raw)]
    weak = sym in ("K4", "K5", "K6", "K7", "K8", "K9", "K10", "U24")
    kind = "논문" if group == "논문" or sym == "K1" else "코칭자료"
    body = fm({"id": cid, "종류": kind, "근거종류": "전문가 의견" if kind == "코칭자료" else "사례·면담·소규모 연구",
               "제목": title, "출처": url, "링크": url, "대상": "성인 수영인(출처마다 다름. 대부분 이미 수영하는 성인)",
               "신뢰도": "하", "원문확인": "초록만" if "초록" in title else "웹페이지", "변수": ["연습순서"],
               "옛번호": f"{sym} (evidence-drills.md, {group})"})
    body += "\n## 이 출처가 뒷받침한 연습\n\n"
    body += ("\n".join(f"- {d} {name} — {s}" for d, name, s in used) if used else "- 표의 연습 줄에는 직접 인용되지 않았다(도구·세션 구성·말이 다른 곳 부분에서 쓰임).") + "\n"
    body += "\n## 한계\n\n- " + ("참고용이다(수강생 글, 익명 글, 광고성 글). 추천한 곳 수에 넣지 않았다." if weak else "연구가 아니라 코치·단체의 경험에서 나온 권고다. 어떤 연습이 더 잘 듣는지 비교한 실험은 없다.") + "\n- 연습의 원리만 적었고 출처의 메뉴·세트·문장은 옮기지 않았다. 자세한 내용은 evidence-drills.md의 해당 번호.\n"
    made["coaching"] += write(os.path.join(BASE, "cards/coaching", cid + ".md"), body)

print(made, "문제:", problems)
