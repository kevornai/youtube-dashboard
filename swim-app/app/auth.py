"""로그인: 카카오, 구글, 이메일로 받는 로그인 링크. 열쇠(.env)가 없는 방식은 화면에 나오지 않는다."""
import hmac
import json
import re
import secrets
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta
from functools import wraps

from flask import Blueprint, abort, current_app, g, redirect, render_template, request, session, url_for

from . import db
from .i18n import get_lang, t
from .models import Event, LoginToken, Profile, User

bp = Blueprint("auth", __name__)

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]{2,}$")
# 인스타그램·카카오톡·틱톡 등 앱 안에서 열리는 브라우저. 구글은 여기서 로그인을 막는다.
INAPP_RE = re.compile(r"Instagram|FBAN|FBAV|KAKAOTALK|NAVER\(inapp|Line/|TikTok|musical_ly|BytedanceWebview|DaumApps|; wv\)", re.I)


# ── 공통 ────────────────────────────────────────────────────────────
def current_user():
    if "user" not in g:
        uid = session.get("uid")
        g.user = db.session.get(User, uid) if uid else None
    return g.user


def login_required(view):
    @wraps(view)
    def wrapped(*a, **kw):
        u = current_user()
        if u is None:
            return redirect(url_for("auth.login", next=request.full_path.rstrip("?")))
        if not u.consent_terms:
            return redirect(url_for("auth.welcome", next=request.full_path.rstrip("?")))
        return view(*a, **kw)
    return wrapped


def safe_next(value):
    """돌아갈 주소는 우리 사이트 안의 경로만 허용한다."""
    if value and value.startswith("/") and not value.startswith("//") and "\\" not in value:
        return value[:200]
    return ""


def providers():
    cfg = current_app.config
    return {
        "kakao": bool(cfg["KAKAO_CLIENT_ID"]),
        "google": bool(cfg["GOOGLE_CLIENT_ID"]),
        # 메일 열쇠가 없어도 이 맥에서 시험할 때는 링크를 화면에 보여 준다
        "email": bool(cfg["RESEND_API_KEY"]) or not cfg["PRODUCTION"],
        "review": bool(cfg["REVIEW_ID"] and cfg["REVIEW_PASSWORD"]),
    }


def tester_ok():
    """관리자 시험 버튼을 보여 줄지. 이 맥에서는 항상, 실제 사이트에서는 열쇠 링크를 한 번 연 기기에서만."""
    cfg = current_app.config
    return (not cfg["PRODUCTION"]) or bool(cfg["TESTER_KEY"] and session.get("tester"))


def is_inapp():
    return bool(INAPP_RE.search(request.headers.get("User-Agent", "")))


def log_event(kind, detail="", user=None):
    user = user or current_user()
    db.session.add(Event(kind=kind, src=session.get("src", "")[:60], anon=session.get("anon", ""),
                         user_id=user.id if user else None, detail=str(detail)[:60]))


def apply_diagnosis(user):
    """로그인 전에 한 진단이 있으면 이 사람 것으로 저장한다."""
    d = session.pop("diag", None)
    if not d:
        return
    p = user.profile or Profile(user=user)
    p.distance, p.cls, p.goal = d["distance"], d["cls"], d["goal"]
    session["pain"] = d.get("pain", "none")   # 건강 관련 답이라 서버에는 저장하지 않는다
    p.per_week, p.level = int(d["per_week"]), d["level"]
    db.session.add(p)


def finish_login(provider, provider_id, email="", name="", consent_ad=None):
    user = User.query.filter_by(provider=provider, provider_id=str(provider_id)).first()
    if user is None:
        user = User(provider=provider, provider_id=str(provider_id), email=(email or "").lower()[:200],
                    name=(name or "")[:80], lang=get_lang(), src=session.get("src", "")[:60])
        db.session.add(user)
        db.session.flush()
        log_event("signup", provider, user)
    elif email and not user.email:
        user.email = email.lower()[:200]
    if consent_ad is not None and not user.consent_terms:
        user.consent_ad = bool(consent_ad)
    apply_diagnosis(user)
    db.session.commit()
    nxt = safe_next(session.pop("next", ""))
    anon, src, pain, tester = session.get("anon"), session.get("src"), session.get("pain"), session.get("tester")
    session.clear()
    session.permanent = True
    session["uid"] = user.id
    if tester:
        session["tester"] = True
    if anon:
        session["anon"] = anon
    if src:
        session["src"] = src
    if pain:
        session["pain"] = pain
    if not user.consent_terms:
        return redirect(url_for("auth.welcome", next=nxt))
    return redirect(nxt or url_for("main.home"))


def _http(url, data=None, headers=None):
    body = urllib.parse.urlencode(data).encode() if isinstance(data, dict) else data
    # 보내는 프로그램 이름이 없으면 Resend 앞단이 막는다(403, 1010)
    req = urllib.request.Request(url, data=body, headers={"User-Agent": "swimskill/1.0", **(headers or {})})
    with urllib.request.urlopen(req, timeout=10) as r:
        return json.loads(r.read().decode())


def _callback_url(name):
    return current_app.config["SITE_URL"] + url_for(name)


# ── 화면 ────────────────────────────────────────────────────────────
@bp.route("/login")
def login():
    key = request.args.get("t", "")
    if key:      # 관리자 시험 열쇠 링크: 맞으면 이 기기에 표시를 남기고, 주소에서 열쇠를 지운다
        want = current_app.config["TESTER_KEY"]
        if want and hmac.compare_digest(key.encode(), want.encode()):
            session["tester"] = True
            session.permanent = True
        return redirect(url_for("auth.login"))
    if current_user():
        return redirect(safe_next(request.args.get("next", "")) or url_for("main.home"))
    nxt = safe_next(request.args.get("next", ""))
    if nxt:
        session["next"] = nxt
    return render_template("login.html", providers=providers(), inapp=is_inapp(), error=request.args.get("e", ""))


@bp.route("/login/review", methods=["GET", "POST"])
def review_login():
    """결제사 심사 담당자용 아이디·비밀번호 로그인. 설정값이 없으면 없는 주소로 취급한다."""
    cfg = current_app.config
    if not providers()["review"]:
        return render_template("login.html", providers=providers(), inapp=is_inapp(), error="fail"), 404
    if request.method == "GET":
        return render_template("login_review.html", error=request.args.get("e", ""))
    since = datetime.utcnow() - timedelta(minutes=10)
    if Event.query.filter(Event.kind == "review_fail", Event.created_at > since).count() >= 5:
        return redirect(url_for("auth.review_login", e="too_many"))
    ok_id = hmac.compare_digest((request.form.get("id") or "").strip().encode(), cfg["REVIEW_ID"].encode())
    ok_pw = hmac.compare_digest((request.form.get("password") or "").encode(), cfg["REVIEW_PASSWORD"].encode())
    if not (ok_id and ok_pw):
        db.session.add(Event(kind="review_fail"))
        db.session.commit()
        return redirect(url_for("auth.review_login", e="fail"))
    return finish_login("review", cfg["REVIEW_ID"], name="심사용 계정")


@bp.route("/login/tester", methods=["POST"])
def tester_login():
    """관리자 시험용 계정 두 개: 1년권을 산 계정(paid), 안 산 계정(free). 누를 때마다 결제 상태를 그 값으로 맞춘다."""
    if not tester_ok():
        abort(404)
    kind = "paid" if request.form.get("kind") == "paid" else "free"
    now = datetime.utcnow()
    user = User.query.filter_by(provider="tester", provider_id=kind).first()
    if user is None:
        user = User(provider="tester", provider_id=kind, lang=get_lang(), consent_terms=True, consent_at=now,
                    name="관리자 시험 (1년권)" if kind == "paid" else "관리자 시험 (무료)")
        db.session.add(user)
        db.session.flush()
    p = user.profile or Profile(user=user)
    if kind == "paid":
        p.subscribed, p.product, p.paid_until = True, "yearly", now + timedelta(days=365)
    else:
        p.subscribed, p.product, p.paid_until = False, "", None
    db.session.add(p)
    return finish_login("tester", kind)


@bp.route("/logout")
def logout():
    tester = session.get("tester")
    session.clear()
    if tester:
        session["tester"] = True
        session.permanent = True
    return redirect(url_for("main.home"))


@bp.route("/welcome", methods=["GET", "POST"])
def welcome():
    """처음 가입한 사람에게 한 번만 보여 주는 동의 화면."""
    user = current_user()
    if user is None:
        return redirect(url_for("auth.login"))
    nxt = safe_next(request.values.get("next", ""))
    if user.consent_terms:
        return redirect(nxt or url_for("main.home"))
    error = ""
    if request.method == "POST":
        if request.form.get("terms") == "on":
            user.consent_terms = True
            user.consent_ad = request.form.get("ad") == "on"
            user.consent_at = datetime.utcnow()
            db.session.commit()
            return redirect(nxt or url_for("main.home"))
        error = t("wel.need")
    return render_template("welcome.html", next=nxt, error=error)


# ── 이메일 링크 ──────────────────────────────────────────────────────
def _send_login_mail(email, link):
    cfg = current_app.config
    html = (f'<div style="font-family:sans-serif;font-size:17px;line-height:1.6;color:#12263a">'
            f'<p>{t("mail.body")}</p>'
            f'<p><a href="{link}" style="display:inline-block;background:#0a6fd6;color:#fff;padding:14px 24px;'
            f'border-radius:12px;text-decoration:none;font-weight:700">{t("mail.btn")}</a></p>'
            f'<p style="color:#52667a;font-size:14px">{t("mail.ignore")}</p></div>')
    payload = json.dumps({"from": cfg["MAIL_FROM"], "to": [email], "subject": t("mail.subject"), "html": html}).encode()
    _http("https://api.resend.com/emails", data=payload,
          headers={"Authorization": "Bearer " + cfg["RESEND_API_KEY"], "Content-Type": "application/json"})


@bp.route("/auth/email", methods=["POST"])
def email_start():
    if not providers()["email"]:
        return redirect(url_for("auth.login"))
    email = (request.form.get("email") or "").strip().lower()
    if not EMAIL_RE.match(email) or len(email) > 200:
        return redirect(url_for("auth.login", e="bad_email"))
    since = datetime.utcnow() - timedelta(minutes=10)
    recent = LoginToken.query.filter(LoginToken.email == email, LoginToken.expires_at > since + timedelta(minutes=15)).count()
    if recent >= 3:
        return redirect(url_for("auth.login", e="too_many"))
    token = secrets.token_urlsafe(32)
    db.session.add(LoginToken(token=token, email=email, expires_at=datetime.utcnow() + timedelta(minutes=15),
                              next_url=safe_next(session.get("next", ""))))
    db.session.commit()
    link = current_app.config["SITE_URL"] + url_for("auth.email_verify", token=token)
    dev_link = ""
    if current_app.config["RESEND_API_KEY"]:
        try:
            _send_login_mail(email, link)
        except (urllib.error.URLError, ValueError) as e:
            current_app.logger.error("로그인 메일 보내기 실패: %s", e)
            return redirect(url_for("auth.login", e="fail"))
    else:
        dev_link = link   # 메일 열쇠가 없는 시험 환경에서만 화면에 보여 준다
    return render_template("login_sent.html", email=email, dev_link=dev_link)


@bp.route("/auth/email/verify")
def email_verify():
    row = db.session.get(LoginToken, request.args.get("token", ""))
    if row is None or row.used or row.expires_at < datetime.utcnow():
        return redirect(url_for("auth.login", e="bad_link"))
    row.used = True
    if row.next_url:
        session["next"] = row.next_url
    return finish_login("email", row.email, email=row.email)


# ── 카카오 ──────────────────────────────────────────────────────────
@bp.route("/auth/kakao")
def kakao_start():
    cfg = current_app.config
    if not cfg["KAKAO_CLIENT_ID"]:
        return redirect(url_for("auth.login"))
    session["oauth_state"] = secrets.token_urlsafe(16)
    q = urllib.parse.urlencode({"response_type": "code", "client_id": cfg["KAKAO_CLIENT_ID"],
                                "redirect_uri": _callback_url("auth.kakao_callback"), "state": session["oauth_state"]})
    return redirect("https://kauth.kakao.com/oauth/authorize?" + q)


@bp.route("/auth/kakao/callback")
def kakao_callback():
    cfg = current_app.config
    if not request.args.get("code") or request.args.get("state") != session.pop("oauth_state", None):
        return redirect(url_for("auth.login", e="fail"))
    try:
        data = {"grant_type": "authorization_code", "client_id": cfg["KAKAO_CLIENT_ID"],
                "redirect_uri": _callback_url("auth.kakao_callback"), "code": request.args["code"]}
        if cfg["KAKAO_CLIENT_SECRET"]:
            data["client_secret"] = cfg["KAKAO_CLIENT_SECRET"]
        tok = _http("https://kauth.kakao.com/oauth/token", data=data)
        me = _http("https://kapi.kakao.com/v2/user/me", headers={"Authorization": "Bearer " + tok["access_token"]})
        acct = me.get("kakao_account") or {}
        return finish_login("kakao", me["id"], email=acct.get("email", ""),
                            name=(acct.get("profile") or {}).get("nickname", ""))
    except (urllib.error.URLError, KeyError, ValueError) as e:
        current_app.logger.error("카카오 로그인 실패: %s", e)
        return redirect(url_for("auth.login", e="fail"))


# ── 구글 ────────────────────────────────────────────────────────────
@bp.route("/auth/google")
def google_start():
    cfg = current_app.config
    if not cfg["GOOGLE_CLIENT_ID"]:
        return redirect(url_for("auth.login"))
    session["oauth_state"] = secrets.token_urlsafe(16)
    q = urllib.parse.urlencode({"response_type": "code", "client_id": cfg["GOOGLE_CLIENT_ID"],
                                "redirect_uri": _callback_url("auth.google_callback"),
                                "scope": "openid email profile", "state": session["oauth_state"]})
    return redirect("https://accounts.google.com/o/oauth2/v2/auth?" + q)


@bp.route("/auth/google/callback")
def google_callback():
    cfg = current_app.config
    if not request.args.get("code") or request.args.get("state") != session.pop("oauth_state", None):
        return redirect(url_for("auth.login", e="fail"))
    try:
        tok = _http("https://oauth2.googleapis.com/token", data={
            "grant_type": "authorization_code", "client_id": cfg["GOOGLE_CLIENT_ID"],
            "client_secret": cfg["GOOGLE_CLIENT_SECRET"], "redirect_uri": _callback_url("auth.google_callback"),
            "code": request.args["code"]})
        me = _http("https://openidconnect.googleapis.com/v1/userinfo",
                   headers={"Authorization": "Bearer " + tok["access_token"]})
        return finish_login("google", me["sub"], email=me.get("email", ""), name=me.get("name", ""))
    except (urllib.error.URLError, KeyError, ValueError) as e:
        current_app.logger.error("구글 로그인 실패: %s", e)
        return redirect(url_for("auth.login", e="fail"))
