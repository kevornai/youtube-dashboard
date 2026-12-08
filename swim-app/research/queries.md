# 검색어 목록

`python3 tools/collect.py`가 아래 표를 읽어 PubMed(무료 논문 검색)에서 찾는다. 한 줄에 "주제 | 검색식". 동물 실험은 도구가 자동으로 뺀다.
국내 논문(KCI·RISS·ScienceON)은 자동 검색이 안 돼서 맨 아래 한국어 검색어로 직접 찾아 `inbox/`에 PDF를 넣는다.

```
성인 초보 학습 | TITLE_ABS:"learn to swim" AND TITLE_ABS:adult*
성인 초보 학습 | TITLE_ABS:"adult learn-to-swim" OR TITLE_ABS:"adult swimming lessons" OR TITLE_ABS:"adult swim lessons"
성인 초보 학습 | TITLE_ABS:swimming AND (TITLE_ABS:novice OR TITLE_ABS:beginner*) AND TITLE_ABS:adult*
성인 초보 학습 | TITLE_ABS:swimming AND TITLE_ABS:"skill acquisition" AND (TITLE_ABS:adult* OR TITLE_ABS:novice OR TITLE_ABS:beginner*)
성인 초보 학습 | TITLE_ABS:swimming AND (TITLE_ABS:"video feedback" OR TITLE_ABS:"video modeling" OR TITLE_ABS:"self-modeling")
성인 초보 학습 | TITLE_ABS:"swimming competence" OR TITLE_ABS:"swimming ability" AND TITLE_ABS:adult* AND (TITLE_ABS:assessment OR TITLE_ABS:"self-reported")
호흡과 물 공포 | TITLE_ABS:swimming AND (TITLE_ABS:"fear of water" OR TITLE_ABS:aquaphobia OR TITLE_ABS:"water anxiety")
호흡과 물 공포 | TITLE_ABS:swimming AND TITLE_ABS:breathing AND (TITLE_ABS:novice OR TITLE_ABS:beginner* OR TITLE_ABS:"front crawl") AND (TITLE_ABS:technique OR TITLE_ABS:coordination OR TITLE_ABS:learning)
호흡과 물 공포 | TITLE_ABS:"front crawl" AND TITLE_ABS:breathing AND (TITLE_ABS:"body roll" OR TITLE_ABS:"stroke rate" OR TITLE_ABS:economy OR TITLE_ABS:"energy cost")
호흡과 물 공포 | TITLE_ABS:swimming AND (TITLE_ABS:"breath holding" OR TITLE_ABS:"hypoxic blackout" OR TITLE_ABS:"shallow water blackout") AND (TITLE_ABS:safety OR TITLE_ABS:drowning OR TITLE_ABS:risk)
중장년 수영 용량 | TITLE_ABS:"swimming training" AND (TITLE_ABS:"middle-aged" OR TITLE_ABS:"older adults" OR TITLE_ABS:elderly OR TITLE_ABS:postmenopausal)
중장년 수영 용량 | TITLE_ABS:"swim training" AND (TITLE_ABS:"middle-aged" OR TITLE_ABS:"older adults" OR TITLE_ABS:sedentary OR TITLE_ABS:hypertens*)
중장년 수영 용량 | TITLE_ABS:swimming AND TITLE_ABS:sedentary AND (TITLE_ABS:women OR TITLE_ABS:men OR TITLE_ABS:adults) AND (TITLE_ABS:weeks OR TITLE_ABS:intervention)
중장년 수영 용량 | TITLE_ABS:"masters swimmers" AND (TITLE_ABS:training OR TITLE_ABS:volume OR TITLE_ABS:frequency)
중장년 수영 용량 | TITLE_ABS:"recreational swimmers" AND (TITLE_ABS:training OR TITLE_ABS:"energy cost" OR TITLE_ABS:endurance OR TITLE_ABS:"heart rate")
중장년 수영 용량 | TITLE_ABS:swimming AND (TITLE_ABS:"dose-response" OR TITLE_ABS:"training volume") AND (TITLE_ABS:adults OR TITLE_ABS:"older") AND (TITLE_ABS:"meta-analysis" OR TITLE_ABS:"systematic review")
중장년 수영 용량 | TITLE_ABS:"aquatic exercise" AND (TITLE_ABS:"older adults" OR TITLE_ABS:"middle-aged") AND (TITLE_ABS:"meta-analysis" OR TITLE_ABS:"systematic review")
휴식과 세트 구성 | TITLE_ABS:swimming AND (TITLE_ABS:"rest interval" OR TITLE_ABS:"rest intervals" OR TITLE_ABS:"recovery interval" OR TITLE_ABS:"work-to-rest")
휴식과 세트 구성 | TITLE_ABS:swimming AND TITLE_ABS:"interval training" AND (TITLE_ABS:untrained OR TITLE_ABS:sedentary OR TITLE_ABS:recreational OR TITLE_ABS:novice OR TITLE_ABS:"older")
휴식과 세트 구성 | TITLE_ABS:swimming AND (TITLE_ABS:"heart rate recovery" OR TITLE_ABS:"heart rate response") AND (TITLE_ABS:recreational OR TITLE_ABS:novice OR TITLE_ABS:"middle-aged" OR TITLE_ABS:"older")
늘리는 속도 | TITLE_ABS:swimming AND (TITLE_ABS:"training load" OR TITLE_ABS:"acute:chronic" OR TITLE_ABS:"workload ratio") AND (TITLE_ABS:injury OR TITLE_ABS:pain)
늘리는 속도 | TITLE_ABS:swimming AND (TITLE_ABS:"progressive overload" OR TITLE_ABS:periodization OR TITLE_ABS:periodisation) AND (TITLE_ABS:recreational OR TITLE_ABS:masters OR TITLE_ABS:novice OR TITLE_ABS:adults)
늘리는 속도 | TITLE_ABS:swimming AND (TITLE_ABS:detraining OR TITLE_ABS:"training cessation") AND (TITLE_ABS:masters OR TITLE_ABS:recreational OR TITLE_ABS:adults)
자기 보고와 강도 | TITLE_ABS:swimming AND (TITLE_ABS:"perceived exertion" OR TITLE_ABS:RPE) AND (TITLE_ABS:validity OR TITLE_ABS:"training load" OR TITLE_ABS:"heart rate")
자기 보고와 강도 | TITLE_ABS:swimming AND (TITLE_ABS:"self-paced" OR TITLE_ABS:"self-selected" OR TITLE_ABS:pacing) AND (TITLE_ABS:recreational OR TITLE_ABS:novice OR TITLE_ABS:masters OR TITLE_ABS:"older")
자기 보고와 강도 | TITLE_ABS:swimming AND (TITLE_ABS:"talk test" OR TITLE_ABS:"affective response" OR TITLE_ABS:enjoyment) AND (TITLE_ABS:intensity OR TITLE_ABS:exertion)
어깨와 부상 | TITLE_ABS:"masters swimmers" AND (TITLE_ABS:shoulder OR TITLE_ABS:injury OR TITLE_ABS:pain)
어깨와 부상 | TITLE_ABS:"swimmer's shoulder" AND (TITLE_ABS:prevention OR TITLE_ABS:"risk factors" OR TITLE_ABS:technique OR TITLE_ABS:rehabilitation)
어깨와 부상 | TITLE_ABS:swimming AND TITLE_ABS:breaststroke AND TITLE_ABS:knee AND (TITLE_ABS:pain OR TITLE_ABS:injury)
어깨와 부상 | TITLE_ABS:swimming AND (TITLE_ABS:"recreational swimmers" OR TITLE_ABS:"adult swimmers") AND (TITLE_ABS:injur* OR TITLE_ABS:pain)
심혈관 안전 | TITLE_ABS:swimming AND (TITLE_ABS:"blood pressure" OR TITLE_ABS:hypertens*) AND (TITLE_ABS:"older" OR TITLE_ABS:"middle-aged") AND (TITLE_ABS:training OR TITLE_ABS:acute)
심혈관 안전 | TITLE_ABS:swimming AND (TITLE_ABS:"cardiac events" OR TITLE_ABS:"sudden death" OR TITLE_ABS:"cardiovascular risk") AND (TITLE_ABS:adults OR TITLE_ABS:"older" OR TITLE_ABS:masters)
심혈관 안전 | TITLE_ABS:swimming AND TITLE_ABS:"heart rate" AND (TITLE_ABS:"maximal" OR TITLE_ABS:"water immersion") AND (TITLE_ABS:"older" OR TITLE_ABS:"middle-aged" OR TITLE_ABS:recreational)
운동 지속 | TITLE_ABS:swimming AND (TITLE_ABS:adherence OR TITLE_ABS:dropout OR TITLE_ABS:motivation OR TITLE_ABS:barriers) AND (TITLE_ABS:adult* OR TITLE_ABS:"older" OR TITLE_ABS:masters)
운동 지속 | (TITLE_ABS:"exercise app" OR TITLE_ABS:"fitness app" OR TITLE_ABS:"mobile app") AND (TITLE_ABS:"older adults" OR TITLE_ABS:"middle-aged") AND (TITLE_ABS:adherence OR TITLE_ABS:retention OR TITLE_ABS:engagement) AND (TITLE_ABS:"systematic review" OR TITLE_ABS:"meta-analysis")
운동 지속 | (TITLE_ABS:"home-based exercise" OR TITLE_ABS:"unsupervised exercise") AND (TITLE_ABS:"older adults" OR TITLE_ABS:"middle-aged") AND TITLE_ABS:adherence AND (TITLE_ABS:"systematic review" OR TITLE_ABS:"meta-analysis")
영법 기초 | TITLE_ABS:swimming AND (TITLE_ABS:"leg sinking" OR TITLE_ABS:buoyancy OR TITLE_ABS:"body position" OR TITLE_ABS:"hydrostatic lift") AND (TITLE_ABS:"front crawl" OR TITLE_ABS:novice OR TITLE_ABS:recreational)
영법 기초 | TITLE_ABS:swimming AND (TITLE_ABS:"flutter kick" OR TITLE_ABS:"ankle flexibility") AND (TITLE_ABS:velocity OR TITLE_ABS:propulsion OR TITLE_ABS:novice)
영법 기초 | TITLE_ABS:swimming AND (TITLE_ABS:fins OR TITLE_ABS:"pull buoy" OR TITLE_ABS:kickboard OR TITLE_ABS:snorkel) AND (TITLE_ABS:training OR TITLE_ABS:technique OR TITLE_ABS:"energy cost")
영법 기초 | TITLE_ABS:swimming AND (TITLE_ABS:"low-skilled" OR TITLE_ABS:"less skilled" OR TITLE_ABS:"skill level") AND (TITLE_ABS:technique OR TITLE_ABS:coordination OR TITLE_ABS:"energy cost")
```

## 국내 논문 검색어 (직접 찾아 inbox에 넣기)

- 성인 수영 초보 지도 / 수영 초급자 호흡 / 성인 수영 강습 참여 동기 / 중년 여성 수영 12주 / 수영 운동 고령자 혈압
- 생활체육 수영 참여자 부상 / 수영 동호인 어깨 통증 / 수영 강습 중도 포기 / 수영 물 공포 / 생활스포츠지도사 수영 지도
