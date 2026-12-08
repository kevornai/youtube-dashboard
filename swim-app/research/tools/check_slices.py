"""자동 수집 묶음 검사: 고른 과정 표의 key가 자기 묶음 것인지, 묶음의 모든 논문이 표에 있는지,
카드가 가리키는 논문이 자기 묶음(번호 구간)에 속하는지 본다."""
import os, re, json, glob
BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
for i in range(1, 8):
    sl = [json.loads(l) for l in open(os.path.join(BASE, f"candidates/slices/s{i}.jsonl"), encoding="utf-8")]
    keys = {d["key"].lower() for d in sl}
    ids = set()
    for d in sl: ids |= {d["doi"].lower(), "pmid" + d["pmid"]} - {"", "pmid"}
    sp = os.path.join(BASE, f"candidates/screen-s{i}.md")
    if not os.path.exists(sp): print(f"s{i}: 아직 없음"); continue
    rows = [[c.strip() for c in l.strip().strip("|").split("|")] for l in open(sp, encoding="utf-8") if l.startswith("|")]
    rows = [r for r in rows if r and r[0].lower() not in ("key", "") and not set(r[0]) <= set("-: ")]
    seen = {r[0].lower().strip("`") for r in rows}
    cards = sorted(glob.glob(os.path.join(BASE, f"cards/papers/P-1{i-1}??.md")))
    wrong = []
    for p in cards:
        t = open(p, encoding="utf-8").read()
        link = (re.search(r"^링크: (.*)$", t, re.M) or [0, ""])[1].strip().lower()
        k = link.replace("https://doi.org/", "") if "doi.org/" in link else "pmid" + "".join(re.findall(r"pubmed\.ncbi\.nlm\.nih\.gov/(\d+)", link))
        if k not in ids: wrong.append(os.path.basename(p))
    decided = sum(1 for r in rows if "P-1" in " ".join(r[2:3]))
    print(f"s{i}: 논문 {len(sl)} | 표 {len(rows)}줄 | 표에 없는 논문 {len(keys - seen)} | 남의 묶음 key {len(seen - keys)} | 카드 {len(cards)} (표에서 카드로 정한 것 {decided}) | 묶음 밖 논문을 가리키는 카드 {wrong}")
