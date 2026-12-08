from datetime import datetime

from . import db

# 화면에 보이는 이름 (키는 저장용, 오른쪽이 화면용)
STROKES = [
    ("free", "자유형"), ("back", "배영"), ("breast", "평영"),
    ("fly", "접영"), ("im", "개인혼영"), ("kick", "발차기"), ("pull", "팔 당기기"),
    ("drill", "자세 연습"), ("choice", "편한 영법"), ("mixed", "섞어서"),
]
STROKE_LABELS = dict(STROKES)

EFFORTS = [
    ("recovery", "아주 천천히"), ("easy", "편하게"), ("moderate", "보통"),
    ("hard", "힘들게"), ("allout", "전력으로"),
]
EFFORT_LABELS = dict(EFFORTS)

PARTS = [("warmup", "준비 운동"), ("main", "본 운동"), ("ending", "마무리")]
PART_LABELS = dict(PARTS)

POOL_LENGTHS = ["25m", "50m", "기타"]


class User(db.Model):
    """가입한 사람. 카카오·구글·이메일 링크 중 하나로 들어온다."""
    id = db.Column(db.Integer, primary_key=True)
    provider = db.Column(db.String(16), nullable=False)          # kakao | google | email
    provider_id = db.Column(db.String(120), nullable=False)      # 그 서비스에서의 고유 번호(이메일 로그인은 이메일)
    email = db.Column(db.String(200), index=True)
    name = db.Column(db.String(80), default="")
    lang = db.Column(db.String(8), default="ko")
    src = db.Column(db.String(60), default="")                   # 어느 채널에서 왔는지(처음 들어온 링크의 꼬리표)
    consent_terms = db.Column(db.Boolean, default=False)         # (필수) 약관·개인정보
    consent_ad = db.Column(db.Boolean, default=False)            # (선택) 소식·할인 안내
    consent_at = db.Column(db.DateTime)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    profile = db.relationship("Profile", backref="user", uselist=False, cascade="all, delete-orphan")
    __table_args__ = (db.UniqueConstraint("provider", "provider_id"),)


class LoginToken(db.Model):
    """이메일로 보내는 한 번짜리 로그인 링크."""
    token = db.Column(db.String(64), primary_key=True)
    email = db.Column(db.String(200), nullable=False)
    expires_at = db.Column(db.DateTime, nullable=False)
    used = db.Column(db.Boolean, default=False)
    consent_ad = db.Column(db.Boolean, default=False)
    next_url = db.Column(db.String(200), default="")


class Profile(db.Model):
    """한 사람의 진단 결과와 이용 상태."""
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id"), nullable=False, unique=True)
    # 진단 5문항
    distance = db.Column(db.String(8), default="")
    per_week = db.Column(db.Integer, default=3)
    cls = db.Column(db.String(12), default="")
    goal = db.Column(db.String(12), default="")
    pain = db.Column(db.String(12), default="none")
    level = db.Column(db.String(4), default="")                  # L1 | L2 | L3, 비어 있으면 진단 전
    pool_length = db.Column(db.String(24), default="25m")
    # 이용 상태
    subscribed = db.Column(db.Boolean, default=False)
    product = db.Column(db.String(16), default="")
    paid_until = db.Column(db.DateTime)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    @property
    def diagnosed(self):
        return bool(self.level)


class Completion(db.Model):
    """4주 플랜에서 끝낸 회차 (도장 한 칸)."""
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id"), nullable=False, index=True)
    level = db.Column(db.String(4), nullable=False)
    week = db.Column(db.Integer, nullable=False)
    session = db.Column(db.Integer, nullable=False)
    done_at = db.Column(db.DateTime, default=datetime.utcnow)
    __table_args__ = (db.UniqueConstraint("user_id", "level", "week", "session"),)


class Event(db.Model):
    """어디서 온 사람이 어디까지 갔는지 세는 기록 (방문 → 진단 → 가입 → 결제 누름 → 결제)."""
    id = db.Column(db.Integer, primary_key=True)
    kind = db.Column(db.String(20), nullable=False, index=True)   # visit | diag_done | signup | pay_click | paid
    src = db.Column(db.String(60), default="", index=True)
    anon = db.Column(db.String(32), default="")                   # 로그인 전 방문자 구분용 임의 값
    user_id = db.Column(db.Integer)
    detail = db.Column(db.String(60), default="")                 # 레벨, 상품 이름 등
    created_at = db.Column(db.DateTime, default=datetime.utcnow, index=True)


class Workout(db.Model):
    """운동 하나 — 세트 묶음(SetGroup)들을 가진다."""
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id"), nullable=False, index=True)
    title = db.Column(db.String(160), nullable=False)
    notes = db.Column(db.Text, default="")
    pool_length = db.Column(db.String(24), default="25m")
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    set_groups = db.relationship(
        "SetGroup", backref="workout", cascade="all, delete-orphan",
        order_by="SetGroup.position",
    )

    @property
    def sets(self):
        """호환: 모든 그룹의 모든 세트 평탄화."""
        return [s for g in self.set_groups for s in g.sets]

    @property
    def total_distance(self):
        return sum(s.distance * s.reps for s in self.sets if s.distance)

    @property
    def total_time_seconds(self):
        return sum((s.swim_seconds + s.rest_seconds) * s.reps for s in self.sets)

    @property
    def set_count(self):
        return len(self.sets)


class SetGroup(db.Model):
    """세트 묶음 — 이름/구분 + 여러 세트 + 묶음 뒤 휴식."""
    id = db.Column(db.Integer, primary_key=True)
    workout_id = db.Column(db.Integer, db.ForeignKey("workout.id"), nullable=False)
    position = db.Column(db.Integer, default=0)
    part = db.Column(db.String(16), default="main")
    name = db.Column(db.String(80), default="본 운동")
    rest_between_sets_seconds = db.Column(db.Integer, default=0)
    sets = db.relationship(
        "Set", backref="group", cascade="all, delete-orphan",
        order_by="Set.position",
    )

    @property
    def part_label(self):
        return PART_LABELS.get(self.part, self.part)

    @property
    def distance(self):
        return sum(s.distance * s.reps for s in self.sets)


class Set(db.Model):
    """세트 — 영법/강도/횟수/거리/출발 간격/목표 시간."""
    id = db.Column(db.Integer, primary_key=True)
    set_group_id = db.Column(db.Integer, db.ForeignKey("set_group.id"), nullable=False)
    position = db.Column(db.Integer, default=0)
    reps = db.Column(db.Integer, default=1)
    distance = db.Column(db.Integer, default=100)
    stroke = db.Column(db.String(16), default="free")
    effort = db.Column(db.String(16), default="moderate")
    swim_seconds = db.Column(db.Integer, default=0)
    rest_seconds = db.Column(db.Integer, default=0)
    interval_seconds = db.Column(db.Integer, default=0)   # leave-every
    goal_time_seconds = db.Column(db.Integer, default=0)   # rep goal time
    notes = db.Column(db.Text, default="")

    @property
    def stroke_label(self):
        return STROKE_LABELS.get(self.stroke, self.stroke)

    @property
    def effort_label(self):
        return EFFORT_LABELS.get(self.effort, self.effort)

    @property
    def part_label(self):
        return self.group.part_label if self.group else ""


class SwimLog(db.Model):
    """완료된 수영(요약). 스플릿은 RepResult로."""
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id"), nullable=False, index=True)
    workout_id = db.Column(db.Integer, db.ForeignKey("workout.id"), nullable=True)
    date = db.Column(db.DateTime, default=datetime.utcnow)
    distance = db.Column(db.Integer, default=0)
    duration_seconds = db.Column(db.Integer, default=0)
    pool_length = db.Column(db.String(24), default="25m")
    avg_hr = db.Column(db.Integer, default=0)
    notes = db.Column(db.Text, default="")
    reps = db.relationship("RepResult", backref="log", cascade="all, delete-orphan")
    rows = db.relationship("RecordRow", backref="log", cascade="all, delete-orphan", order_by="RecordRow.position")


class RepResult(db.Model):
    """한 번(한 바퀴)씩의 기록."""
    id = db.Column(db.Integer, primary_key=True)
    log_id = db.Column(db.Integer, db.ForeignKey("swim_log.id"), nullable=False)
    position = db.Column(db.Integer, default=0)
    distance = db.Column(db.Integer, default=0)
    stroke = db.Column(db.String(16), default="free")
    split_seconds = db.Column(db.Integer, default=0)
    goal_seconds = db.Column(db.Integer, default=0)
    hr = db.Column(db.Integer, default=0)

    @property
    def stroke_label(self):
        return STROKE_LABELS.get(self.stroke, self.stroke)


class RecordRow(db.Model):
    """수영 기록의 한 줄: 어떤 드릴을 얼마나 했고 어땠는지."""
    id = db.Column(db.Integer, primary_key=True)
    log_id = db.Column(db.Integer, db.ForeignKey("swim_log.id"), nullable=False, index=True)
    position = db.Column(db.Integer, default=0)
    drill = db.Column(db.String(16), nullable=False)             # app/drills.py 의 드릴 이름
    amount = db.Column(db.Integer, default=0)                    # 한 세트의 거리(m) 또는 횟수
    unit = db.Column(db.String(8), default="m")                  # m | count
    sets = db.Column(db.Integer, default=1)
    rest = db.Column(db.Integer, default=0)                      # 세트 사이 쉬는 초
    score = db.Column(db.Integer)                                # 2 여유 있었다 | 1 딱 맞았다 | 0 다 못 했다 | 비어 있으면 안 물음


class SessionRecord(db.Model):
    """프로그램의 훈련 한 번을 기록한 것. 같은 주차를 다시 하면 attempt 가 올라간다."""
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id"), nullable=False, index=True)
    level = db.Column(db.String(4), nullable=False)
    week = db.Column(db.Integer, nullable=False)
    session = db.Column(db.Integer, nullable=False)
    attempt = db.Column(db.Integer, nullable=False, default=1)
    total = db.Column(db.Integer, default=0)                     # 점수 합
    rows = db.Column(db.Integer, default=0)                      # 점수를 받은 줄 수
    log_id = db.Column(db.Integer)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    __table_args__ = (db.UniqueConstraint("user_id", "level", "week", "session", "attempt"),)


class WeekUnlock(db.Model):
    """광고를 보고 따로 연 주차. (전체 이용권이 없어도 이 주차는 열린다)"""
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("user.id"), nullable=False, index=True)
    level = db.Column(db.String(4), nullable=False)
    week = db.Column(db.Integer, nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    __table_args__ = (db.UniqueConstraint("user_id", "level", "week"),)
