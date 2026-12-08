"""queries.md의 검색식을 PubMed(미국 국립의학도서관 무료 검색)에서 찾아 candidates/<날짜>.jsonl에 저장한다.
이미 카드가 있거나 전에 찾은 후보는 다시 넣지 않는다. 사용: python3 tools/collect.py [검색식마다 가져올 개수=40]
(Europe PMC는 2026-12-03에 응답이 없어 PubMed로 바꿨다. 검색식의 TITLE_ABS:는 자동으로 [tiab]로 바뀐다.)"""
import os, re, sys, json, glob, time, datetime, urllib.request, urllib.parse
import xml.etree.ElementTree as ET
BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
N = int(sys.argv[1]) if len(sys.argv) > 1 else 40
EU = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/"
ANIMAL = ' NOT (rat[tiab] OR rats[tiab] OR mice[tiab] OR mouse[tiab] OR zebrafish[tiab] OR "forced swim"[tiab] OR "forced swimming"[tiab] OR fish[tiab] OR larvae[tiab])'

def get(path, **params):
    params["tool"] = "research-collector"
    url = EU + path + "?" + urllib.parse.urlencode(params)
    for attempt in range(3):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "research-collector/1.0"}), timeout=25).read()
        except Exception as e:
            err = e; time.sleep(2 + attempt * 3)
    raise err

def to_pubmed(q):
    return re.sub(r'TITLE_ABS:("[^"]+"|[^\s()]+)', r"\1[tiab]", q)

qs = []
block = re.search(r"```\n(.*?)```", open(os.path.join(BASE, "queries.md"), encoding="utf-8").read(), re.S).group(1)
for line in block.splitlines():
    if "|" in line:
        topic, q = line.split("|", 1); qs.append((topic.strip(), q.strip()))
known = set()
for p in glob.glob(os.path.join(BASE, "cards", "*", "*.md")):
    t = open(p, encoding="utf-8").read().lower()
    known |= set(re.findall(r"10\.\d{4,9}/[^\s)\"]+", t)) | set(re.findall(r"pmc\d+", t))
for p in glob.glob(os.path.join(BASE, "candidates", "*.jsonl")):
    for l in open(p, encoding="utf-8"):
        d = json.loads(l); known |= {str(d.get("doi", "")).lower(), str(d.get("pmcid", "")).lower(), "pmid" + str(d.get("pmid", ""))}
known = {k.rstrip(".,") for k in known if k and k != "pmid"}
found = {}
for topic, q in qs:
    term = f"({to_pubmed(q)}){ANIMAL}"
    try:
        r = json.loads(get("esearch.fcgi", db="pubmed", term=term, retmode="json", retmax=N, sort="relevance"))["esearchresult"]
        ids = r.get("idlist", [])
        root = ET.fromstring(get("efetch.fcgi", db="pubmed", id=",".join(ids), retmode="xml")) if ids else []
    except Exception as e:
        print("실패:", topic, str(e)[:80], flush=True); continue
    new = 0
    for a in root:
        if a.tag != "PubmedArticle": continue
        pmid = a.findtext(".//MedlineCitation/PMID") or ""
        ab = " ".join(((x.get("Label") + ": ") if x.get("Label") else "") + "".join(x.itertext()).strip() for x in a.findall(".//Abstract/AbstractText"))
        if len(ab) < 200: continue
        doi = pmcid = ""
        for i in a.findall(".//PubmedData/ArticleIdList/ArticleId"):
            if i.get("IdType") == "doi": doi = (i.text or "").lower()
            if i.get("IdType") == "pmc": pmcid = (i.text or "").lower()
        key = doi or pmcid or "pmid" + pmid
        if {doi, pmcid, "pmid" + pmid} & known: continue
        if key in found:
            if topic not in found[key]["topics"]: found[key]["topics"].append(topic)
            continue
        au = [((x.findtext("LastName") or "") + " " + (x.findtext("Initials") or "")).strip() for x in a.findall(".//AuthorList/Author")]
        year = a.findtext(".//JournalIssue/PubDate/Year") or (a.findtext(".//JournalIssue/PubDate/MedlineDate") or "")[:4]
        found[key] = {"key": key, "topics": [topic], "title": "".join(a.find(".//ArticleTitle").itertext()).strip(),
                      "authors": ", ".join(au[:3]) + (" 외" if len(au) > 3 else ""), "year": year,
                      "journal": a.findtext(".//Journal/ISOAbbreviation") or a.findtext(".//Journal/Title") or "",
                      "doi": doi, "pmid": pmid, "pmcid": pmcid.upper(), "types": [x.text for x in a.findall(".//PublicationTypeList/PublicationType")],
                      "abstract": ab}
        new += 1
    print(f"{topic:10s} 전체 {int(r.get('count', 0)):5d} | 받은 것 {len(ids):3d} | 새 후보 {new:3d} | {q[:70]}", flush=True)
    time.sleep(0.5)
out = os.path.join(BASE, "candidates", datetime.date.today().isoformat() + ".jsonl")
with open(out, "a", encoding="utf-8") as f:
    for d in found.values(): f.write(json.dumps(d, ensure_ascii=False) + "\n")
print("새 후보", len(found), "→", os.path.relpath(out, BASE), flush=True)
