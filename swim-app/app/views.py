import calendar
import hmac
import secrets
from datetime import date, datetime, timedelta

from flask import (
    Blueprint, abort, current_app, g, jsonify, make_response, redirect, render_template,
    request, session, url_for,
)

from sqlalchemy.exc import IntegrityError

from . import content, db, drills
from .auth import apply_diagnosis, current_user, log_event, login_required, tester_ok
from .i18n import LANGS, currency, get_lang, t
from .models import (
    EFFORTS, PARTS, POOL_LENGTHS, STROKES,
    Completion, Event, Profile, RecordRow, RepResult, SessionRecord, Set, SetGroup, SwimLog, User, WeekUnlock, Workout,
)

bp = Blueprint("main", __name__)
KST = timedelta(hours=9)   # 날짜는 한국 시간으로 보여 준다


# ── 모든 화면 공통 ──────────────────────────────────────────────────
@bp.before_app_request
def remember_source():
    """링크 꼬리표(?src=insta 등)를 처음 한 번만 기억해서, 어느 채널에서 온 사람인지 센다."""
    src = (request.args.get("src") or request.args.get("utm_source") or "").strip()[:60]
    if src and not session.get("src"):
        session["src"] = src
    if "anon" not in session and request.endpoint in ("main.home", "main.diagnose"):
        session["anon"] = secrets.token_hex(8)
        session.permanent = True
        log_event("visit", request.endpoint.split(".")[-1])
        db.session.commit()


@bp.app_context_processor
def inject_globals():
    user = current_user()
    return dict(STROKES=STROKES, EFFORTS=EFFORTS, PARTS=PARTS, POOL_LENGTHS=POOL_LENGTHS,
                t=t, lang=get_lang(), user=user, biz=current_app.config["BUSINESS"], tester_ok=tester_ok,
                pro=bool(user and user.profile and is_pro(user.profile)), ads_on=bool(user and ads_ready(user)))


@bp.app_template_filter("mmss")
def mmss_filter(seconds):
    seconds = int(seconds or 0)
    return f"{seconds // 60}:{seconds % 60:02d}"


@bp.app_template_filter("mins")
def mins_filter(seconds):
    """수영한 시간을 '30분', '1시간 5분'처럼 보여 준다."""
    m = round(int(seconds or 0) / 60)
    if m < 60:
        return f"{m}분"
    return f"{m // 60}시간 {m % 60}분" if m % 60 else f"{m // 60}시간"


@bp.app_template_filter("kdate")
def kdate_filter(dt, with_year=False):
    if not dt:
        return ""
    dt = dt + KST
    return f"{dt.year}년 {dt.month}월 {dt.day}일" if with_year else f"{dt.month}월 {dt.day}일"


@bp.app_template_filter("won")
def won_filter(n):
    return f"{int(n):,}원"


def is_pro(profile):
    """전체 이용권(PRO)이 살아 있는지."""
    return bool(profile.subscribed) and (profile.paid_until is None or profile.paid_until > datetime.utcnow())


def opened_weeks(user):
    """광고를 보고 따로 연 주차들."""
    return {u.week for u in WeekUnlock.query.filter_by(user_id=user.id, level=user.profile.level)}


def unlocked(profile, week, opened=()):
    return week <= content.FREE_WEEKS or is_pro(profile) or week in opened


def ads_ready(user):
    """광고 보고 열기가 실제로 되는지. 광고 회사가 아직 연결 전이라 관리자 시험 계정과 이 맥에서만 된다."""
    return (not current_app.config["PRODUCTION"]) or user.provider == "tester"


WEEKDAYS = {"ko": "월화수목금토일", "en": ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]}
_LIGHT, _DARK = (0xb7, 0xdb, 0xf6), (0x07, 0x45, 0x80)   # 달력 점: 짧게 한 날 → 길게 한 날


def _tone(m, top):
    """수영한 거리에 비례해 점의 파란색을 진하게 한다."""
    k = (m / top) if top else 0
    return "#" + "".join(f"{round(a + (b - a) * k):02x}" for a, b in zip(_LIGHT, _DARK))


def swim_calendar(user_id, month_arg=""):
    """홈의 달력과 이번 주·지난주 거리. 날짜는 한국 시간, 한 주는 월요일부터."""
    today = (datetime.utcnow() + KST).date()
    this_month = today.replace(day=1)
    try:
        y, mo = (int(x) for x in month_arg.split("-"))
        first = date(y, mo, 1)
    except (ValueError, TypeError):
        first = this_month
    if first > this_month or first.year < 2026:
        first = this_month
    weeks = calendar.Calendar(firstweekday=0).monthdatescalendar(first.year, first.month)
    this_mon = today - timedelta(days=today.weekday())
    last_mon = this_mon - timedelta(days=7)
    start = min(weeks[0][0], last_mon, today - timedelta(days=60))
    since = datetime.combine(start, datetime.min.time()) - KST
    days = {}
    for row in SwimLog.query.filter(SwimLog.user_id == user_id, SwimLog.date >= since):
        e = days.setdefault((row.date + KST).date(), {"m": 0, "log": row.id, "at": row.date})
        e["m"] += row.distance or 0
        if row.date >= e["at"]:
            e["log"], e["at"] = row.id, row.date
    top = max((e["m"] for e in days.values()), default=0)
    grid = []
    for wk in weeks:
        line = []
        for d in wk:
            e = days.get(d) if d.month == first.month else None
            line.append({"day": d.day, "in": d.month == first.month, "today": d == today,
                         "m": e["m"] if e else None, "log": e["log"] if e else None,
                         "tone": _tone(e["m"], top) if e else ""})
        grid.append(line)
    prev = (first - timedelta(days=1)).replace(day=1)
    nxt = (first + timedelta(days=32)).replace(day=1)
    lang = get_lang()
    return {
        "today": today, "weekday": WEEKDAYS[lang][today.weekday()], "weekdays": list(WEEKDAYS[lang]),
        "year": first.year, "month": first.month, "grid": grid,
        "prev": prev.strftime("%Y-%m") if prev.year >= 2026 else "", "next": nxt.strftime("%Y-%m") if nxt <= this_month else "",
        "this_week": sum(e["m"] for d, e in days.items() if d >= this_mon),
        "last_week": sum(e["m"] for d, e in days.items() if last_mon <= d < this_mon),
        "tones": [_tone(1, 4), _tone(2.5, 4), _tone(4, 4)],
    }


def progress(user):
    """지금 몇 주차의 몇 번째 도전인지. 한 주의 훈련을 모두 기록하면 점수 합으로 통과를 가린다."""
    p = user.profile
    n = content.per_week(p.per_week)
    by = {}
    for r in SessionRecord.query.filter_by(user_id=user.id, level=p.level):
        by.setdefault((r.week, r.attempt), {})[r.session] = r
    week, attempt, last = 1, 1, None
    while week <= content.WEEKS:
        cur = {k: r for k, r in by.get((week, attempt), {}).items() if k <= n}
        if len(cur) < n:
            return {"week": week, "attempt": attempt, "done": cur, "n": n, "finished": False, "last": last}
        total, rows = sum(r.total for r in cur.values()), sum(r.rows for r in cur.values())
        ok = content.passed(total, rows)
        last = {"week": week, "passed": ok, "total": total, "rows": rows}
        week, attempt = (week + 1, 1) if ok else (week, attempt + 1)
    return {"week": content.WEEKS + 1, "attempt": 1, "done": {}, "n": n, "finished": True, "last": last}


def plan_state(user):
    """이 사람의 4주 플랜, 끝낸 훈련, 다음에 할 훈련."""
    p = user.profile
    pr = progress(user)
    plan = content.build_plan(p.level, get_lang(), p.goal, p.per_week)
    nxt = None
    opened = opened_weeks(user)
    for w in plan:
        w["open"] = unlocked(p, w["week"], opened)
        w["state"] = "passed" if w["week"] < pr["week"] else ("now" if w["week"] == pr["week"] else "later")
        for s in w["sessions"]:
            s["done"] = w["state"] == "passed" or (w["state"] == "now" and s["session"] in pr["done"])
            if w["state"] == "now" and not s["done"] and nxt is None:
                nxt = s
                nxt["open"] = w["open"]
    done_count = sum(1 for w in plan for s in w["sessions"] if s["done"])
    return plan, pr, nxt, done_count, content.WEEKS * pr["n"]


# ── 첫 화면 / 홈 ────────────────────────────────────────────────────
@bp.route("/")
def home():
    user = current_user()
    if user is None:
        return render_template("landing.html", sample=content.menu("L1", 1, 1, get_lang()),
                               products=content.PRODUCTS[currency()])
    if not user.consent_terms:
        return redirect(url_for("auth.welcome"))
    if session.get("diag"):
        apply_diagnosis(user)
        db.session.commit()
    if not (user.profile and user.profile.diagnosed):
        return redirect(url_for("main.diagnose"))
    plan, pr, nxt, done_count, total = plan_state(user)
    return render_template("home.html", profile=user.profile, level=content.LEVELS[user.profile.level][get_lang()],
                           plan=plan, next=nxt, done_count=done_count, total=total, progress=pr,
                           cal=swim_calendar(user.id, request.args.get("m", "")),
                           result=request.args.get("r", ""), result_week=_int(request.args.get("w"), hi=content.WEEKS))


# ── 진단 ────────────────────────────────────────────────────────────
@bp.route("/diagnose", methods=["GET", "POST"])
def diagnose():
    if request.method == "POST":
        answers = {key: request.form.get(key, "") for key in content.ANSWER_VALUES}
        if any(answers[k] not in content.ANSWER_VALUES[k] for k in answers):
            return redirect(url_for("main.diagnose"))
        answers["level"] = content.level_of(answers)
        session["diag"] = answers
        log_event("diag_done", answers["level"])
        user = current_user()
        if user:
            apply_diagnosis(user)
            db.session.commit()
            return redirect(url_for("main.plan"))
        db.session.commit()
        return redirect(url_for("main.result"))
    return render_template("diagnose.html", questions=content.QUESTIONS[get_lang()])


@bp.route("/result")
def result():
    """로그인 전 결과 화면: 단계와 4주 개요까지 보여 주고, 메뉴는 로그인 뒤에 연다."""
    if current_user():
        return redirect(url_for("main.plan"))
    d = session.get("diag")
    if not d:
        return redirect(url_for("main.diagnose"))
    lang = get_lang()
    return render_template("result.html", level=content.LEVELS[d["level"]][lang],
                           plan=content.build_plan(d["level"], lang, d.get("goal", ""), d.get("per_week")),
                           pain_note=content.PAIN_NOTE[lang].get(d.get("pain")), free_weeks=content.FREE_WEEKS)


# ── 4주 플랜 ────────────────────────────────────────────────────────
@bp.route("/plan")
@login_required
def plan():
    user = current_user()
    if not (user.profile and user.profile.diagnosed):
        return redirect(url_for("main.diagnose"))
    plan_, pr, nxt, done_count, total = plan_state(user)
    lang = get_lang()
    return render_template("plan.html", profile=user.profile, level=content.LEVELS[user.profile.level][lang],
                           plan=plan_, next=nxt, done_count=done_count, total=total, progress=pr,
                           pain_note=content.PAIN_NOTE[lang].get(session.get("pain")))


@bp.route("/session/<int:week>/<int:sess>", methods=["GET", "POST"])
@login_required
def session_record(week, sess):
    """훈련 한 번을 끝내고 연습마다 어땠는지 적는다. 한 주를 다 적으면 통과 여부가 정해진다."""
    user = current_user()
    p = user.profile
    if not (p and p.diagnosed):
        return redirect(url_for("main.diagnose"))
    pr = progress(user)
    if pr["finished"] or week != pr["week"] or not (1 <= sess <= pr["n"]) or sess in pr["done"]:
        return redirect(url_for("main.plan"))
    if not unlocked(p, week, opened_weeks(user)):
        return redirect(url_for("main.home"))
    lang = get_lang()
    m = content.menu(p.level, week, sess, lang, p.goal, p.per_week)
    if request.method == "POST":
        f = request.form
        log_row = SwimLog(user_id=user.id, pool_length=p.pool_length, notes=m["title"])
        total = rows = distance = 0
        for r in m["rows"]:
            pos, planned = r["pos"], r["sets"]
            key = f.get(f"k{pos}") if f.get(f"k{pos}") in drills.KEYS else r["key"]      # 다른 드릴로 바꿨으면 그 드릴
            unit = drills.get(key)["unit"]
            amount = r["amount"] if unit == r["unit"] else (5 if unit == "count" else 25)
            n = _int(f.get(f"n{pos}", planned), lo=1, hi=30)
            done = sum(1 for i in range(n) if f.get(f"c{pos}_{i}") == "1")           # 체크한 세트 수
            score = None
            if r["scored"]:
                # 정해진 세트를 다 못 채웠으면 "다 못 했다". 다 했으면 고른 답(안 고르면 "딱 맞았다").
                score = 0 if done < planned else (int(f.get(f"s{pos}")) if f.get(f"s{pos}") in ("0", "1", "2") else 1)
                total, rows = total + score, rows + 1
            if unit == "m":
                distance += amount * done
            log_row.rows.append(RecordRow(position=pos, drill=key, amount=amount, unit=unit, sets=done,
                                          rest=r["rest"], score=score))
        log_row.distance = distance
        db.session.add(log_row)
        db.session.flush()
        db.session.add(SessionRecord(user_id=user.id, level=p.level, week=week, session=sess, attempt=pr["attempt"],
                                     total=total, rows=rows, log_id=log_row.id))
        try:
            db.session.commit()
        except IntegrityError:          # 버튼을 두 번 누른 경우
            db.session.rollback()
            return redirect(url_for("main.home"))
        after = progress(user)
        if after["finished"]:
            result = "finish"
        elif after["week"] > week:
            result = "pass"
        elif after["attempt"] > pr["attempt"]:
            result = "repeat"
        else:
            result = "saved"
        return redirect(url_for("main.home", r=result))
    return render_template("session.html", m=m, scores=content.SCORES[lang], attempt=pr["attempt"],
                           groups=drills.grouped(lang), store_key=f"ss-{user.id}-{p.level}-{week}-{sess}-{pr['attempt']}")


# ── 드릴 모음 (로그인 없이도 볼 수 있다) ─────────────────────────────
@bp.route("/drills")
def drill_list():
    return render_template("drills.html", groups=drills.grouped(get_lang()))


@bp.route("/drills/<key>")
def drill_detail(key):
    d = drills.get(key)
    if d is None:
        abort(404)
    i = 1 if get_lang() == "en" else 0
    return render_template("drill.html", d=d, stroke=drills.STROKE_NAMES[d["stroke"]][i],
                           focus=drills.FOCUS_NAMES[d["focus"]][i])


# ── 잠긴 주차를 광고 보고 열기 ───────────────────────────────────────
def _can_unlock(user, week):
    p = user.profile
    return bool(p and p.diagnosed and content.FREE_WEEKS < week <= content.WEEKS
                and not unlocked(p, week, opened_weeks(user)))


@bp.route("/unlock/<int:week>", methods=["POST"])
@login_required
def unlock_week(week):
    """"광고 보고 이 주차 열기"를 눌렀을 때. 누른 횟수를 세고, 광고가 준비된 계정에만 광고 자리를 보여 준다."""
    user = current_user()
    if not _can_unlock(user, week):
        return redirect(url_for("main.home"))
    log_event("ad_click", f"w{week}")
    db.session.commit()
    if not ads_ready(user):
        return redirect(url_for("main.home", r="adwait"))
    return render_template("ad.html", week=week)


@bp.route("/unlock/<int:week>/done", methods=["POST"])
@login_required
def unlock_done(week):
    """광고를 다 본 뒤: 그 주차를 연다. (실제 광고가 연결되면 광고 회사의 "끝까지 봤음" 신호로 바꾼다)"""
    user = current_user()
    if not (_can_unlock(user, week) and ads_ready(user)):
        return redirect(url_for("main.home"))
    db.session.add(WeekUnlock(user_id=user.id, level=user.profile.level, week=week))
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
    return redirect(url_for("main.home", r="unlocked", w=week))


# ── 요금 ────────────────────────────────────────────────────────────
@bp.route("/subscribe", methods=["GET", "POST"])
@login_required
def subscribe():
    products = content.PRODUCTS[currency()]
    if request.method == "POST":
        key = request.form.get("product", "")
        if key not in {p["key"] for p in products}:
            abort(400)
        # 결제 연결 전: 어떤 상품을 누르는지만 기록한다. 돈은 받지 않는다.
        log_event("pay_click", key)
        db.session.commit()
        return render_template("pay_wait.html")
    return render_template("paywall.html", products=products)


# ── 운동 직접 만들기 / 타이머 (고급 기능, 내 정보에서 들어간다) ────────
def my_workout(wid):
    return Workout.query.filter_by(id=wid, user_id=current_user().id).first_or_404()


@bp.route("/workouts")
@login_required
def workouts():
    return render_template("workouts.html", workouts=Workout.query.filter_by(user_id=current_user().id)
                           .order_by(Workout.created_at.desc()).all())


@bp.route("/workouts/<int:wid>")
@login_required
def workout_detail(wid):
    return render_template("workout_detail.html", workout=my_workout(wid))


@bp.route("/workouts/new", methods=["GET", "POST"])
@login_required
def workout_new():
    if request.method == "POST":
        return _save_workout()
    return render_template("workout_builder.html", workout=None)


@bp.route("/workouts/<int:wid>/edit", methods=["GET", "POST"])
@login_required
def workout_edit(wid):
    w = my_workout(wid)
    if request.method == "POST":
        return _save_workout(existing=w)
    return render_template("workout_builder.html", workout=w)


def _int(v, lo=0, hi=100000):
    try:
        return max(lo, min(hi, int(v or 0)))
    except (TypeError, ValueError):
        return lo


def _save_workout(existing=None):
    """묶음(SetGroup) → 세트(Set) 2단으로 저장한다."""
    data = request.get_json(silent=True) or {}
    w = existing or Workout(user_id=current_user().id)
    w.title = (str(data.get("title") or "내 운동")).strip()[:160]
    w.notes = str(data.get("notes", ""))[:2000]
    w.pool_length = data.get("pool_length") if data.get("pool_length") in POOL_LENGTHS else "25m"
    if existing is not None:
        existing.set_groups.clear()
    db.session.add(w)
    db.session.flush()
    stroke_keys, effort_keys, part_keys = dict(STROKES), dict(EFFORTS), dict(PARTS)
    for gi, grp_in in enumerate((data.get("set_groups") or [])[:20]):
        grp = SetGroup(position=gi, part=grp_in.get("part") if grp_in.get("part") in part_keys else "main",
                       name=str(grp_in.get("name") or "본 운동")[:80],
                       rest_between_sets_seconds=_int(grp_in.get("rest_between_sets_seconds"), hi=3600))
        for si, s in enumerate((grp_in.get("sets") or [])[:30]):
            grp.sets.append(Set(
                position=si, reps=_int(s.get("reps"), lo=1, hi=200), distance=_int(s.get("distance"), hi=10000),
                stroke=s.get("stroke") if s.get("stroke") in stroke_keys else "free",
                effort=s.get("effort") if s.get("effort") in effort_keys else "moderate",
                swim_seconds=_int(s.get("swim_seconds"), hi=7200), rest_seconds=_int(s.get("rest_seconds"), hi=3600),
                interval_seconds=_int(s.get("interval_seconds"), hi=7200),
                goal_time_seconds=_int(s.get("goal_time_seconds"), hi=7200), notes=str(s.get("notes", ""))[:300]))
        w.set_groups.append(grp)
    db.session.commit()
    return jsonify({"ok": True, "id": w.id, "url": url_for("main.workout_detail", wid=w.id)})


@bp.route("/workouts/<int:wid>/delete", methods=["POST"])
@login_required
def workout_delete(wid):
    w = my_workout(wid)
    SwimLog.query.filter_by(workout_id=w.id, user_id=current_user().id).update({"workout_id": None})
    db.session.delete(w)
    db.session.commit()
    return jsonify({"ok": True, "url": url_for("main.workouts")})


@bp.route("/workouts/<int:wid>/run")
@login_required
def workout_run(wid):
    w = my_workout(wid)
    queue = []
    for grp in w.set_groups:
        for s in grp.sets:
            queue.append({"group": grp.name, "part": grp.part_label, "stroke": s.stroke, "stroke_label": s.stroke_label,
                          "effort": s.effort_label, "reps": s.reps, "distance": s.distance, "swim": s.swim_seconds,
                          "rest": s.rest_seconds, "interval": s.interval_seconds, "goal": s.goal_time_seconds,
                          "group_rest": grp.rest_between_sets_seconds})
    return render_template("workout_run.html", workout=w, queue=queue)


@bp.route("/workouts/<int:wid>/finish", methods=["POST"])
@login_required
def workout_finish(wid):
    """타이머가 끝나면 기록과 한 번씩 잰 시간을 저장한다."""
    w = my_workout(wid)
    data = request.get_json(silent=True) or {}
    reps = (data.get("reps") or [])[:500]
    total = sum(_int(r.get("split"), hi=7200) for r in reps) or w.total_time_seconds
    log = SwimLog(user_id=current_user().id, workout_id=w.id, distance=w.total_distance,
                  duration_seconds=int(total), pool_length=w.pool_length, notes=w.title)
    db.session.add(log)
    db.session.flush()
    stroke_keys = dict(STROKES)
    for i, r in enumerate(reps):
        log.reps.append(RepResult(position=i, distance=_int(r.get("distance"), hi=10000),
                                  stroke=r.get("stroke") if r.get("stroke") in stroke_keys else "free",
                                  split_seconds=_int(r.get("split"), hi=7200), goal_seconds=_int(r.get("goal"), hi=7200)))
    db.session.commit()
    return jsonify({"ok": True, "url": url_for("main.swim_log_detail", log_id=log.id)})


# ── 기록 화면의 그래프: 총 거리와 영법별 거리 (1주 · 1개월 · 6개월 · 1년) ──────────
STROKE_BARS = [("free", "자유형", "Freestyle"), ("back", "배영", "Backstroke"), ("breast", "평영", "Breaststroke"),
               ("fly", "접영", "Butterfly"), ("other", "그 외", "Other")]
MONTH_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


def _stroke_of(key):
    """드릴이 어느 영법 것인지. 개인혼영·킥판·걷기처럼 한 영법이 아닌 것은 "그 외"."""
    d = drills.get(key)
    stroke = d["stroke"] if d else "other"
    if stroke == "swim":
        stroke = key if key in ("free", "back", "breast", "fly") else "other"
    return stroke


def log_stats(user_id):
    """기간별 막대 자료. 숫자는 여기서 다 계산하고 화면은 그리기만 한다. 날짜는 한국 시간."""
    lang = get_lang()
    en = lang == "en"
    today = (datetime.utcnow() + KST).date()
    months = []                                   # 이번 달까지 12달
    y, mo = today.year, today.month
    for _ in range(12):
        months.append((y, mo))
        y, mo = (y, mo - 1) if mo > 1 else (y - 1, 12)
    months.reverse()
    start = min(date(months[0][0], months[0][1], 1), today - timedelta(days=29))
    since = datetime.combine(start, datetime.min.time()) - KST
    logs = SwimLog.query.filter(SwimLog.user_id == user_id, SwimLog.date >= since).all()
    day_of = {row.id: (row.date + KST).date() for row in logs}
    total, by = {}, {}                            # 날짜별 거리, 날짜별·영법별 거리
    rest = {row.id: row.distance or 0 for row in logs}
    for row in logs:
        total[day_of[row.id]] = total.get(day_of[row.id], 0) + (row.distance or 0)
    if logs:
        for r in RecordRow.query.filter(RecordRow.log_id.in_(list(day_of)), RecordRow.unit == "m"):
            m = (r.amount or 0) * (r.sets or 0)
            d = by.setdefault(day_of[r.log_id], {})
            d[_stroke_of(r.drill)] = d.get(_stroke_of(r.drill), 0) + m
            rest[r.log_id] -= m
    for log_id, m in rest.items():                # 드릴 줄 없이 거리만 적힌 기록은 "그 외"
        if m > 0:
            d = by.setdefault(day_of[log_id], {})
            d["other"] = d.get("other", 0) + m

    def pack(bars, days):
        strokes = [{"name": en_name if en else ko, "v": sum(by.get(d, {}).get(key, 0) for d in days)}
                   for key, ko, en_name in STROKE_BARS]
        return {"bars": bars, "total": sum(b["v"] for b in bars), "strokes": strokes}

    def daily(n, label):
        days = [today - timedelta(days=n - 1 - i) for i in range(n)]
        wd = WEEKDAYS[lang]
        bars = [{"l": label(i, d), "v": total.get(d, 0),
                 "f": f"{MONTH_EN[d.month - 1]} {d.day} ({wd[d.weekday()]})" if en else f"{d.month}월 {d.day}일 ({wd[d.weekday()]})"}
                for i, d in enumerate(days)]
        return pack(bars, days)

    def monthly(n, short):
        bars, days = [], []
        for y, mo in months[-n:]:
            in_month = [d for d in total if (d.year, d.month) == (y, mo)]
            days += in_month
            name = MONTH_EN[mo - 1] if en else (str(mo) if short else f"{mo}월")
            bars.append({"l": name, "v": sum(total[d] for d in in_month),
                         "f": f"{MONTH_EN[mo - 1]} {y}" if en else f"{y}년 {mo}월"})
        return pack(bars, days)

    return {
        "w": daily(7, lambda i, d: WEEKDAYS[lang][d.weekday()]),
        "m": daily(30, lambda i, d: f"{d.month}/{d.day}" if (29 - i) % 7 == 0 else ""),
        "h": monthly(6, False),
        "y": monthly(12, True),
    }


# ── 기록 ────────────────────────────────────────────────────────────
@bp.route("/log")
@login_required
def log():
    uid = current_user().id
    return render_template("log.html", logs=SwimLog.query.filter_by(user_id=uid).order_by(SwimLog.date.desc()).all(),
                           stats=log_stats(uid))


@bp.route("/free")
@login_required
def free_swim():
    """자유 수영: 드릴을 골라 더하고, 훈련 화면처럼 세트마다 체크한다. 저장은 /log/new 로 간다."""
    return render_template("free.html", groups=drills.grouped(get_lang()), scores=content.SCORES[get_lang()],
                           store_key=f"free-{current_user().id}")


@bp.route("/install")
def install():
    """홈 화면에 추가해서 앱처럼 쓰는 법. 로그인 없이 열려서 영상 설명란에 주소를 적어 둘 수 있다."""
    return render_template("install.html")


@bp.route("/community")
@login_required
def community():
    return render_template("community.html")


@bp.route("/log/new", methods=["POST"])
@login_required
def log_new():
    """따로 한 수영을 적는다. 드릴을 골라 줄 단위로 적으면 거리는 저절로 더해진다."""
    f = request.form
    try:
        minutes = float(f.get("duration_minutes") or 0)
    except ValueError:
        minutes = 0
    user = current_user()
    pool = f.get("pool_length") if f.get("pool_length") in POOL_LENGTHS else (user.profile.pool_length if user.profile else "25m")
    row = SwimLog(user_id=user.id, duration_seconds=_int(minutes * 60, hi=86400), pool_length=pool or "25m",
                  notes=(f.get("notes") or t("free.h"))[:500])
    keys, amounts, sets, scores = f.getlist("drill"), f.getlist("amount"), f.getlist("sets"), f.getlist("score")
    for i, key in enumerate(keys[:40]):
        if key not in drills.KEYS:
            continue
        score = scores[i] if i < len(scores) else ""
        row.rows.append(RecordRow(
            position=len(row.rows), drill=key, unit=drills.get(key)["unit"],
            amount=_int(amounts[i] if i < len(amounts) else 0, hi=10000),
            sets=_int(sets[i] if i < len(sets) else 1, lo=1, hi=200),
            score=int(score) if score in ("0", "1", "2") else None))
    from_rows = sum(r.amount * r.sets for r in row.rows if r.unit == "m")
    row.distance = from_rows or _int(f.get("distance"), hi=50000)
    if not (row.rows or row.distance):
        return redirect(url_for("main.free_swim"))
    db.session.add(row)
    db.session.commit()
    return redirect(url_for("main.swim_log_detail", log_id=row.id))


@bp.route("/log/<int:log_id>")
@login_required
def swim_log_detail(log_id):
    row = SwimLog.query.filter_by(id=log_id, user_id=current_user().id).first_or_404()
    splits = sorted(row.reps, key=lambda r: r.position)
    best = min((r.split_seconds for r in splits if r.split_seconds), default=0)
    avg = (sum(r.split_seconds for r in splits) // len(splits)) if splits else 0
    lang = get_lang()
    labels = {v: label for v, label, _ in content.SCORES[lang]}
    rows = [{"name": drills.name(r.drill, lang), "amount": r.amount, "sets": r.sets,
             "unit_label": ("times" if lang == "en" else "회") if r.unit == "count" else "m",
             "score": labels.get(r.score, "")} for r in row.rows]
    return render_template("log_detail.html", log=row, splits=splits, best=best, avg=avg, rows=rows)


# ── 내 정보 ─────────────────────────────────────────────────────────
@bp.route("/profile", methods=["GET", "POST"])
@login_required
def profile():
    user = current_user()
    if request.method == "POST" and user.profile:
        if request.form.get("pool_length") in POOL_LENGTHS:
            user.profile.pool_length = request.form["pool_length"]
        user.consent_ad = request.form.get("ad") == "on"
        db.session.commit()
        return redirect(url_for("main.profile"))
    level = content.LEVELS[user.profile.level][get_lang()] if user.profile and user.profile.diagnosed else None
    return render_template("profile.html", profile=user.profile, level=level)


@bp.route("/account/delete", methods=["POST"])
@login_required
def account_delete():
    """탈퇴: 이 사람의 정보와 기록을 모두 지운다."""
    user = current_user()
    for log_row in SwimLog.query.filter_by(user_id=user.id).all():
        db.session.delete(log_row)
    for w in Workout.query.filter_by(user_id=user.id).all():
        db.session.delete(w)
    Completion.query.filter_by(user_id=user.id).delete()
    SessionRecord.query.filter_by(user_id=user.id).delete()
    WeekUnlock.query.filter_by(user_id=user.id).delete()
    Event.query.filter_by(user_id=user.id).update({"user_id": None, "anon": ""})
    db.session.delete(user)
    db.session.commit()
    tester = session.get("tester")          # 관리자 시험 버튼은 탈퇴(기록 지우기) 뒤에도 그 기기에 남긴다
    session.clear()
    if tester:
        session["tester"] = True
        session.permanent = True
    return redirect(url_for("main.home"))


# ── 언어, 약관, 관리자 ──────────────────────────────────────────────
@bp.route("/lang/<code>")
def set_lang(code):
    resp = make_response(redirect(request.referrer if request.referrer and
                                  request.referrer.startswith(request.host_url) else url_for("main.home")))
    if code in LANGS:
        resp.set_cookie("lang", code, max_age=60 * 60 * 24 * 365, samesite="Lax",
                        secure=current_app.config["PRODUCTION"])
    return resp


@bp.route("/terms")
def terms():
    return render_template("legal_terms.html")


@bp.route("/privacy")
def privacy():
    return render_template("legal_privacy.html")


@bp.route("/refund")
def refund():
    return render_template("legal_refund.html")


@bp.route("/admin")
def admin():
    """채널별로 방문 → 진단 → 가입 → 결제 누름 → 결제 수를 본다. 열쇠가 맞아야 열린다."""
    key = current_app.config["ADMIN_KEY"]
    if not key or not hmac.compare_digest(request.args.get("key", ""), key):
        abort(404)
    kinds = ["visit", "diag_done", "signup", "pay_click", "paid"]
    rows = db.session.query(Event.src, Event.kind, db.func.count(db.distinct(db.func.coalesce(
        db.func.nullif(Event.anon, ""), db.cast(Event.id, db.String))))).group_by(Event.src, Event.kind).all()
    table = {}
    for src, kind, n in rows:
        table.setdefault(src or "(꼬리표 없음)", dict.fromkeys(kinds, 0))[kind] = n
    totals = {k: sum(r[k] for r in table.values()) for k in kinds}
    levels = dict(db.session.query(Profile.level, db.func.count()).filter(Profile.level != "").group_by(Profile.level).all())
    clicks = dict(db.session.query(Event.detail, db.func.count()).filter(Event.kind == "pay_click").group_by(Event.detail).all())
    return render_template("admin.html", kinds=kinds, table=sorted(table.items(), key=lambda kv: -kv[1]["visit"]),
                           totals=totals, levels=levels, clicks=clicks,
                           users=User.query.filter(User.provider.notin_(["tester", "review"])).count(),
                           ad_ok=User.query.filter_by(consent_ad=True).count())
