-- 유튜브 대시보드 데이터베이스 구조
-- Supabase → SQL Editor 에 전체를 붙여넣고 Run 한 번 누르면 됩니다. (여러 번 실행해도 안전)

-- 채널
create table if not exists channels (
  id          text primary key,            -- 유튜브 채널 ID
  name        text not null,
  color       text,
  created_at  timestamptz not null default now()
);

-- 채널별 일 수익
create table if not exists channel_daily (
  channel_id  text not null references channels(id) on delete cascade,
  date        date not null,
  revenue_krw integer not null default 0,
  views       bigint,
  primary key (channel_id, date)
);

-- 영상 (누적 성적 + 업로드 후 날짜별 수익)
create table if not exists videos (
  id            text primary key,          -- 유튜브 영상 ID
  channel_id    text not null references channels(id) on delete cascade,
  title         text not null,
  published_on  date,
  format        text check (format in ('short', 'long')),
  views         bigint not null default 0,
  revenue_krw   integer not null default 0,
  impressions   bigint,                    -- 썸네일 노출수 (최근 기간만)
  ctr_pct       numeric(5,2),              -- 썸네일 클릭률
  daily_revenue integer[],                 -- [업로드 당일, 1일 뒤, 2일 뒤, ...] 최대 35일
  updated_at    timestamptz not null default now()
);
create index if not exists videos_channel_idx on videos (channel_id, published_on desc);

-- 노션 대본
create table if not exists scripts (
  id               text primary key,       -- 노션 페이지 ID
  source           text not null,          -- 예: 스윔스킬 롱, 단축키
  channel          text,
  title            text not null,
  notion_url       text,
  status           jsonb not null default '{}',  -- 제작/업로드 상태
  body_md          text,                   -- 대본 전문
  notion_edited_at timestamptz,
  backed_up_at     timestamptz
);
create index if not exists scripts_source_idx on scripts (source, notion_edited_at desc);

-- 대본 ↔ 영상 연결 (자동 매칭 또는 직접 지정)
create table if not exists script_video (
  script_id  text primary key references scripts(id) on delete cascade,
  video_id   text not null references videos(id) on delete cascade,
  matched_by text not null default 'auto' check (matched_by in ('auto', 'manual')),
  created_at timestamptz not null default now()
);

-- 대본별 AI 평가 / 개선 제안 (돌릴 때마다 한 줄씩 쌓임)
create table if not exists script_reviews (
  id         bigint generated always as identity primary key,
  script_id  text not null references scripts(id) on delete cascade,
  created_at timestamptz not null default now(),
  model      text,
  review     jsonb not null,
  cost_krw   integer
);
create index if not exists script_reviews_script_idx on script_reviews (script_id, created_at desc);

-- AI 코치 분석 기록
create table if not exists coach_runs (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  model      text,
  advice     jsonb not null,
  basis      jsonb,
  usage      jsonb,
  cost_krw   integer
);

-- 설정 (월 목표 등)
create table if not exists settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

-- 보안: 모든 표에 행 수준 보안을 켜고 공개 규칙은 만들지 않음
-- → 대시보드 서버(비밀 키)만 읽고 쓸 수 있고, 주소를 아는 외부인은 아무것도 못 봄
alter table channels       enable row level security;
alter table channel_daily  enable row level security;
alter table videos         enable row level security;
alter table scripts        enable row level security;
alter table script_video   enable row level security;
alter table script_reviews enable row level security;
alter table coach_runs     enable row level security;
alter table settings       enable row level security;

-- 권한: 대시보드 서버(비밀 키 = service_role)만 표를 읽고 쓸 수 있게 함
-- 공개용 역할(anon, authenticated)에는 아무 권한도 주지 않음
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
