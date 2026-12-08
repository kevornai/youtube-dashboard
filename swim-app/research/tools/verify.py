"""자동 검색으로 만든 카드(P-1001~)의 숫자가 그 논문 초록에 실제로 있는지 대조한다.
"(우리 계산)"이라고 적은 줄은 건너뛴다. 사용: python3 tools/verify.py"""
import os, re, json, glob
BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
cands = {}
for p in glob.glob(os.path.join(BASE, "candidates", "*.jsonl")):
    for l in open(p, encoding="utf-8"):
        d = json.loads(l)
        for k in (d.get("doi"), "pmid" + str(d.get("pmid", ""))):
            if k: cands[k.lower()] = d
def norm(s):
    s = s.replace("·", ".").replace("−", "-").replace("–", "-").replace(" ", "").replace(" ", "")
    return re.sub(r"(?<=\d),(?=\d{3}(?!\d))", "", s)
WORDS = {"one": "1", "two": "2", "three": "3", "four": "4", "five": "5", "six": "6", "seven": "7", "eight": "8", "nine": "9", "ten": "10",
         "eleven": "11", "twelve": "12", "twice": "2", "once": "1", "fifteen": "15", "twenty": "20", "thirty": "30", "forty": "40", "fifty": "50", "sixty": "60"}
bad = []; ok = 0; nocand = []
for p in sorted(glob.glob(os.path.join(BASE, "cards", "papers", "P-1*.md"))):
    t = open(p, encoding="utf-8").read()
    link = (re.search(r"^링크: (.*)$", t, re.M) or [0, ""])[1].strip().lower()
    key = link.replace("https://doi.org/", "") if "doi.org/" in link else "pmid" + "".join(re.findall(r"pubmed\.ncbi\.nlm\.nih\.gov/(\d+)", link))
    d = cands.get(key)
    if not d: nocand.append(os.path.basename(p)); continue
    src = norm(d["title"] + " " + d["abstract"]).lower()
    nums = set(re.findall(r"\d+(?:\.\d+)?", src)) | {v for w, v in WORDS.items() if re.search(rf"\b{w}\b", src)}
    body = t.split("## 주장", 1)[-1].split("## 계산식에 주는 의미")[0]
    miss = []
    for line in body.splitlines():
        if "우리 계산" in line: continue
        for n in re.findall(r"\d+(?:\.\d+)?", norm(line)):
            if n not in nums and n.lstrip("0") not in nums and (n + ".0") not in nums and not (n.endswith(".0") and n[:-2] in nums):
                miss.append(n)
    if miss: bad.append((os.path.basename(p), miss))
    else: ok += 1
print("숫자가 모두 초록에 있는 카드:", ok)
print("초록에 없는 숫자가 있는 카드:", len(bad))
for name, miss in bad: print("  ", name, miss[:12])
if nocand: print("후보 목록에서 못 찾은 카드:", nocand)
