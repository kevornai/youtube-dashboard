from flask import Flask
from flask_sqlalchemy import SQLAlchemy

db = SQLAlchemy()


def _lock_tables():
    """Supabase 는 표를 인터넷 주소로도 열어 준다. 우리 서버만 읽고 쓰도록 그 길을 막는다."""
    if db.engine.dialect.name != "postgresql":
        return
    from sqlalchemy import text
    with db.engine.begin() as conn:
        names = conn.execute(text(
            "select tablename from pg_tables where schemaname = 'public' and not rowsecurity")).scalars().all()
        for name in names:
            conn.execute(text('alter table public."%s" enable row level security' % name.replace('"', "")))


def create_app(config):
    if not config.SECRET_KEY:
        raise RuntimeError("SECRET_KEY 가 없습니다. 배포 설정에 SECRET_KEY 를 넣어 주세요.")
    app = Flask(__name__, template_folder="../templates", static_folder="static")
    app.config.from_object(config)

    db.init_app(app)

    from . import auth, views
    app.register_blueprint(auth.bp)
    app.register_blueprint(views.bp)

    with app.app_context():
        from . import models  # noqa: F401  (표 등록)
        db.create_all()
        _lock_tables()

    return app
