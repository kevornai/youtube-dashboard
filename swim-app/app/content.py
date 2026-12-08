"""레벨, 진단 질문, 4주 메뉴, 상품. 글과 숫자는 전부 여기서 고친다."""

LEVELS = {
    "L1": {"ko": {"name": "1단계 · 25m 편하게", "goal": "쉬지 않고 50m"},
           "en": {"name": "Level 1 · Easy 25 m", "goal": "50 m without stopping"}},
    "L2": {"ko": {"name": "2단계 · 200m 이어가기", "goal": "쉬지 않고 400m"},
           "en": {"name": "Level 2 · Steady 200 m", "goal": "400 m without stopping"}},
    "L3": {"ko": {"name": "3단계 · 1,000m 도전", "goal": "쉬지 않고 1,000m"},
           "en": {"name": "Level 3 · The 1,000 m", "goal": "1,000 m without stopping"}},
}

# (저장용 이름, 질문, [(저장값, 보이는 글)])
QUESTIONS = {
    "ko": [
        ("distance", "자유형으로 쉬지 않고 얼마나 갈 수 있나요?",
         [("d0", "25m가 버거워요"), ("d25", "25~50m"), ("d100", "100~200m"), ("d400", "400m 이상")]),
        ("per_week", "일주일에 몇 번 수영하나요?", [("1", "1번"), ("2", "2번"), ("3", "3번"), ("4", "4번 이상")]),
        ("cls", "지금 강습반은 어디인가요?",
         [("none", "강습 안 받아요"), ("beginner", "초급"), ("mid", "중급"), ("high", "상급 이상")]),
        ("goal", "지금 가장 안 되는 것은?",
         [("endure", "조금만 가도 숨이 차요"), ("breath", "숨 쉴 때 물을 먹어요"), ("balance", "다리가 가라앉아요"),
          ("kick", "발차기를 해도 안 나가요"), ("arms", "팔과 호흡이 안 맞아요")]),
        ("pain", "수영할 때 불편한 곳이 있나요?",
         [("none", "없어요"), ("shoulder", "어깨"), ("back", "허리"), ("knee", "무릎")]),
    ],
    "en": [
        ("distance", "How far can you swim freestyle without stopping?",
         [("d0", "25 m is hard"), ("d25", "25–50 m"), ("d100", "100–200 m"), ("d400", "400 m or more")]),
        ("per_week", "How many times a week do you swim?",
         [("1", "Once"), ("2", "Twice"), ("3", "3 times"), ("4", "4 or more")]),
        ("cls", "Which class are you in?",
         [("none", "No class"), ("beginner", "Beginner"), ("mid", "Intermediate"), ("high", "Advanced")]),
        ("goal", "What is hardest for you right now?",
         [("endure", "I run out of breath quickly"), ("breath", "I swallow water when I breathe"),
          ("balance", "My legs sink"), ("kick", "My kick doesn't move me"), ("arms", "My arms and breathing don't match")]),
        ("pain", "Any discomfort when you swim?",
         [("none", "None"), ("shoulder", "Shoulder"), ("back", "Lower back"), ("knee", "Knee")]),
    ],
}
ANSWER_VALUES = {key: {v for v, _ in opts} for key, _, opts in QUESTIONS["ko"]}

PAIN_NOTE = {
    "ko": {"shoulder": "어깨가 불편하면 팔을 무리해서 뻗지 말고, 아프면 바로 멈추세요.",
           "back": "허리가 불편하면 접영·평영은 빼고 진행하세요.",
           "knee": "무릎이 불편하면 평영 발차기는 빼고 진행하세요."},
    "en": {"shoulder": "If your shoulder hurts, don't over-reach. Stop when it hurts.",
           "back": "With a sore back, skip butterfly and breaststroke.",
           "knee": "With a sore knee, skip the breaststroke kick."},
}


def level_of(answers):
    d = answers.get("distance")
    if d == "d400":
        return "L3"
    if d == "d100":
        return "L2"
    return "L1"


WEEKS = 4
MAX_PER_WEEK = 4
FREE_WEEKS = 1   # 1주차는 무료

# ── 기록과 통과 ─────────────────────────────────────────────────────
# 연습마다 하나를 고른다. 화면에는 말로 보이고 안에서는 점수로 센다.
SCORES = {
    "ko": [(2, "여유 있었다", "1~2번 더 할 수 있었어요"), (1, "딱 맞았다", "다 했고, 더는 어려웠어요"),
           (0, "다 못 했다", "중간에 섰거나 줄였어요")],
    "en": [(2, "Had more in me", "I could have done 1–2 more"), (1, "Just right", "Finished, with nothing left"),
           (0, "Couldn't finish", "I stopped or cut it short")],
}
SCORE_VALUES = {0, 1, 2}
# 한 주의 훈련을 모두 기록하면 점수를 더해 통과를 가린다.
# 기준 = "전부 딱 맞았다"일 때 점수 × PASS_RATIO. 숫자는 후보값이다(사용자 확정 전).
PASS_RATIO = 0.8


def passed(total, rows):
    return rows > 0 and total >= rows * PASS_RATIO


def per_week(n):
    """일주일 훈련 수. 답한 횟수 그대로, 1~4 사이."""
    try:
        return max(1, min(MAX_PER_WEEK, int(n or 3)))
    except (TypeError, ValueError):
        return 3


# ── 루틴 ────────────────────────────────────────────────────────────
# 한 주에는 일주일에 수영하는 횟수만큼 서로 다른 훈련이 나온다. 훈련마다 고치는 것(초점)이 다르다.
# 지금 들어 있는 것은 화면 확인용 "예시"다. 연습 고르기와 숫자는 사용자가 확정하기 전까지 후보다.
# 진짜 루틴이 오면 REAL_MENUS["L1"][(주, 회)] = {"focus": "breath", "rows": [(드릴, 양, 세트, 쉬는 초, 구분), …]} 로 넣는다.
REAL_MENUS = {"L1": {}, "L2": {}, "L3": {}}

FOCUS = {"endure": ("오래 가기", "Going longer"), "breath": ("숨쉬기", "Breathing"),
         "balance": ("뜨기·균형", "Float and balance"), "kick": ("발차기", "Kick"), "arms": ("팔·박자", "Arms and timing")}
FOCUS_ORDER = ["breath", "balance", "kick", "arms", "endure"]

# 단계 × 초점 → 그날의 드릴 2개 (research/drills.md 의 키)
_DRILLS = {
    "L1": {"endure": ["fr-bobs", "fr-strokeroll"], "breath": ["fr-bobs", "fr-sidekick"],
           "balance": ["fr-ballfloat", "fr-glide"], "kick": ["fr-wallkick", "fr-backkick"],
           "arms": ["fr-catchup", "fr-strokecnt"]},
    "L2": {"endure": ["fr-bilateral", "fr-strokecnt"], "breath": ["fr-sidekick", "fr-6kick"],
           "balance": ["fr-glide", "fr-elevator"], "kick": ["fr-backkick", "kickboard"],
           "arms": ["fr-catchup", "fr-onearm"]},
    "L3": {"endure": ["fr-strokecnt", "fr-bilateral"], "breath": ["fr-6kick", "fr-sidekick"],
           "balance": ["fr-elevator", "fr-glide"], "kick": ["kickboard", "fr-vertkick"],
           "arms": ["fr-onearm", "fr-fist"]},
}
_BASE = {"L1": (25, 4, 40), "L2": (50, 6, 30), "L3": (100, 8, 20)}  # 본운동 거리, 횟수, 쉬는 초


def focuses(trouble, n):
    """가장 안 되는 것을 맨 앞에 두고, 일주일 횟수만큼 초점을 고른다."""
    first = trouble if trouble in FOCUS else "endure"
    return ([first] + [f for f in FOCUS_ORDER if f != first])[:per_week(n)]


def _rows(level, week, focus):
    from . import drills
    m, n, rest = _BASE[level]
    r = max(10, rest - (week - 1) * 5)
    rows = [("choice", m, 2, r + 10, "warm")]
    for key in _DRILLS[level][focus]:
        if (drills.get(key) or {}).get("unit") == "count":
            rows.append((key, 5, 3, 0, "drill"))
        else:
            rows.append((key, 25, 3, 30, "drill"))
    rows.append(("free", m, n + (week - 1) * 2, r, "main"))
    rows.append(("choice", m, 2, 0, "cool"))
    return rows


ROLES = {"warm": ("몸풀기", "Warm-up"), "drill": ("연습", "Drill"), "main": ("본운동", "Main"), "cool": ("마무리", "Cool-down")}


def menu(level, week, session, lang="ko", trouble="", n=3):
    """한 번의 훈련. rows 의 각 줄 = 드릴, 양, 세트, 쉬는 초, 구분. 기록은 연습·본운동 줄에만 받는다."""
    from . import drills
    i = 1 if lang == "en" else 0
    real = REAL_MENUS.get(level, {}).get((week, session))
    order = focuses(trouble, n)
    focus = real["focus"] if real else order[min(session, len(order)) - 1]
    raw = real["rows"] if real else _rows(level, week, focus)
    rows = []
    for pos, (key, amount, sets, rest, role) in enumerate(raw):
        counted = (drills.get(key) or {}).get("unit") == "count"
        rows.append({"pos": pos, "key": key, "name": drills.name(key, lang), "amount": amount, "sets": sets, "rest": rest,
                     "unit": "count" if counted else "m", "unit_label": drills.unit_label(key, lang),
                     "role": role, "role_label": ROLES[role][i], "scored": role in ("drill", "main"),
                     "en": drills.name(key, "en"), "has_page": bool((drills.get(key) or {}).get("how"))})
    title = (f"Week {week} · Day {session} · {FOCUS[focus][1]}" if lang == "en"
             else f"{week}주차 {session}회 · {FOCUS[focus][0]}")
    return {"title": title, "focus": focus, "rows": rows, "week": week, "session": session, "sample": not real,
            "total": sum(r["amount"] * r["sets"] for r in rows if r["unit"] == "m"),
            "scored": sum(1 for r in rows if r["scored"])}


def build_plan(level, lang="ko", trouble="", n=3):
    count = per_week(n)
    return [{"week": w, "sessions": [menu(level, w, s, lang, trouble, count) for s in range(1, count + 1)]}
            for w in range(1, WEEKS + 1)]


# ── 상품 ────────────────────────────────────────────────────────────
# 국내는 원화(토스), 해외는 달러(Paddle). 달러 가격은 아직 정하지 않아 비워 둔다.
PRODUCTS = {
    "KRW": [
        {"key": "yearly", "price": 79000, "name": "1년권", "badge": "33% 저렴",
         "note": "한 번 결제 · 월 결제 12번(118,800원)보다 39,800원 덜 내요"},
        {"key": "monthly", "price": 9900, "name": "월 구독", "per": "/ 월", "note": "매달 결제 · 언제든 해지"},
    ],
    "USD": [],
}
PRODUCT_KEYS = {p["key"] for plist in PRODUCTS.values() for p in plist}
