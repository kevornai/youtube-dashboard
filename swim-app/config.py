import os

BASE_DIR = os.path.abspath(os.path.dirname(__file__))


def _load_env_file():
    """swim-app/.env 가 있으면 읽는다 (이 맥에서 시험할 때만 쓴다. 배포 때는 서버 설정값을 쓴다)."""
    path = os.path.join(BASE_DIR, ".env")
    if not os.path.exists(path):
        return
    for line in open(path, encoding="utf-8"):
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        v = v.split(" #", 1)[0]  # 값 뒤에 붙은 설명(# ...)은 버린다
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


_load_env_file()


ON_VERCEL = bool(os.environ.get("VERCEL"))


def _engine_options():
    opts = {"pool_pre_ping": True}
    if ON_VERCEL and os.environ.get("DATABASE_URL"):
        # 서버가 요청마다 켜졌다 꺼지므로 연결을 쌓아 두지 않는다
        from sqlalchemy.pool import NullPool
        opts["poolclass"] = NullPool
    return opts


def _db_url():
    url = os.environ.get("DATABASE_URL", "")
    if not url:
        # 서버(Vercel)에서는 프로젝트 폴더에 쓸 수 없어 임시 폴더를 쓴다. 임시라서 수시로 지워진다.
        # 실제 운영 전에 반드시 DATABASE_URL 을 넣어야 한다.
        folder = "/tmp" if ON_VERCEL else BASE_DIR
        return "sqlite:///" + os.path.join(folder, "swim.db")
    # 비밀번호에 @ : / # 같은 기호가 있어도 되도록 주소를 조각내서 다시 만든다
    import re
    from sqlalchemy.engine import URL
    m = re.match(r"^postgres(?:ql)?://([^:@]+):(.*)@([^:/@]+):(\d+)/([^?]+)", url)
    if not m:
        raise RuntimeError("DATABASE_URL 형식이 맞지 않습니다 (postgresql://사용자:비밀번호@주소:포트/이름)")
    user, password, host, port, name = m.groups()
    port = int(port)
    if ON_VERCEL and host.endswith("pooler.supabase.com"):
        port = 6543  # 요청마다 켜졌다 꺼지는 서버에는 '짧게 빌려 쓰는' 연결 방식이 맞다
    return URL.create("postgresql+psycopg2", username=user, password=password,
                      host=host, port=port, database=name).render_as_string(hide_password=False)


class Config:
    PRODUCTION = os.environ.get("SWIM_ENV") == "production"
    DEBUG = not PRODUCTION
    SECRET_KEY = os.environ.get("SECRET_KEY") or ("dev-only-change-me" if not PRODUCTION else None)
    SQLALCHEMY_DATABASE_URI = _db_url()
    SQLALCHEMY_ENGINE_OPTIONS = _engine_options()
    SESSION_COOKIE_HTTPONLY = True
    SESSION_COOKIE_SAMESITE = "Lax"
    SESSION_COOKIE_SECURE = PRODUCTION
    PERMANENT_SESSION_LIFETIME = 60 * 60 * 24 * 60  # 60일 동안 로그인 유지

    # 사이트 주소 (로그인 돌아오는 주소, 메일 속 링크에 쓴다)
    SITE_URL = os.environ.get("SITE_URL", "http://localhost:3100").rstrip("/")

    # 로그인·메일·관리자 열쇠 (값이 없으면 그 기능은 화면에서 숨는다)
    KAKAO_CLIENT_ID = os.environ.get("KAKAO_CLIENT_ID", "")
    KAKAO_CLIENT_SECRET = os.environ.get("KAKAO_CLIENT_SECRET", "")
    GOOGLE_CLIENT_ID = os.environ.get("GOOGLE_CLIENT_ID", "")
    GOOGLE_CLIENT_SECRET = os.environ.get("GOOGLE_CLIENT_SECRET", "")
    RESEND_API_KEY = os.environ.get("RESEND_API_KEY", "")
    MAIL_FROM = os.environ.get("MAIL_FROM", "스윔스킬 <hello@swimskill.app>")
    ADMIN_KEY = os.environ.get("SWIM_ADMIN_KEY", "")
    # 결제사 심사 담당자가 쓰는 계정. 둘 다 있어야 켜진다. 심사가 끝나면 지운다.
    REVIEW_ID = os.environ.get("REVIEW_ID", "")
    REVIEW_PASSWORD = os.environ.get("REVIEW_PASSWORD", "")
    # 관리자 시험용 로그인 버튼을 여는 열쇠. /login?t=열쇠 를 한 번 연 기기에서만 버튼이 보인다.
    TESTER_KEY = os.environ.get("TESTER_KEY", "")

    # 화면 아래에 법으로 표시해야 하는 사업자 정보
    BUSINESS = {
        "name": "린스튜디오",
        "owner": "신하린",
        "biz_no": "510-25-10269",
        "mail_order_no": "제 2026-수원장안-0828 호",
        "address": os.environ.get("BIZ_ADDRESS", "경기도 수원시 장안구 천천로22번길 34, 515동 2001호"),
        "email": os.environ.get("BIZ_EMAIL", ""),   # 아직 정하지 않음
        "phone": os.environ.get("BIZ_PHONE", ""),   # 아직 정하지 않음
    }
