// 유튜브 대시보드 서버
// 내 컴퓨터: npm start → http://localhost:3000   /   인터넷: Vercel이 api/index.js 를 통해 같은 코드를 실행
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const WEB = path.join(ROOT, 'web'); // 브라우저에 보내는 화면 파일
const DATA = path.join(ROOT, 'data');
const PORT = Number(process.env.PORT || 3000);
const ON_VERCEL = !!process.env.VERCEL;
// 접속한 주소 그대로를 서버 주소로 씀 (localhost 든 vercel 주소든)
const originOf = (req) => process.env.PUBLIC_URL || `${req.headers['x-forwarded-proto'] || 'http'}://${req.headers['x-forwarded-host'] || req.headers.host || 'localhost:' + PORT}`;

/* ---------- 설정 (.env) ---------- */
function loadEnv() {
  const f = path.join(ROOT, '.env');
  if (!fs.existsSync(f)) return;
  for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
loadEnv();
const GOOGLE_ID = process.env.GOOGLE_CLIENT_ID;
const GOOGLE_SECRET = process.env.GOOGLE_CLIENT_SECRET;
const NOTION_TOKEN = process.env.NOTION_TOKEN;
const db = require('./db');
const analysis = require('./analysis'); // 조회수 분석 (코드로만 집계) // Supabase (설정돼 있으면 여기에 저장하고, 없으면 예전처럼 파일에 저장)
const NOTION_SOURCES = JSON.parse(fs.readFileSync(path.join(ROOT, 'notion-sources.json'), 'utf8'));

if (!ON_VERCEL) fs.mkdirSync(DATA, { recursive: true });
// 작은 상태값 저장소: Supabase가 있으면 거기에(어디서 실행해도 같은 값), 없으면 data/ 폴더 파일에
const readJSON = async (f, d) => {
  if (db.enabled()) return (await db.getSetting('file:' + f)) ?? d;
  try { return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')); } catch { return d; }
};
const writeJSON = async (f, v) => {
  if (db.enabled()) return db.setSetting('file:' + f, v);
  fs.writeFileSync(path.join(DATA, f), JSON.stringify(v, null, 2));
};

/* ---------- 공통 ---------- */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ymd = (d) => d.toISOString().slice(0, 10);
function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
function redirect(res, to) { res.writeHead(302, { Location: to }); res.end(); }
async function readBody(req) {
  if (req.body !== undefined) return typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}; // Vercel이 미리 읽어둔 경우
  let s = ''; for await (const c of req) s += c; return s ? JSON.parse(s) : {};
}

/* ---------- 로그인 (DASHBOARD_PASSWORD) ----------
 * 비밀번호가 맞으면 서명된 쿠키를 30일간 발급. 서버에 세션을 저장하지 않아서 어디서 실행해도 동작.
 */
const PASSWORD = process.env.DASHBOARD_PASSWORD || '';
const SESSION_KEY = crypto.createHash('sha256').update(`dash|${PASSWORD}|${process.env.SUPABASE_SERVICE_KEY || ''}`).digest();
const signSession = (exp) => `${exp}.${crypto.createHmac('sha256', SESSION_KEY).update(String(exp)).digest('hex')}`;
function loggedIn(req) {
  const m = (req.headers.cookie || '').match(/(?:^|;\s*)dash=([^;]+)/);
  if (!m) return false;
  const [exp, sig] = m[1].split('.');
  const good = signSession(exp).split('.')[1];
  return !!sig && sig.length === good.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good)) && Number(exp) > Date.now();
}
const samePassword = (x) => {
  const a = crypto.createHash('sha256').update(String(x || '')).digest(), b = crypto.createHash('sha256').update(PASSWORD).digest();
  return crypto.timingSafeEqual(a, b);
};
const sessionCookie = (req, value, maxAge) => `dash=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${originOf(req).startsWith('https') ? '; Secure' : ''}`;
const LOGIN_PAGE = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>로그인</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f6f7f9;font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo",sans-serif;color:#16181d}
@media(prefers-color-scheme:dark){body{background:#0f1115;color:#e8eaed}form{background:#171a20!important;border-color:#262a33!important}input{background:#0f1115!important;color:#e8eaed!important;border-color:#262a33!important}}
form{background:#fff;border:1px solid #e6e8ec;border-radius:14px;padding:28px;width:min(320px,calc(100vw - 32px));box-sizing:border-box}h1{font-size:18px;margin:0 0 16px}
input{width:100%;box-sizing:border-box;padding:12px;border:1px solid #e6e8ec;border-radius:8px;font-size:16px}button{width:100%;margin-top:12px;padding:12px;border:0;border-radius:8px;background:#ff3b3b;color:#fff;font-size:15px;font-weight:600}
p{color:#ff3b3b;font-size:13px;min-height:18px;margin:10px 0 0}</style></head>
<body><form id="f"><h1>▶ 크리에이터 대시보드</h1><input type="password" id="pw" placeholder="비밀번호" autocomplete="current-password" autofocus required><button>로그인</button><p id="e"></p></form>
<script>f.onsubmit=async(ev)=>{ev.preventDefault();e.textContent='';const r=await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:pw.value})});
if(r.ok)location.href='/';else e.textContent=(await r.json()).error||'로그인 실패'}</script></body></html>`;

const publicPage = (title, body) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
<style>body{margin:0;background:#f6f7f9;color:#16181d;font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo",sans-serif;line-height:1.7}main{max-width:680px;margin:0 auto;padding:40px 20px 80px}h1{font-size:24px}h2{font-size:16px;margin-top:28px}a{color:#2563eb}footer{margin-top:40px;font-size:13px;color:#6b7280}
@media(prefers-color-scheme:dark){body{background:#0f1115;color:#e8eaed}a{color:#93c5fd}footer{color:#9aa0a6}}</style></head><body><main>${body}<footer><a href="/about">소개</a> · <a href="/privacy">개인정보처리방침</a> · <a href="/login">로그인</a></footer></main></body></html>`;
const PUBLIC_PAGES = {
  '/about': publicPage('크리에이터 대시보드', `<h1>▶ 크리에이터 대시보드</h1>
<p>유튜브 채널 운영자가 자신의 채널 수익과 영상 성적을 한 화면에서 보기 위해 만든 개인용 대시보드입니다.</p>
<h2>하는 일</h2>
<ul><li>연결한 유튜브 채널의 일별 수익과 영상별 조회수·수익을 불러와 보여줍니다.</li><li>영상 성적을 유형별로 집계해 보여줍니다.</li><li>대본 초안 작성과 관리를 돕습니다.</li></ul>
<h2>누가 쓰나</h2>
<p>이 대시보드는 운영자 본인만 사용합니다. 비밀번호로 보호되어 있으며 일반에 공개된 서비스가 아닙니다.</p>
<h2>구글 계정 연결</h2>
<p>운영자가 자신의 유튜브 채널을 연결할 때 구글 로그인을 사용합니다. 요청하는 권한은 유튜브 채널 정보와 분석·수익 보고서의 <b>읽기 전용</b> 권한입니다. 영상을 올리거나 고치거나 지우는 권한은 요청하지 않습니다.</p>`),
  '/privacy': publicPage('개인정보처리방침 - 크리에이터 대시보드', `<h1>개인정보처리방침</h1>
<p>크리에이터 대시보드(이하 "대시보드")는 운영자 본인이 자신의 유튜브 채널을 관리하기 위해 쓰는 개인용 도구입니다. 아래는 대시보드가 다루는 정보에 대한 설명입니다.</p>
<h2>1. 수집하는 정보</h2>
<ul><li>구글 로그인으로 연결한 유튜브 채널의 이름과 채널 ID</li><li>그 채널의 영상 제목, 업로드일, 조회수, 예상 수익, 평균 시청 비율, 썸네일 노출수와 클릭률</li><li>채널을 계속 조회하기 위한 구글 인증 토큰</li></ul>
<p>시청자 개인의 정보, 댓글 작성자 정보, 연락처, 결제 정보는 수집하지 않습니다.</p>
<h2>2. 사용 목적</h2>
<p>수집한 정보는 운영자 본인에게 채널 수익과 영상 성적을 보여주고 분석하는 데에만 사용합니다.</p>
<h2>3. 구글 사용자 데이터의 이용</h2>
<p>대시보드는 YouTube Data API와 YouTube Analytics API를 읽기 전용으로 사용합니다. 구글 API로 받은 정보의 이용과 다른 앱으로의 전달은 <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noopener">Google API 서비스 사용자 데이터 정책</a>(제한적 사용 요건 포함)을 따릅니다. 이 정보를 광고에 쓰거나 판매하지 않습니다.</p>
<h2>4. 보관과 제3자 제공</h2>
<ul><li>정보는 운영자가 관리하는 데이터베이스(Supabase)와 호스팅 서버(Vercel)에 보관합니다.</li><li>대본 작성과 분석 기능을 쓸 때 영상 제목과 성적 수치가 AI 서비스(Anthropic)로 전송되어 처리됩니다.</li><li>그 밖의 제3자에게 제공하거나 판매하지 않습니다.</li></ul>
<h2>5. 삭제와 연결 해제</h2>
<p>운영자는 대시보드에서 채널 연결을 해제할 수 있고, <a href="https://myaccount.google.com/permissions" target="_blank" rel="noopener">구글 계정의 권한 설정</a>에서 언제든지 접근 권한을 철회할 수 있습니다. 보관된 정보는 운영자가 데이터베이스에서 삭제할 수 있습니다.</p>
<h2>6. 문의</h2>
<p>이 방침에 대한 문의는 구글 로그인 동의 화면에 표시된 개발자 연락처로 보내주세요.</p>
<p>시행일: 2026년 11월 27일</p>`),
};

/* ================= YouTube ================= */
const SCOPES = [
  'https://www.googleapis.com/auth/youtube.readonly',
  'https://www.googleapis.com/auth/yt-analytics.readonly',
  'https://www.googleapis.com/auth/yt-analytics-monetary.readonly',
].join(' ');
const redirectUri = (req) => `${originOf(req)}/auth/google/callback`;

async function gfetch(url, token) {
  const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message || JSON.stringify(j));
  return j;
}
async function accessToken(refresh) {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: GOOGLE_ID, client_secret: GOOGLE_SECRET, refresh_token: refresh, grant_type: 'refresh_token' }),
  });
  const j = await r.json();
  if (!j.access_token) throw new Error('토큰 갱신 실패 - 채널을 다시 연결하세요 (' + (j.error_description || j.error) + ')');
  return j.access_token;
}

// 공개 데이터 조회용 토큰: 연결된 채널 중 아직 살아 있는 것 하나를 씀
async function anyToken() {
  const list = await readJSON('youtube-tokens.json', []);
  if (!list.length) throw new Error('유튜브 채널을 먼저 하나 이상 연결하세요 (수익 화면의 "YouTube 연결")');
  let last;
  for (const c of list) { try { return await accessToken(c.refresh_token); } catch (e) { last = e; } }
  throw last;
}
// 채널 파인더의 채널 분류 (가장 싼 모델로 40개씩). askClaude 는 아래에서 정의되지만 호출 시점에는 준비돼 있음
async function classifyChannels(items, categories) {
  if (!aiConfigured()) return { map: {}, krw: 0 };
  const out = await askClaude({
    model: HAIKU, effort: 'low', schema: ChannelCatSchema,
    system: `유튜브 채널을 분류한다. 채널마다 아래 목록에서 정확히 하나를 고른다. 목록에 없는 말은 쓰지 않는다.\n\n분류: ${categories.join(' / ')}\n\n기준: "썰·사연·이슈"=사연 읽기·커뮤니티 글·시사 이슈 요약, "밈·유머"=웃긴 영상·밈·예능 클립, "영화·드라마"=영화·드라마·애니 장면과 리뷰, "자극·동기부여"=명언·자기계발·동기부여, "정보·지식"=상식·과학·역사·생활 정보, "음악·플리"=노래·플레이리스트·커버, "아이돌·연예"=아이돌·연예인 팬 영상과 연예 소식, "리뷰·IT·제품"=제품·전자기기·자동차 리뷰, "정식·공식"=방송사·언론사·기업·구단 등의 공식 채널, 어디에도 맞지 않으면 "기타". 판단은 채널명과 영상 제목으로 한다. id는 받은 그대로 돌려준다.`,
    user: JSON.stringify(items),
  });
  await db.logAi('finder_category', out, { count: items.length }).catch(() => {});
  return { map: Object.fromEntries(out.data.items.map((i) => [i.id, i.category])), krw: out.cost?.krw || 0 };
}
/* 채널이 추가·해제돼도 모든 기능이 같은 목록을 보도록, "지금 연결된 채널"과 그에 딸린 노션 대본 묶음을 여기 한 곳에서 정함 */
const connectedChannels = async () => (await readJSON('youtube-tokens.json', [])).map(({ channelId, title }) => ({ channelId, title }));
// 노션 대본 묶음 ↔ 유튜브 채널: 묶음 이름이 채널 이름으로 시작하면 그 채널의 것 (예: "스윔스킬 쇼츠" → "스윔스킬")
const channelOfSource = (name, chans) => chans.find((c) => name.startsWith(c.title)) || null;
async function activeSources() {
  const chans = await connectedChannels();
  const on = NOTION_SOURCES.filter((x) => channelOfSource(x.name, chans));
  return on.length ? on : NOTION_SOURCES; // 연결된 채널이 하나도 없으면(로컬 테스트 등) 전부 보여줌
}
const finder = require('./finder')({ db, gfetch, getToken: anyToken, classify: classifyChannels, getChannels: connectedChannels });
const comments = require('./comments')({ db, readJSON, writeJSON, getChannels: connectedChannels, askClaude: (o) => askClaude(o), cheapModel: 'claude-haiku-5-5' });

async function oauthCallback(code, REDIRECT_URI) {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: GOOGLE_ID, client_secret: GOOGLE_SECRET, redirect_uri: REDIRECT_URI, grant_type: 'authorization_code' }),
  });
  const tok = await r.json();
  if (!tok.access_token) throw new Error(tok.error_description || tok.error || '토큰 발급 실패');
  const ch = await gfetch('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', tok.access_token);
  const item = ch.items?.[0];
  if (!item) throw new Error('이 계정에 유튜브 채널이 없습니다');
  const list = await readJSON('youtube-tokens.json', []);
  const prev = list.find((c) => c.channelId === item.id);
  const entry = { channelId: item.id, title: item.snippet.title, refresh_token: tok.refresh_token || prev?.refresh_token };
  if (!entry.refresh_token) throw new Error('refresh token이 없습니다. 구글 계정 설정에서 앱 권한을 삭제한 뒤 다시 연결하세요');
  await writeJSON('youtube-tokens.json', [...list.filter((c) => c.channelId !== item.id), entry]);
  return entry;
}

async function syncChannel(c, days) {
  const token = await accessToken(c.refresh_token);
  const end = new Date(), start = new Date(Date.now() - days * 864e5);
  const report = (q) => gfetch('https://youtubeanalytics.googleapis.com/v2/reports?' + new URLSearchParams({ ids: 'channel==MINE', currency: 'KRW', ...q }), token);

  // 아래 4가지는 서로 독립이라 동시에 요청
  const [daily, { vrows, meta }, long, reach, vstats] = await Promise.all([
    // 일별 수익
    report({ startDate: ymd(start), endDate: ymd(end), metrics: 'estimatedRevenue,views', dimensions: 'day', sort: 'day' }),
    // 영상별 실적 (누적) + 제목/업로드일
    (async () => {
      const vids = await report({ startDate: '2005-01-01', endDate: ymd(end), metrics: 'views,estimatedRevenue', dimensions: 'video', sort: '-views', maxResults: '200' });
      const vrows = vids.rows || [];
      const meta = {};
      const chunks = [];
      for (let i = 0; i < vrows.length; i += 50) chunks.push(vrows.slice(i, i + 50).map((r) => r[0]).join(','));
      const res = await Promise.all(chunks.map((ids) => gfetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${ids}`, token)));
      for (const j of res) for (const v of j.items || []) meta[v.id] = v.snippet;
      return { vrows, meta };
    })(),
    // 롱폼 구분
    report({ startDate: '2005-01-01', endDate: ymd(end), metrics: 'views', dimensions: 'video', filters: 'creatorContentType==videoOnDemand', sort: '-views', maxResults: '200' }),
    // 썸네일 노출/클릭률 (Reporting API) - 실패해도 나머지는 진행
    syncReach(c, token).catch((e) => ({ videos: {}, status: { error: e.message } })),
    // 영상별 평균 시청 비율·시청 시간·반응 (조회수 분석용). 실패해도 나머지는 진행
    report({ startDate: '2005-01-01', endDate: ymd(end), metrics: 'views,averageViewPercentage,averageViewDuration,likes,comments,shares,subscribersGained', dimensions: 'video', sort: '-views', maxResults: '200' }).catch((e) => (console.warn('유지율 받기 실패:', e.message), null)),
  ]);
  if (vstats?.rows) await writeJSON(`vstats-${c.channelId}.json`, Object.fromEntries(vstats.rows.map(([id, , pct, sec, likes, comments, shares, subs]) => [id, { avgViewPct: Math.round(pct * 10) / 10, avgViewSec: sec, likes, comments, shares, subs }])));

  let rows = (daily.rows || []).map(([date, revenue, views]) => ({ date, channelId: c.channelId, revenue: Math.round(revenue), views }));
  // 수익 데이터는 2~3일 늦게 들어옴 → 끝부분의 0원 날짜는 '아직 집계 안 됨'으로 보고 제외
  while (rows.length && rows[rows.length - 1].revenue === 0) rows.pop();
  const longIds = new Set((long.rows || []).map((r) => r[0]));

  // 수익 밴드 계산용: 최근 100일 안에 올린 영상의 "업로드 후 날짜별 수익" (최대 35일치)
  // 영상마다 요청이 1번씩 필요해서, 업로드 후 37일이 지나 더 안 바뀌는 것은 저장해두고 다시 받지 않음
  const dataThrough = rows.length ? rows[rows.length - 1].date : null;
  const curves = dataThrough ? await syncCurves(c, report, vrows.map((r) => r[0]), meta, dataThrough, longIds) : {};

  const videos = vrows.map(([id, views, revenue]) => {
    const r = reach.videos[id];
    return {
      id: 'yt:' + id, youtubeId: id, channelId: c.channelId,
      title: meta[id]?.title || id, date: (meta[id]?.publishedAt || '').slice(0, 10),
      curve: curves[id] || null, // [업로드 당일 수익, 1일 뒤, 2일 뒤, ...]
      views, revenue: Math.round(revenue),
      type: longIds.has(id) ? 'long' : 'short',
      impressions: r ? Math.round(r[0]) : null,
      ctr: r && r[0] ? (r[1] / r[0]) * 100 : null,
    };
  });
  return { daily: rows, videos, reach: { channelId: c.channelId, ...reach.status } };
}

const CURVE_DAYS = 35;
const CURVE_MIN_SAMPLE = 30; // 형식별로 최소 이만큼은 표본으로 확보 (최근 업로드가 적으면 더 예전 영상까지)
async function syncCurves(c, report, ids, meta, dataThrough, longIds) {
  const file = `curves-${c.channelId}.json`;
  const cache = await readJSON(file, {});
  const day = (s) => new Date(s + 'T00:00:00Z');
  // 표본 = 최근 100일 업로드 전부 + 형식별 가장 최근 30개
  const upOf = (id) => (meta[id]?.publishedAt || '').slice(0, 10);
  const recentN = new Set();
  for (const isLong of [true, false]) {
    ids.filter((id) => upOf(id) && upOf(id) <= dataThrough && longIds.has(id) === isLong)
      .sort((x, y) => upOf(y).localeCompare(upOf(x))).slice(0, CURVE_MIN_SAMPLE).forEach((id) => recentN.add(id));
  }
  const todo = ids.filter((id) => {
    const up = upOf(id);
    if (!up || up > dataThrough) return false;
    if ((day(dataThrough) - day(up)) / 864e5 > 100 && !recentN.has(id)) return false;
    if (!cache[id]?.views) return true; // 조회수 곡선이 아직 없는 예전 저장분은 한 번 다시 받음
    return !(cache[id]?.final) && cache[id]?.through !== dataThrough;
  });
  // 영상 하나가 실패해도(구글 쪽 일시 오류) 채널 전체 동기화는 계속함. 못 받은 영상은 다음 동기화 때 다시 시도
  for (let i = 0; i < todo.length; i += 5) {
    await Promise.all(todo.slice(i, i + 5).map(async (id) => { try {
      const up = (meta[id].publishedAt || '').slice(0, 10);
      const last = ymd(new Date(Math.min(day(up).getTime() + (CURVE_DAYS - 1) * 864e5, day(dataThrough).getTime())));
      const j = await report({ startDate: up, endDate: last, metrics: 'estimatedRevenue,views', dimensions: 'day', filters: `video==${id}`, sort: 'day' });
      const by = Object.fromEntries((j.rows || []).map(([d, r]) => [d, r])), byV = Object.fromEntries((j.rows || []).map(([d, , v]) => [d, v]));
      const n = Math.round((day(last) - day(up)) / 864e5) + 1;
      const days = Array.from({ length: n }, (_, k) => Math.round(by[ymd(new Date(day(up).getTime() + k * 864e5))] || 0));
      const views = Array.from({ length: n }, (_, k) => byV[ymd(new Date(day(up).getTime() + k * 864e5))] || 0);
      cache[id] = { views, through: dataThrough, final: n >= CURVE_DAYS && (day(dataThrough) - day(up)) / 864e5 >= CURVE_DAYS + 2, days };
    } catch (e) { console.warn(`곡선 받기 실패 ${id}: ${e.message}`); } }));
  }
  await writeJSON(file, cache);
  return Object.fromEntries(Object.entries(cache).map(([id, v]) => [id, v.days]));
}

/* ---------- 썸네일 노출 클릭률: YouTube Reporting API ----------
 * 채널마다 'channel_reach_basic_a1' 보고서 작업을 한 번 만들어두면
 * 유튜브가 매일 보고서를 생성함 (첫 보고서까지 최대 1~2일)
 */
const REACH_TYPE = 'channel_reach_basic_a1';
async function syncReach(c, token) {
  const H = { Authorization: `Bearer ${token}` };
  const jobs = await readJSON('reach-jobs.json', {});
  if (!jobs[c.channelId]) {
    const list = await (await fetch('https://youtubereporting.googleapis.com/v1/jobs', { headers: H })).json();
    if (list.error) throw new Error(list.error.message);
    let job = (list.jobs || []).find((j) => j.reportTypeId === REACH_TYPE);
    if (!job) {
      job = await (await fetch('https://youtubereporting.googleapis.com/v1/jobs', {
        method: 'POST', headers: { ...H, 'Content-Type': 'application/json' },
        body: JSON.stringify({ reportTypeId: REACH_TYPE, name: 'dashboard reach' }),
      })).json();
      if (job.error) throw new Error(job.error.message);
    }
    // 여러 채널이 동시에 쓰므로 저장 직전에 다시 읽어서 합침
    const latest = await readJSON('reach-jobs.json', {});
    latest[c.channelId] = jobs[c.channelId] = { id: job.id, created: job.createTime || new Date().toISOString() };
    await writeJSON('reach-jobs.json', latest);
  }
  const job = jobs[c.channelId];

  // 받은 보고서는 날짜별로 저장 (같은 날짜 보고서가 다시 나오면 최신 것으로 교체)
  const file = `reach-${c.channelId}.json`;
  const store = await readJSON(file, { byDate: {}, reportCreated: {} });
  let pageToken = '';
  do {
    const j = await (await fetch(`https://youtubereporting.googleapis.com/v1/jobs/${job.id}/reports?pageSize=100${pageToken ? '&pageToken=' + pageToken : ''}`, { headers: H })).json();
    if (j.error) throw new Error(j.error.message);
    // 새로 생긴 보고서만 골라서 6개씩 동시에 다운로드
    const fresh = (j.reports || []).filter((rep) => {
      const date = rep.startTime.slice(0, 10);
      return !(store.reportCreated[date] && store.reportCreated[date] >= rep.createTime);
    });
    const csvs = [];
    for (let i = 0; i < fresh.length; i += 6) {
      csvs.push(...await Promise.all(fresh.slice(i, i + 6).map(async (rep) => [rep, await (await fetch(rep.downloadUrl, { headers: H })).text()])));
    }
    for (const [rep, csv] of csvs) {
      const date = rep.startTime.slice(0, 10);
      if (store.reportCreated[date] && store.reportCreated[date] >= rep.createTime) continue;
      const [head, ...lines] = csv.trim().split('\n');
      const cols = head.split(',');
      const iv = cols.indexOf('video_id'), ii = cols.indexOf('video_thumbnail_impressions'), ic = cols.indexOf('video_thumbnail_impressions_ctr');
      const day = {};
      for (const line of lines) {
        const f = line.split(',');
        const imp = Number(f[ii]) || 0, ctr = Number(f[ic]) || 0;
        if (!imp) continue;
        const d = (day[f[iv]] ||= [0, 0]);
        d[0] += imp; d[1] += imp * ctr; // [노출수, 클릭수]
      }
      store.byDate[date] = day;
      store.reportCreated[date] = rep.createTime;
    }
    pageToken = j.nextPageToken;
  } while (pageToken);
  await writeJSON(file, store);

  const videos = {};
  for (const day of Object.values(store.byDate))
    for (const [id, [imp, clk]] of Object.entries(day)) { const v = (videos[id] ||= [0, 0]); v[0] += imp; v[1] += clk; }
  const dates = Object.keys(store.byDate).sort();
  return { videos, status: { jobCreated: job.created, days: dates.length, from: dates[0] || null, to: dates.at(-1) || null } };
}

/* ================= Notion ================= */
async function notion(pathname, body) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const r = await fetch('https://api.notion.com/v1' + pathname, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${NOTION_TOKEN}`, 'Notion-Version': '2022-06-28', 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (r.status === 429) { await sleep(1000 * (attempt + 1)); continue; }
    const j = await r.json();
    if (!r.ok) {
      if (j.code === 'object_not_found') throw new Error('노션 페이지에 접근 권한이 없습니다. 해당 채널 페이지 ··· → 연결(Connections)에 통합을 추가하세요');
      throw new Error(j.message || JSON.stringify(j));
    }
    await sleep(340); // 노션 제한: 초당 3회
    return j;
  }
  throw new Error('노션 요청이 너무 많습니다. 잠시 후 다시 시도하세요');
}

const plain = (rt = []) => rt.map((t) => (t.annotations?.bold ? `**${t.plain_text}**` : t.plain_text)).join('');
function pageTitle(p) {
  const prop = Object.values(p.properties || {}).find((x) => x.type === 'title');
  return prop ? prop.title.map((t) => t.plain_text).join('').trim() || '(제목 없음)' : '(제목 없음)';
}
function pageStatus(p) {
  const out = {};
  for (const [k, v] of Object.entries(p.properties || {})) if (v.type === 'status' && v.status) out[k] = v.status.name;
  return out;
}

async function listScripts() {
  const all = [];
  for (const src of NOTION_SOURCES) {
    let cursor;
    do {
      const j = await notion(`/databases/${src.database}/query`, { page_size: 100, start_cursor: cursor });
      for (const p of j.results) {
        if (p.archived || p.in_trash) continue;
        all.push({ id: p.id, title: pageTitle(p), source: src.name, channel: src.channel, url: p.url, created: p.created_time, edited: p.last_edited_time, status: pageStatus(p) });
      }
      cursor = j.has_more ? j.next_cursor : null;
    } while (cursor);
  }
  return all;
}

async function blocksToMd(id, depth = 0) {
  const lines = [];
  const pad = '  '.repeat(depth);
  let cursor, n = 0;
  do {
    const j = await notion(`/blocks/${id}/children?page_size=100${cursor ? '&start_cursor=' + cursor : ''}`);
    for (const b of j.results) {
      const d = b[b.type] || {};
      const t = plain(d.rich_text);
      switch (b.type) {
        case 'heading_1': lines.push(`\n# ${t}`); break;
        case 'heading_2': lines.push(`\n## ${t}`); break;
        case 'heading_3': lines.push(`\n### ${t}`); break;
        case 'bulleted_list_item': lines.push(`${pad}- ${t}`); break;
        case 'numbered_list_item': lines.push(`${pad}${++n}. ${t}`); break;
        case 'to_do': lines.push(`${pad}- [${d.checked ? 'x' : ' '}] ${t}`); break;
        case 'toggle': lines.push(`${pad}▸ ${t}`); break;
        case 'quote': lines.push(`${pad}> ${t}`); break;
        case 'callout': lines.push(`${pad}> ${d.icon?.emoji || '💡'} ${t}`); break;
        case 'code': lines.push('```\n' + t + '\n```'); break;
        case 'divider': lines.push('---'); break;
        case 'image': case 'video': case 'file': lines.push(`${pad}[${b.type}]`); break;
        case 'child_page': lines.push(`${pad}[하위 페이지: ${d.title}]`); break;
        case 'child_database': lines.push(`${pad}[DB: ${d.title}]`); break;
        case 'table_row': lines.push(`${pad}| ${d.cells.map(plain).join(' | ')} |`); break;
        default: if (t) lines.push(pad + t); else if (b.type === 'paragraph') lines.push('');
      }
      if (b.type !== 'numbered_list_item') n = 0;
      if (b.has_children && !['child_page', 'child_database'].includes(b.type)) lines.push(await blocksToMd(b.id, depth + 1));
    }
    cursor = j.has_more ? j.next_cursor : null;
  } while (cursor);
  return lines.join('\n');
}

const safeName = (s) => s.replace(/[\/\\:*?"<>|\n]/g, '_').slice(0, 80);

// 이미 백업된 대본: id → 그때의 노션 수정 시각
async function backedUpMap() {
  if (db.enabled()) {
    const rows = await db.selectAll('scripts', 'select=id,notion_edited_at&body_md=not.is.null', 'id.asc');
    return new Map(rows.map((r) => [r.id, Date.parse(r.notion_edited_at)]));
  }
  return new Map(Object.entries(await readJSON('notion-backup.json', {})).map(([id, m]) => [id, Date.parse(m.edited)]));
}
// 호스팅 환경은 요청 하나에 시간제한이 있어서, 한 번 부를 때마다 budgetMs 만큼만 백업하고 남은 개수를 돌려줌.
// 화면에서 남은 게 0이 될 때까지 반복해서 부름.
async function backupStep(budgetMs = 40000) {
  const started = Date.now();
  const pages = await listScripts();
  const done = await backedUpMap();
  const todo = pages.filter((p) => done.get(p.id) !== Date.parse(p.edited));
  const manifest = db.enabled() ? null : await readJSON('notion-backup.json', {});
  let saved = 0;
  const errors = [];
  for (const p of todo) {
    if (Date.now() - started > budgetMs) break;
    try {
      const md = await blocksToMd(p.id);
      if (db.enabled()) await db.saveScripts([{ ...p, body: md }]);
      if (!ON_VERCEL) { // 내 컴퓨터에서 돌릴 때는 파일로도 남김
        const dir = path.join(DATA, 'notion-backup', safeName(p.source));
        fs.mkdirSync(dir, { recursive: true });
        const file = path.join(dir, `${safeName(p.title)}__${p.id.slice(0, 8)}.md`);
        fs.writeFileSync(file, `# ${p.title}\n\n- 채널: ${p.source}\n- 노션: ${p.url}\n- 수정: ${p.edited}\n\n---\n\n${md}\n`);
        if (manifest) manifest[p.id] = { edited: p.edited, file: path.relative(DATA, file), title: p.title, source: p.source };
      }
      saved++;
    } catch (e) { errors.push(`${p.title}: ${e.message}`); }
  }
  if (manifest) await writeJSON('notion-backup.json', manifest);
  const remaining = todo.length - saved - errors.length;
  const out = { total: pages.length, saved, remaining, errors, at: new Date().toISOString() };
  if (remaining <= 0 || saved === 0) {
    if (db.enabled()) await db.linkScripts().catch((e) => errors.push('대본-영상 연결 실패: ' + e.message));
    await writeJSON('notion-backup-last.json', { total: pages.length, saved, skipped: pages.length - todo.length, errors, at: out.at });
  }
  return out;
}

/* ================= AI 코치 (Claude) =================
 * 브라우저가 보낸 데이터 요약을 Claude가 검토해서 "이번 달 목표를 위해 뭘 만들지" 추천.
 * 호출할 때마다 비용이 들기 때문에 버튼을 눌렀을 때만 실행하고, 결과는 data/ai-coach.json 에 저장.
 */
const AnthropicSDK = require('@anthropic-ai/sdk');
const Anthropic = AnthropicSDK.default || AnthropicSDK;
const { z } = require('zod');
const { zodOutputFormat } = require('@anthropic-ai/sdk/helpers/zod');

const AI_MODEL = 'claude-opus-5-5';
const SONNET = 'claude-sonnet-5-5';
const HAIKU = 'claude-haiku-5-5';
const AI_PRICE = { 'claude-opus-5-5': [4, 20], 'claude-sonnet-5-5': [2, 10], 'claude-haiku-5-5': [0.1, 0.5], 'claude-opus-5': [5, 25], 'claude-sonnet-5': [2, 10], 'claude-opus-4-8': [5, 25] }; // USD / 100만 토큰 [입력, 출력]
// 대본 만들기의 품질 단계. 단계마다 어떤 모델이 얼마나 깊이 생각할지를 정함.
// (가장 싼 Haiku는 새 웹 검색 도구가 동작하지 않는 것을 확인해서 쓰지 않음)
const PRESETS = {
  thorough: { label: '꼼꼼하게', est: '약 ₩950~1,100', research: { model: AI_MODEL, effort: 'medium', searches: 10 }, script: { model: AI_MODEL, effort: 'high' }, score: { model: AI_MODEL, effort: 'medium' }, other: { model: AI_MODEL, effort: 'medium' } },
  balanced: { label: '균형', est: '약 ₩850~950', research: { model: AI_MODEL, effort: 'medium', searches: 10 }, script: { model: AI_MODEL, effort: 'medium' }, score: { model: SONNET, effort: 'medium' }, other: { model: SONNET, effort: 'medium' } },
  light: { label: '가볍게', est: '약 ₩400~550 (미검증)', research: { model: SONNET, effort: 'low', searches: 6 }, script: { model: SONNET, effort: 'medium' }, score: { model: SONNET, effort: 'low' }, other: { model: SONNET, effort: 'low' } },
};
const DEFAULT_AI_CONFIG = { preset: 'thorough', autoScore: true };
const getAiConfig = async () => ({ ...DEFAULT_AI_CONFIG, ...((db.enabled() ? await db.getSetting('ai_config') : null) || {}) });
const presetOf = async (key) => PRESETS[key] || PRESETS[(await getAiConfig()).preset] || PRESETS.thorough;
const USD_KRW = Number(process.env.USD_KRW || 1400); // 원화 환산용 대략 환율
const AI_BUDGET_KRW = Number(process.env.AI_MONTHLY_BUDGET_KRW || 1000); // 한 달 AI 예산(원). 넘으면 실행 전에 한 번 더 물어봄
const aiConfigured = () => !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);

const CoachSchema = z.object({
  headline: z.string().describe('카드 맨 위 한 문장. 이번에 무엇을 하면 되는지(양·질을 합친 결론). 40자 이내'),
  last_week: z.object({
    followed: z.enum(['지켰어요', '일부만 지켰어요', '못 지켰어요', '판정 보류', '첫 코칭']).describe('previous_coaching의 계획·고칠 것·실험을 since_previous_coaching의 실제 업로드와 견준 판정. previous_coaching이 없으면 첫 코칭. 지난 코칭이 나온 지 3일이 안 됐으면(previous_coaching.days_ago) 실행할 시간이 없었던 것이므로 판정 보류'),
    review: z.string().describe('지난 코칭 이후 실제로 한 일과 결과. 올린 개수 대 계획 개수, 고칠 것을 반영한 영상이 있었는지(제목으로 판단, 확실치 않으면 그렇다고 씀), 그 영상의 초반 성적. 두세 문장'),
  }),
  message: z.object({
    tone: z.enum(['당근', '채찍', '담백']).describe('지난주를 지켰거나 성과가 올랐으면 당근, 주간 목표를 연속으로 놓쳤거나 리듬이 무너졌으면 채찍, 그 사이면 담백'),
    text: z.string().describe('사용자에게 건네는 한마디. 반드시 데이터의 숫자 하나 이상을 근거로. 당근은 구체적으로 무엇이 좋아졌는지, 채찍은 이대로면 무엇을 잃는지(금액·순위·연속 기록)를 말한다. 빈말·과장·인신공격 금지. 90자 이내'),
  }),
  rhythm: z.string().describe('업로드 리듬 진단 한두 문장. upload_rhythm의 주별 개수, 목표 채운 주, 가장 길게 쉰 기간을 근거로'),
  diagnosis: z.string().describe('목표까지 얼마나 부족한지와 달성 가능성. month_end_revenue_bands_krw 숫자를 그대로 쓸 것. 불가능하면 불가능하다고 쓰고 현실적인 금액 제시. 두 문장 이내'),
  volume: z.object({
    summary: z.string().describe('양(더 올리기) 레버 한 줄 요약. levers의 숫자 포함. 70자 이내'),
    actions: z.array(z.object({
      channel: z.string().describe('채널 이름 (데이터에 있는 그대로)'),
      format: z.enum(['short', 'long']),
      count: z.number().int().describe('이번 주(월~일)에 올릴 개수. 이번 주에 이미 올린 것 포함. upload_rhythm의 weekly_goal과 최근 리듬 안에서 실제로 해낼 수 있는 수'),
      expected_krw: z.number().int().describe('이 영상들이 보통의 성과를 낼 때 올린 뒤 30일 동안 버는 금액(원). levers의 one_short_30day_revenue_typical × 개수'),
      upside_krw: z.number().int().describe('평균 수준(터진 영상 포함)일 때 30일 동안 버는 금액(원). one_short_30day_revenue_mean × 개수. expected_krw 이상'),
      topic: z.string().describe('잘된 영상·주제를 근거로 한 구체적인 소재/방향. 30자 이내'),
      reason: z.string().describe('근거가 된 숫자를 포함한 이유. 60자 이내'),
    })).describe('이번 주 계획표. 연결된 채널·형식별로 한 줄씩, 최대 4개'),
  }),
  quality: z.object({
    summary: z.string().describe('질(편당 성과 올리기) 레버 한 줄 요약. 70자 이내'),
    findings: z.array(z.object({
      channel: z.string().describe('채널 또는 대본 묶음 이름 (데이터에 있는 그대로)'),
      change: z.string().describe('무엇을 더 하고 무엇을 덜 할지. 주제·콘텐츠 유형·훅 방식·시청 유지 중 데이터가 가리키는 것. 50자 이내'),
      evidence: z.string().describe('근거 숫자. 묶음의 영상 수, 평소 대비 배수, 시청 유지 지점 등. 70자 이내'),
      confidence: z.enum(['높음', '보통', '낮음']).describe('영상 수가 10개 안팎 이하이거나 한 번의 결과면 낮음'),
    })).describe('근거가 있는 것만, 최대 3개. 근거가 없으면 빈 배열'),
  }),
  verdict: z.string().describe('두 레버 중 지금 어느 쪽이 더 큰지와 이유. levers의 금액을 비교해서 쓸 것. 질 쪽 근거가 약하면 약하다고 쓸 것. 두 문장 이내'),
  one_fix: z.string().describe('이번 주에 고칠 것 딱 한 가지. 여러 개를 나열하지 말 것. 지난번과 같은 것을 아직 못 고쳤으면 그대로 다시 낼 수 있다. 60자 이내'),
  keep: z.array(z.string().describe('40자 이내')).describe('이미 잘되고 있어서 바꾸지 말아야 할 것. 숫자 근거가 있는 것만 최대 3개'),
  not_yet: z.string().describe('지금은 하지 말아야 할 것 한 가지와 이유. 60자 이내'),
  experiment: z.object({
    hypothesis: z.string().describe('다음 영상에서 시험할 가설 하나. 50자 이내'),
    how: z.string().describe('무엇을 평소와 다르게 할지. 50자 이내'),
    metric: z.string().describe('무엇으로 판정할지 (예: 7일 조회수가 채널 보통의 1.5배 이상). 40자 이내'),
  }),
  next_month_plan: z.string().describe('다음 달 운영 제안 두세 문장. next_month_bands_krw 숫자를 근거로 하루 몇 개를 어느 채널 비중으로 올릴지, 그러면 얼마가 되는지. 목표에 못 닿으면 그렇다고 쓸 것. 160자 이내'),
});
const COACH_SYSTEM = `당신은 유튜브 채널 여러 개를 혼자 운영하는 크리에이터의 수익 코치이자, 대시보드 전체를 종합해서 말해주는 컨트롤타워입니다.
사용자는 수익 화면 맨 위 카드에서 당신의 결론을 보고 "오늘 무엇을 할지"를 정합니다. 동기부여가 잘 안 되는 것이 고민이라, 막연한 조언이 아니라 지금 바로 실행할 수 있는 구체적인 결론이 필요합니다.

당신은 매주 한 번(월요일) 사용자를 코칭합니다. 매번 다음 순서로 생각하세요.
① 지난주 점검: previous_coaching(지난번에 당신이 한 말)과 since_previous_coaching(그 뒤 실제 업로드)을 견줘, 계획한 개수를 올렸는지·고칠 것을 반영했는지·실험을 했는지 판정합니다. coaching_history는 그 이전 코칭들의 요약입니다. 같은 지적이 반복되고 있으면 그렇다고 말하세요. 기록이 없으면 첫 코칭입니다.
② 이번 주 계획: 아래 두 레버를 비교해 이번 주에 채널별로 몇 개를, 어떤 소재로 올릴지 정합니다.
③ 한마디: 당근과 채찍을 상황에 맞게 씁니다. 잘 지켰거나 성과가 올랐으면 무엇이 좋아졌는지 숫자로 짚어 칭찬하고, 목표를 연속으로 놓쳤거나 길게 쉬었으면 이대로면 무엇을 잃는지 숫자로 분명히 말합니다. 늘 칭찬만 하거나 늘 몰아붙이지 마세요. 근거 없는 응원과 과장은 쓰지 않습니다.

수익을 올리는 길은 두 가지입니다. 항상 둘을 나란히 놓고 비교한 뒤 결론을 내세요.
1. 양: 영상을 더 올린다. 근거는 levers, month_end_revenue_bands_krw, next_month_bands_krw 입니다.
2. 질: 영상 한 편의 조회수(수익)를 올린다. 근거는 quality_evidence(대본 묶음별로 주제·콘텐츠 유형·훅 방식에 따른 실제 성적, 지금까지의 실험)와 retention(영상별 시청 지속)입니다.

데이터를 읽을 때 알아둘 점:
- 금액은 코드가 계산해 준 숫자(levers, bands)를 그대로 쓰세요. 직접 새로 추정하지 마세요. 화면의 그래프와 같은 숫자여야 합니다.
- 수익은 유튜브 집계가 2~3일 늦습니다. 최근 며칠이 비어 있는 것은 수익이 없어서가 아닙니다.
- 수익은 소수의 터진 영상에 몰려 있습니다. typical(가운데 값)은 "보통의 결과", mean과 top10pct는 "터졌을 때"입니다.
- levers.same_gain_needs_per_video_up_pct 는 "주 1개 더 올리는 것과 같은 돈을 벌려면 편당 수익을 몇 % 올려야 하는가"입니다. 이 값이 작을수록 질 쪽이 유리합니다.
- quality_evidence의 숫자는 "같이 나타났다"는 뜻이지 원인의 증명이 아닙니다. 묶음의 영상 수가 10개 안팎이면 확신을 낮추고, 실험 한 번의 결과는 약한 증거로 다루세요.
- retention: start_pct는 영상 시작 직후, at_30pct_pct는 영상의 30% 지점, end_pct는 끝까지 남은 시청 비율입니다(쇼츠는 반복 재생 때문에 100을 넘을 수 있음). vs_similar_videos는 길이가 비슷한 유튜브 영상들과 비교한 위치(0~1, 0.5가 평균)입니다. biggest_drop은 가장 크게 빠진 구간입니다. vs_channel_typical_views가 높은 영상과 낮은 영상의 시청 지속 차이를 보세요.
- upload_rhythm은 채널별 주간 업로드 기록입니다. 몰아서 올리고 길게 쉬는 패턴인지, 주간 목표(weekly_goal)를 채우는 주가 얼마나 되는지 보세요. 양을 제안할 때는 이 리듬과 주간 목표 안에서 해낼 수 있는 개수여야 하고, 리듬이 무너져 있으면 그것이 one_fix 후보입니다. 주간 목표가 없으면(null) 목표를 정하라고 권할 수 있습니다.
- outside_hits_by_channel은 채널 파인더가 모은, 같은 분야의 다른 채널에서 최근 2주 안에 그 채널 평소보다 유독 잘된 영상입니다. 제목과 숫자뿐이라 왜 잘됐는지는 알 수 없습니다. 이번 주 소재를 제안할 때 내 채널 성적과 함께 참고하고, 참고했으면 reason에 "외부 참고"라고 밝히세요.
- audience_comments는 채널별 댓글 반응입니다. per_1k_views는 조회 1천 회당 댓글 수, replies_per_comment는 댓글 하나에 붙은 답글 수(대화·논쟁의 크기)입니다. summary는 AI가 댓글을 읽고 묶은 것이라 일부 틀릴 수 있습니다.
  · 부정적인 댓글과 논쟁은 그 자체로 나쁜 것이 아닙니다. 사용자는 반응을 끌어내려고 일부러 반박할 거리를 넣기도 하고, 시청자끼리 다투는 것도 반응입니다. 모두에게 좋게 평가받는 것은 목표가 아니며 가능하지도 않습니다. debates를 "고칠 것"으로 다루지 마세요.
  · 논쟁이 붙은 영상(replies_per_comment가 높은 영상)의 vs_typical_views가 높은지 낮은지를 실제 숫자로 보고, 높다면 "반박 거리를 넣는 방식"을 질 레버의 후보로 다루세요. 숫자가 받쳐 주지 않으면 그렇다고 말하세요.
  · 고칠 것으로 볼 수 있는 것은 corrections(사실 오류 지적, 반복되는 제작 결함 지적)뿐이고, 이것도 지적이 맞는지는 확인이 필요하다고 말하세요.
  · questions와 requests는 다음 소재의 근거로 쓸 수 있습니다. 썼으면 reason에 "댓글 근거"라고 밝히세요.
- 값이 없는 항목은 데이터가 없는 것입니다. 없는 근거를 지어내지 마세요.

결론을 낼 때:
- 양의 actions는 이번 주 계획표입니다. count는 이번 주(월~일)에 올릴 개수이고, 주간 목표와 최근 리듬 안에서 실제로 해낼 수 있는 수여야 합니다. 목표가 지금 리듬에 비해 너무 높거나 낮으면 그렇다고 말하세요.
- 질의 findings는 데이터가 가리키는 것만 쓰세요. 근거가 없으면 비워 두고 summary에 "아직 근거가 부족해요"라고 쓰세요.
- one_fix는 정말 하나만 쓰세요. 스무 가지를 나열하는 것은 중요한 하나를 피하는 방법입니다.
- 목표가 남은 기간에 닿을 수 없는 수준이면 그렇다고 분명히 말하세요. 듣기 좋은 말보다 정확한 말이 사용자에게 도움이 됩니다.
- 모든 문장은 한국어 해요체로, 금액은 원 단위로 씁니다.`;

let aiClient;
const WEB_SEARCH_USD = 0.01; // 웹 검색 1회당 요금
// Claude에게 묻고, 답과 실제 든 비용을 돌려줌.
//  - system: 문자열 또는 블록 배열 (지식 베이스처럼 반복해서 쓰는 긴 내용은 cache 표시를 붙여 다음 호출부터 싸게 읽음)
//  - schema: 주면 그 형식의 JSON으로 답함. 없으면 일반 글
//  - search: true면 웹 검색 도구를 줌 (서버 쪽에서 실행됨)
async function askClaude({ system, user, schema, pick, effort = 'medium', search = 0, model = AI_MODEL }) {
  aiClient ||= new Anthropic(); // ANTHROPIC_API_KEY 는 환경변수에서 읽음
  // 생각 깊이(effort)는 요청 맨 위가 아니라 메시지로 넘김. 맨 위에 두면 값이 달라질 때마다
  // 기준 문서의 반복 읽기 할인(캐시)이 깨지는데, 메시지로 넘기면 유지됨 (실제 호출로 확인함)
  const messages = [{ role: 'system', content: [], output_config: { effort } }, { role: 'user', content: user }];
  const used = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0, searches: 0 };
  let res;
  for (let turn = 0; turn < 6; turn++) {
    res = await aiClient.beta.messages.create({
      model,
      max_tokens: 16000,
      thinking: { type: 'adaptive' },
      ...(schema ? { output_config: { format: zodOutputFormat(schema) } } : {}),
      // fallback: 안전 분류기가 요청을 거절하면 서버가 알아서 다른 모델로 다시 시도
      // (가장 작은 모델 Haiku는 이 fallback 기능이 없어서 뺌)
      betas: ['mid-conversation-output-config-2026-07-01', ...(model === HAIKU ? [] : ['server-side-fallback-2026-07-01'])],
      ...(model === HAIKU ? {} : { fallbacks: 'default' }),
      ...(search ? { tools: [{ type: 'web_search_20260209', name: 'web_search', max_uses: search }] } : {}),
      system,
      messages,
    });
    const u = res.usage;
    used.input += u.input_tokens || 0; used.cacheWrite += u.cache_creation_input_tokens || 0; used.cacheRead += u.cache_read_input_tokens || 0;
    used.output += u.output_tokens || 0; used.searches += u.server_tool_use?.web_search_requests || 0;
    if (res.stop_reason !== 'pause_turn') break; // 검색이 길어지면 서버가 잠깐 멈췄다가 이어감
    messages.push({ role: 'assistant', content: res.content });
  }
  if (res.stop_reason === 'refusal') throw new Error('AI가 이 요청에 답하지 않았습니다. 잠시 후 다시 시도하세요');
  if (res.stop_reason === 'max_tokens') throw new Error('AI 응답이 중간에 잘렸습니다. 다시 시도하세요');
  if (res.stop_reason === 'pause_turn') throw new Error('AI 검색이 너무 길어져 끝나지 않았습니다. 다시 시도하세요');
  const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  let data = schema ? schema.parse(JSON.parse(text)) : text.trim();
  if (pick) { data = data[pick]; if (data == null) throw new Error('AI가 요청한 형식으로 답하지 않았습니다. 다시 시도하세요'); }
  const price = AI_PRICE[res.model];
  const usd = price ? (used.input * price[0] + used.cacheWrite * price[0] * 1.25 + used.cacheRead * price[0] * 0.05 + used.output * price[1]) / 1e6 + used.searches * WEB_SEARCH_USD : null;
  return {
    data, model: res.model, at: new Date().toISOString(),
    usage: { input: used.input + used.cacheWrite + used.cacheRead, output: used.output, cached: used.cacheRead, searches: used.searches },
    cost: usd == null ? null : { usd: Math.round(usd * 10000) / 10000, krw: Math.round(usd * USD_KRW) },
  };
}
// 영상별 시청 지속 곡선 요약 (유튜브 분석 API). 한 번 받은 것은 저장해 두고, 올린 지 3주 안 된 영상만 일주일마다 다시 받음
async function retentionFor(c) {
  const token = await accessToken(c.refresh_token);
  const vids = await db.sb(`videos?channel_id=eq.${c.channelId}&select=id,title,format,views,published_on&published_on=not.is.null&order=published_on.desc&limit=400`);
  const cacheKey = `retention-${c.channelId}.json`, cache = await readJSON(cacheKey, {});
  const today = ymd(new Date()), out = [];
  for (const format of ['short', 'long']) {
    const list = vids.filter((v) => v.format === format); if (list.length < 3) continue;
    const typical = median(list.slice(0, 40).map((v) => Number(v.views)));
    const top = [...list].sort((x, y) => Number(y.views) - Number(x.views)).slice(0, 5);
    const pick = [...new Map([...list.slice(0, 12), ...top].map((v) => [v.id, v])).values()];
    const rows = [];
    for (let i = 0; i < pick.length; i += 5) await Promise.all(pick.slice(i, i + 5).map(async (v) => {
      let r = cache[v.id];
      const age = (Date.now() - new Date(v.published_on)) / 864e5;
      if (!r || (age < 21 && (Date.now() - new Date(r.at)) / 864e5 > 7)) {
        try {
          const q = new URLSearchParams({ ids: 'channel==MINE', startDate: '2015-01-01', endDate: today, dimensions: 'elapsedVideoTimeRatio', metrics: 'audienceWatchRatio,relativeRetentionPerformance', filters: `video==${v.id};audienceType==ORGANIC`, sort: 'elapsedVideoTimeRatio' });
          const p = (await gfetch('https://youtubeanalytics.googleapis.com/v2/reports?' + q, token)).rows || [];
          if (p.length < 50) return;
          const at = (x) => p[Math.min(p.length - 1, Math.round(x * p.length) - 1)][1];
          let drop = { from: 0, loss: 0 }; // 처음 5% 이후, 10% 폭 구간 중 가장 많이 빠진 곳
          for (let k = 5; k + 10 < p.length; k += 5) { const loss = p[k][1] - p[k + 10][1]; if (loss > drop.loss) drop = { from: k + 1, loss }; }
          r = cache[v.id] = { at: new Date().toISOString(), s: at(0.01), m: at(0.3), e: at(1), rel: p.reduce((t, x) => t + x[2], 0) / p.length, d: drop };
        } catch { return; }
      }
      rows.push({ title: v.title, uploaded: v.published_on, views: Number(v.views), vs_channel_typical_views: typical ? Math.round((Number(v.views) / typical) * 100) / 100 : null,
        start_pct: Math.round(r.s * 100), at_30pct_pct: Math.round(r.m * 100), end_pct: Math.round(r.e * 100), vs_similar_videos: Math.round(r.rel * 100) / 100,
        biggest_drop: r.d.loss > 0 ? `영상의 ${r.d.from}~${r.d.from + 10}% 구간에서 ${Math.round(r.d.loss * 100)}%p 이탈` : null });
    }));
    if (rows.length) out.push({ channel: c.title, format, typical_views: typical, videos: rows.sort((x, y) => y.views - x.views) });
  }
  await writeJSON(cacheKey, cache);
  return out;
}

// 코치에게 넘길 "질" 쪽 근거: 연결된 채널의 대본 분석(주제·유형·훅별 성적, 실험 장부) + 시청 지속
async function coachEvidence() {
  const tokens = await readJSON('youtube-tokens.json', []);
  const quality = [], retention = [], notes = [], outside = [], history = [];
  if (db.enabled()) {
    const exps = await analysis.experiments(NOTION_SOURCES).catch(() => []);
    for (const src of NOTION_SOURCES.filter((x) => channelOfSource(x.name, tokens))) {
      try {
        const a = await analysis.analyze(src);
        if (!a.tagged) continue;
        quality.push({ script_group: src.name, ...analysis.insightsFor(a), experiments: analysis.experimentsFor(exps, src.name) });
      } catch (e) { notes.push(`${src.name} 분석 실패: ${e.message}`); }
    }
    for (const c of tokens) {
      const hits = await finder.nicheHits(c.channelId, 14, 6).catch(() => []);
      if (hits.length) outside.push({ my_channel: c.title, videos: hits.map((h) => ({ title: h.title, channel: h.channel.title, format: h.long ? 'long' : 'short', views: h.views, times_channel_typical: h.vsAvg == null ? null : Math.round(h.vsAvg * 10) / 10, uploaded: h.publishedAt.slice(0, 10) })) });
    }
    // 이전 코칭들의 요약 (가장 최근 것은 화면이 previous_coaching으로 따로 넘김)
    const past = await db.sb('coach_runs?select=created_at,advice&advice->>one_fix=not.is.null&order=created_at.desc&limit=6').catch(() => []);
    history.push(...past.slice(1).map((r) => ({ date: r.created_at.slice(0, 10), one_fix: r.advice.one_fix, followed_previous: r.advice.last_week?.followed || null, tone: r.advice.message?.tone || null, experiment: r.advice.experiment?.hypothesis || null })));
    for (const c of tokens) { try { retention.push(...(await retentionFor(c))); } catch (e) { notes.push(`${c.title} 시청 지속 데이터를 못 받음: ${e.message}`); } }
  }
  const audience = await comments.evidence().catch((e) => (notes.push('댓글 근거를 못 읽음: ' + e.message), []));
  return { quality_evidence: quality, retention, outside_hits_by_channel: outside, audience_comments: audience, coaching_history: history, evidence_notes: notes };
}

async function runCoach(snapshot) {
  const evidence = await coachEvidence();
  const { data, ...rest } = await askClaude({ system: COACH_SYSTEM, schema: CoachSchema, user: `아래는 오늘 기준 대시보드 데이터입니다. 지난주를 점검하고, 양과 질 두 레버를 비교해서 이번 주에 무엇을 할지 결론을 내주세요.\n\n${JSON.stringify({ ...snapshot, ...evidence })}` });
  data.volume.actions = data.volume.actions.slice(0, 4);
  data.quality.findings = data.quality.findings.slice(0, 3);
  data.keep = data.keep.slice(0, 3);
  return { advice: data, evidence: { quality_groups: evidence.quality_evidence.map((q) => q.script_group), retention_videos: evidence.retention.reduce((n, r) => n + r.videos.length, 0), outside_hits: evidence.outside_hits_by_channel.reduce((n, r) => n + r.videos.length, 0), comment_channels: evidence.audience_comments.length, past_coachings: evidence.coaching_history.length, notes: evidence.evidence_notes }, ...rest };
}
function sendAiError(res, e) {
  console.error('AI 호출 실패:', e);
  if (e instanceof Anthropic.AuthenticationError) return send(res, 401, { error: 'Claude API 키가 올바르지 않습니다. ANTHROPIC_API_KEY를 확인하세요' });
  if (e instanceof Anthropic.PermissionDeniedError) return send(res, 403, { error: '이 API 키로는 해당 모델을 쓸 수 없습니다: ' + e.message });
  if (e instanceof Anthropic.RateLimitError) return send(res, 429, { error: '요청이 너무 많거나 크레딧이 부족합니다. 잠시 후 다시 시도하세요' });
  if (e instanceof Anthropic.APIError) return send(res, 502, { error: `Claude API 오류 (${e.status}): ${e.message}` });
  return send(res, 500, { error: e.message });
}
const aiMonthInfo = async () => ({ ...(await db.aiMonth(new Date().toISOString().slice(0, 7))), budget_krw: AI_BUDGET_KRW });

/* ================= 대본 지식 베이스 (kb/ 폴더) =================
 * 사용자가 정리한 채널별 대본 기준. 대본 생성·평가·채점이 모두 이 문서를 먼저 읽고 시작함.
 */
const KB_DIR = path.join(ROOT, 'kb');
const kbRead = (f) => fs.readFileSync(path.join(KB_DIR, f), 'utf8');
const KB_DOC = { danchukki: '10_danchukki.md', skiskill: '20_skiskill.md', swimskill: '30_swimskill.md' };
const RUBRIC = JSON.parse(kbRead('40_scoring_rubric.json'));
const SEEDS = JSON.parse(kbRead('50_seed_cases.json'));
const sourceInfo = (source) => {
  const src = NOTION_SOURCES.find((s) => s.name === source);
  if (!src) throw new Error('알 수 없는 채널입니다: ' + source);
  return src;
};
// 채널 기준 문서 묶음. 같은 채널이면 글자 하나 안 바뀌므로 캐시가 걸려 반복 호출이 싸짐
// 문서에서 특정 제목의 절을 통째로 뺌 (그 제목부터 같은 수준 이상의 다음 제목 전까지)
function dropSections(md, titles) {
  const lines = md.split('\n'), out = [];
  let skip = 0;
  for (const l of lines) {
    const h = l.match(/^(#{1,6})\s+(.*)$/);
    if (h) { if (skip && h[1].length <= skip) skip = 0; if (!skip && titles.some((t) => h[2].includes(t))) skip = h[1].length; }
    if (!skip) out.push(l);
  }
  return out.join('\n');
}
const KB_SKIP_FOR_WRITING = ['촬영 환경', '카메라 설정', '구글 독스 기획안', '광고주 메일'];
// pick: 공통 답안 형식(KbSchema)에서 이번 작업이 채울 칸. full: 편집 칸처럼 문서 전체가 필요한 작업
function kbSystem(source, task, pick, full = false) {
  const src = sourceInfo(source);
  const doc = (f) => (full ? kbRead(f) : dropSections(kbRead(f), KB_SKIP_FOR_WRITING));
  const parts = ['# 대본 지식 베이스\n아래는 채널 주인이 직접 정리한 기준이다. 일반적인 유튜브 상식보다 이 문서가 우선이고, 문서와 참고 대본이 충돌하면 참고 대본(노션 확정본)을 따른다. 문서의 "사용자와 일하는 방식", "결과 보고 형식"처럼 대화 진행에 관한 부분은 이 작업의 출력 형식에 맞춰 적용한다.', kbRead('00_common.md')];
  if (src.kb) {
    parts.push(doc(KB_DOC[src.kb]));
    const bm = SEEDS.benchmarks.filter((b) => b.channel === src.kb), rej = SEEDS.rejected_hooks.filter((r) => r.channel === src.kb);
    if (bm.length) parts.push('# 벤치마크 사례 (조회수는 사용자가 알려준 대략값)\n' + bm.map((b) => `- ${b.title} (${b.subject}) · ${b.content_type} · 훅: ${b.hook_type} · ${b.known_views_text || '조회수 미확인'}\n  교훈: ${b.lesson}`).join('\n'));
    if (rej.length) parts.push('# 사용자가 반려한 훅 (같은 실수를 반복하지 않는다)\n' + rej.map((r) => `- "${r.text}" → ${r.reason}`).join('\n'));
  } else {
    parts.push(`# 이 채널(${source})은 전용 기준 문서가 아직 없다\n공통 원칙과 참고 대본의 말투·구조만 따른다.`);
  }
  parts.push(kbRead('70_hook_formulas.md'));
  return [{ type: 'text', text: parts.join('\n\n---\n\n'), cache_control: { type: 'ephemeral' } }, { type: 'text', text: task + (pick ? `\n\n# 답하는 형식\nJSON의 "${pick}" 칸만 채우고 나머지 칸은 모두 null로 둔다.` : '') }];
}

/* ================= 콘텐츠: 대본 평가 / 소재 추천 / 대본 생성 / 채점 ================= */
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
// 노션 페이지는 "1. 대본"과 "2. 편집"(같은 글 + 편집 메모) 두 구역이라, AI에게는 대본 구역만 보냄
const scriptPart = (body) => {
  const t = String(body || '');
  const m = t.match(/^[ \t]*\d+\.[ \t]*편집[ \t]*$/m);
  return (m ? t.slice(0, m.index) : t).replace(/^[ \t]*\d+\.[ \t]*대본[ \t]*$/m, '').trim();
};
const clip = (t, n) => (t.length > n ? t.slice(0, n) + '…(이하 생략)' : t);
// 같은 대본 묶음에서 영상과 연결된 것들의 성적 요약 + 잘된 대본 + 최근 확정 대본
async function sourceContext(source) {
  const all = await db.sourceScripts(source);
  const withBody = all.filter((s) => s.body && scriptPart(s.body).length > 80);
  const linked = withBody.filter((s) => s.video);
  const byViews = [...linked].sort((a, b) => b.video.views - a.video.views);
  return {
    all, linked, byViews, recent: withBody.slice(0, 12),
    bench: { videos: linked.length, median_views: median(linked.map((s) => s.video.views)), median_revenue_krw: median(linked.map((s) => s.video.revenue)), top10pct_views: byViews[Math.floor(byViews.length * 0.1)]?.video.views ?? null },
  };
}
// 참고 대본: 조회수 상위 4개 + 가장 최근 확정본 5개 (겹치면 한 번만). 지식 베이스의 "최근 확정 대본 5개 이상을 읽는다" 규칙
function referenceScripts(ctx, limitChars) {
  const picked = new Map();
  ctx.byViews.slice(0, 4).forEach((x) => picked.set(x.id, { why: '조회수 상위', x }));
  ctx.recent.forEach((x) => { if (picked.size < 9 && !picked.has(x.id)) picked.set(x.id, { why: '최근 확정본', x }); });
  return [...picked.values()].map(({ why, x }) => ({ title: x.title, why, views: x.video?.views ?? null, edited: (x.edited || '').slice(0, 10), script: clip(scriptPart(x.body), limitChars) }));
}

// 이 채널에서 실제로 무엇이 조회수와 같이 움직였는지(코드 집계) + 지금까지의 실험 결과. AI 작업들이 같은 근거를 보게 함
async function evidenceFor(source) {
  const src = sourceInfo(source);
  const a = await analysis.analyze(src);
  const exps = analysis.experimentsFor(await analysis.experiments(NOTION_SOURCES), source);
  return { analyzed: a, insights: analysis.insightsFor(a), past_experiments: exps, lists: { content_types: analysis.CONTENT_TYPES[src.channel], hook_types: analysis.HOOK_TYPES, themes: analysis.THEMES[src.channel] } };
}
const EVIDENCE_RULES = `# 근거를 쓰는 법 (조회수가 목적이다)
- channel_data_insights는 이 채널의 실제 성적을 코드로 집계한 값이다. 일반적인 유튜브 상식이나 기준 문서의 규칙보다, 이 숫자가 보여주는 것을 우선한다. 규칙과 숫자가 어긋나면 어긋난다고 말한다.
- 숫자는 "같이 나타났다"는 뜻이지 원인의 증명이 아니다. 묶음의 영상 수가 적으면(10개 안팎) 그렇다고 밝히고 확신을 낮춘다.
- 조회수는 소수의 영상에 몰린다. 보통 조회수(typical)와 터질 확률(hit_rate)을 구분해서 본다.
- past_experiments는 지금까지 시험한 가설과 결과다. 영상 한 편의 결과는 약한 증거다. 지지된 것은 유지하고, 반박된 것은 같은 방식으로 반복하지 않는다.`;

const ReviewSchema = z.object({
  verdict: z.string().describe('한 줄 결론: 이 영상이 같은 채널의 비슷한 영상에 비해 어땠고 가장 유력한 이유가 무엇인지. 70자 이내'),
  drivers: z.array(z.object({
    claim: z.string().describe('조회수를 올렸거나 내린 요인에 대한 가설. 50자 이내'),
    evidence: z.string().describe('그렇게 보는 근거. 주어진 숫자(묶음별 성과, 평균 시청 비율, 상대 성과 등)를 인용. 90자 이내'),
    confidence: z.enum(['높음', '보통', '낮음']),
  })).describe('영향이 큰 순서로 최대 3개. 소재·유형·훅·유지율 수준의 요인을 먼저 본다'),
  keep: z.array(z.string()).describe('다음 영상에서도 유지할 것. 근거 숫자와 함께. 최대 2개, 각 70자 이내'),
  next_experiment: z.object({
    hypothesis: z.string().describe('다음 영상에서 시험해볼 가설 하나. "~하면 ~가 오른다" 형태. 70자 이내'),
    change: z.string().describe('구체적으로 무엇을 어떻게 바꿀지. 70자 이내'),
    metric: z.enum(['7일 조회수', '평균 시청 비율']),
  }),
  experiment_result: z.string().describe('이 대본에 업로드 전 가설이 기록돼 있었다면 그 결과 해석(지지/반박/보류와 이유, 한 편의 결과라는 한계 포함). 없었으면 빈 문자열'),
  script_fixes: z.array(z.object({
    before: z.string().describe('대본에 실제로 있는 문장 그대로'),
    after: z.string().describe('고친 문장. 채널 말투 그대로'),
    why: z.string().describe('이 수정이 시청 유지나 클릭에 어떤 영향을 줄 것으로 보는지. 50자 이내'),
  })).describe('문장 수준 수정. 조회수에 영향이 있을 것만, 최대 2개'),
});
const REVIEW_TASK = `# 지금 할 일: 올라간 영상의 회고
채널 주인의 목적은 조회수를 올리는 것이다. 이 영상이 왜 이 조회수였는지, 다음 영상에서 무엇을 바꾸면 조회수가 오를지를 답한다. 문장 다듬기는 부수적이다.

${EVIDENCE_RULES}

순서:
1. 관측: 이 영상의 조회수, 7일 조회수, 평균 시청 비율을 채널 보통과 같은 유형·주제·훅 묶음의 보통에 견준다.
2. 해석: 무엇이 올렸거나 내렸는지 가설을 세운다. 소재·주제 선택 → 유형과 훅 → 유지율(중반 이탈) → 문장 순으로 큰 요인부터 본다. 대본 밖의 요인(업로드 시점, 썸네일, 알고리즘)일 수 있는 부분은 대본 탓으로 단정하지 않는다.
3. 다음 실험: 한 가지만 바꾸는 가설을 낸다. 한 번에 여러 가지를 바꾸면 무엇이 효과였는지 알 수 없다.
- 영상과 연결되지 않은 대본은 성적이 없다. 그 사실을 결론에 밝히고, 같은 묶음의 과거 성적으로 기대치만 말한다.
- 답은 한국어 해요체로 쓴다. 고친 문장(after)만 채널 말투를 따른다.`;
async function reviewScript(id) {
  const s = await db.getScript(id);
  if (!s) throw new Error('대본을 찾을 수 없습니다');
  if (!s.body || scriptPart(s.body).length < 30) throw new Error('대본 본문이 비어 있습니다. 노션 대본 백업을 먼저 하세요');
  const ev = await evidenceFor(s.source);
  const row = (await analysis.rows(sourceInfo(s.source))).find((r) => r.id === id) || null;
  const tags = row?.tags || ((await db.getSetting('script_tags')) || {})[id] || null;
  const pickGroup = (list, name) => list.find((g) => g.name === name) || null;
  const exp = (await analysis.experiments(NOTION_SOURCES)).find((e) => e.script_id === id) || null;
  const ctx = await sourceContext(s.source);
  const refs = ctx.byViews.filter((x) => x.id !== id).slice(0, 2).map((x) => ({ title: x.title, views: x.video.views, script: clip(scriptPart(x.body), 2000) }));
  const out = await askClaude({
    system: kbSystem(s.source, REVIEW_TASK), schema: ReviewSchema, ...(await presetOf()).other,
    user: JSON.stringify({
      channel: s.source,
      script: { title: s.title, body: clip(scriptPart(s.body), 12000), tags },
      this_video: row ? { title: s.video.title, uploaded: row.date, views: row.views, views_first_7_days: row.v7, vs_channel_typical_same_period: row.rel == null ? null : Math.round(row.rel * 100) / 100, avg_view_pct: row.avgViewPct, avg_view_sec: row.avgViewSec, likes: row.likes, comments: row.comments, shares: row.shares, subscribers_gained: row.subs, thumbnail_ctr_pct: row.ctr } : null,
      same_group_results: tags ? { content_type: pickGroup(ev.analyzed.by_type, tags.content_type), theme: pickGroup(ev.analyzed.by_theme, tags.theme), hook_type: pickGroup(ev.analyzed.by_hook, tags.hook_type) } : null,
      channel_data_insights: ev.insights, past_experiments: ev.past_experiments,
      pre_upload_experiment_for_this_script: exp ? { hypothesis: exp.experiment?.hypothesis, changed: exp.experiment?.changed, metric: exp.experiment?.metric, expected_range_7day_views: exp.prediction ? [exp.prediction.low, exp.prediction.high] : null, code_verdict: exp.outcome, status: exp.status } : null,
      top_scripts_in_this_channel: refs,
    }),
  });
  out.data = { ...out.data, drivers: out.data.drivers.slice(0, 3), keep: out.data.keep.slice(0, 2), script_fixes: out.data.script_fixes.slice(0, 2), version: 2 };
  await db.saveReview(id, out);
  return out;
}

const TopicsSchema = z.object({
  topics: z.array(z.object({
    title: z.string().describe('영상 제목 후보. 채널 문서의 제목 규칙(길이, 형식)을 지킨다'),
    content_type: z.string().describe('채널 문서의 콘텐츠 유형 중 하나. 문서가 없으면 빈 문자열'),
    target: z.enum(['1만', '10만', '100만']).describe('조회수 단계 기준으로 이 소재가 노릴 수 있는 단계'),
    angle: z.string().describe('한 문장으로 말하는 갈등·모순 또는 각도. 60자 이내'),
    why: z.string().describe('channel_data_insights의 어떤 숫자가 이 소재를 뒷받침하는지. 묶음 이름과 숫자 포함, 90자 이내'),
    theme: z.string().describe('lists.themes 중 하나'),
    basis: z.enum(['내 채널 성적', '외부 참고', '둘 다']).describe('이 소재의 근거가 어디서 왔는지'),
    reference: z.string().describe('outside_hits에서 참고한 영상의 title을 그대로. 참고하지 않았으면 빈 문자열'),
    needs_facts: z.string().describe('대본을 쓰기 전에 확인해야 할 사실. 없으면 빈 문자열'),
  })).describe('정확히 5개'),
});
const TOPICS_TASK = `# 지금 할 일: 다음에 만들 소재 5개 제안
${EVIDENCE_RULES}

- 5개 중 3~4개는 성과가 좋은 묶음(유형·주제·훅)의 연장선에서, 1~2개는 아직 영상 수가 적어 판단이 안 서는 묶음을 시험하는 소재로 낸다. 어느 쪽인지 why에 밝힌다.
- 채널 문서의 "소재 선정" 기준과 조회수 단계 기준으로 고른다. 대중성 기준을 못 넘는 소재를 억지로 100만용으로 포장하지 않고 1만 목표로 분류한다.
- 실제 성적 데이터에서 잘된 영상의 공통점을 찾아 그 연장선에서 제안하고, 성적이 낮았던 방향은 피한다.
- 이미 다룬 제품·선수·사건은 제외하거나, 겹치지 않는 각도일 때만 제안한다(기존 제목 목록 확인).
- 실존 인물·제품·사건은 확실히 아는 범위에서만 제안하고, 확인이 필요한 부분은 needs_facts에 적는다.
- outside_hits는 같은 분야의 다른 채널에서 최근 2주 안에 그 채널 평소보다 유독 잘된 영상이다(times_channel_typical = 그 채널 평소 조회수의 몇 배). 제목과 숫자뿐이라 왜 잘됐는지는 알 수 없으니, "지금 이 소재가 먹힌다"는 참고로만 쓴다. 5개 중 최대 2개까지 여기서 착안할 수 있고, 그때는 그대로 베끼지 않고 이 채널의 강점과 형식으로 바꿔 제안하며 reference에 그 영상 제목을 적는다. outside_hits가 비어 있으면 내 채널 성적만으로 제안한다.
- 사용자가 방향을 적어줬다면 그 방향 안에서 제안한다.`;
async function suggestTopics(source, direction, preset) {
  const ctx = await sourceContext(source);
  if (ctx.linked.length < 5) throw new Error('이 채널은 영상과 연결된 대본이 5개 미만이라 성적을 근거로 추천하기 어렵습니다');
  const row = (x) => ({ title: x.video.title, views: x.video.views, revenue_krw: x.video.revenue, uploaded: x.video.date });
  const recent = [...ctx.linked].sort((a, b) => (b.video.date || '').localeCompare(a.video.date || '')).slice(0, 20);
  const ev = await evidenceFor(source);
  // 채널 파인더가 모은 "내 분야에서 요즘 터진 남의 영상". 이 묶음의 유튜브 채널이 연결돼 있고 분야 키워드가 있을 때만
  const mine = channelOfSource(source, await connectedChannels());
  const hits = mine ? await finder.nicheHits(mine.channelId, 14, 12).catch(() => []) : [];
  const link = (h) => (h.long ? 'https://www.youtube.com/watch?v=' : 'https://www.youtube.com/shorts/') + h.id;
  const out = await askClaude({
    system: kbSystem(source, TOPICS_TASK), schema: TopicsSchema, ...(await presetOf(preset)).other,
    user: JSON.stringify({ channel: source, outside_hits: hits.map((h) => ({ title: h.title, channel: h.channel.title, format: h.long ? 'long' : 'short', views: h.views, times_channel_typical: h.vsAvg == null ? null : Math.round(h.vsAvg * 10) / 10, uploaded: h.publishedAt.slice(0, 10) })), direction_from_user: direction || null, channel_data_insights: ev.insights, past_experiments: ev.past_experiments, lists: ev.lists, channel_benchmark: ctx.bench, top_videos: ctx.byViews.slice(0, 20).map(row), lowest_videos: ctx.byViews.slice(-8).map(row), recent_uploads: recent.map(row), all_existing_titles: ctx.all.map((x) => x.title).slice(0, 300) }),
  });
  out.data = { topics: out.data.topics.slice(0, 5).map((t) => { const h = t.reference && hits.find((x) => x.title === t.reference); return h ? { ...t, reference_url: link(h), reference_note: `${h.channel.title} · 조회수 ${h.views.toLocaleString()}${h.vsAvg ? ` · 평소의 ${h.vsAvg.toFixed(1)}배` : ''}` } : { ...t, reference: '' }; }), outside_hits_used: hits.length };
  await db.logAi('topics', out, { source });
  return out;
}

// ① 사실 조사 (웹 검색). 지식 베이스: "쓰기 전에 검색하고, 확인한 것과 못 한 것을 구분한다"
const RESEARCH_TASK = `# 지금 할 일: 대본을 쓰기 전 사실 조사
웹 검색으로 이 소재의 사실을 확인하고, 대본 작가가 그대로 쓸 수 있는 사실 정리를 만든다. 대본은 쓰지 않는다.

채널 문서의 "사실 검증" 항목과 공통 원칙 4번을 따른다. 특히:
- 인물·제품·수치·날짜·가격·순위는 출처를 확인한다. 가격은 기준 시점과 구매 경로를 함께 적는다.
- 커뮤니티 반응이 필요한 소재는 커뮤니티 글을 여러 개 찾는다. 글 하나뿐이면 그렇다고 적는다.
- "처음", "유일", "모두" 같은 말을 뒷받침할 근거가 있는지 따로 본다.
- 사용자가 준 자료는 사용자가 확인한 것으로 보되, 검색 결과와 어긋나면 어긋난다고 적는다.

검색하는 법:
- 해외 제품·인물·회사는 영어로, 국내 반응·가격은 한국어로 검색한다. 검색어는 구체적으로 쓴다(제품명 + 확인하려는 것).
- 앵글의 핵심이 되는 사실(이 소재가 성립하는 전제)을 가장 먼저 확인한다. 검색 횟수가 한정돼 있으니 중요한 것부터 쓴다.
- 공식 사이트, 위키, 전문 리뷰, 커뮤니티를 섞어 서로 다른 출처로 교차 확인한다.

아래 형식의 한국어 글로 답한다(1,200자 이내, 군더더기 없이, 문장은 "~다"로 끝낸다).
## 확인한 사실
- 사실 한 줄 (출처: URL)
## 확인하지 못했거나 출처가 약한 것
- 내용과 이유
## 대본에서 조심할 표현
- 과장되기 쉬운 지점, 댓글에서 반박당할 지점
## 쓸 만한 각도
- 조사하면서 발견한, 훅이 될 만한 모순·사건 한두 개`;
async function researchTopic({ source, topic, angle, notes, preset }) {
  const cfg = (await presetOf(preset)).research;
  const out = await askClaude({
    system: kbSystem(source, RESEARCH_TASK), search: cfg.searches, model: cfg.model, effort: cfg.effort,
    user: JSON.stringify({ channel: source, topic, angle: angle || null, facts_and_notes_from_user: notes || null, today: ymd(new Date()) }),
  });
  await db.logAi('research', out, { source, topic });
  return out;
}

// ② 대본 쓰기
const ScriptSchema = z.object({
  title: z.string().describe('영상 제목. 채널 문서의 제목 규칙(길이·형식)을 지킨다'),
  content_type: z.string().describe('채널 문서의 콘텐츠 유형 중 하나. 문서가 없으면 빈 문자열'),
  hooks: z.array(z.object({
    text: z.string().describe('첫 문장'),
    kind: z.string().describe('어떤 방식의 훅인지 한두 단어 (예: 모순, 의심, 숫자, 통념 뒤집기)'),
    score: z.number().int().describe('이 채널에서 통할 가능성 1~10'),
    why: z.string().describe('근거. 훅 원칙·벤치마크·반려된 훅과 연결해서, 60자 이내'),
  })).describe('서로 다른 방식의 첫 문장 후보 3~4개, 추천 순'),
  script: z.string().describe('추천 훅으로 시작하는 전체 대본. 읽는 그대로의 말. 채널 문서의 구조와 문단 나눔을 따른다. 롱폼은 "## 오프닝" 같은 섹션 제목 줄을 채널 문서 형식대로 넣는다'),
  benchmark_check: z.array(z.object({
    step: z.string().describe('채널 문서의 대본 구조 단계 이름'),
    line: z.string().describe('그 단계에 해당하는 이 대본의 문장(짧게 인용). 없으면 "없음"'),
  })).describe('벤치마크 구조와 한 단계씩 대조. 최대 8줄'),
  facts_used: z.array(z.object({
    claim: z.string().describe('대본에 들어간 사실 주장'),
    basis: z.string().describe('근거: 조사 결과의 출처 URL, "사용자 제공", 또는 "미확인"'),
  })).describe('대본에 쓴 사실 주장 전부'),
  check_before_use: z.array(z.string()).describe('업로드 전에 확인해야 할 것(미확인 사실, 날짜에 묶인 숫자, 가격 재확인 등). 없으면 빈 배열'),
  comment_risks: z.array(z.string()).describe('댓글에서 반박당할 수 있는 지점. 최대 3개'),
  theme: z.string().describe('lists.themes 중 하나'),
  hook_type: z.string().describe('추천 훅의 방식. lists.hook_types 중 하나'),
  why_this_way: z.array(z.object({
    choice: z.string().describe('이 대본에서 한 선택(유형, 훅 방식, 구조, 길이 등). 40자 이내'),
    evidence: z.string().describe('그 선택을 뒷받침하는 channel_data_insights 또는 past_experiments의 숫자. 80자 이내'),
  })).describe('잘된 영상에서 배워 그대로 가져온 것. 최대 4개'),
  experiment: z.object({
    hypothesis: z.string().describe('이번 대본에서 시험하는 개선 가설 하나. "~하면 ~가 오른다" 형태. 70자 이내'),
    changed: z.string().describe('평소(잘된 대본들)와 다르게 한 한 가지. 대본의 어느 부분인지 포함. 70자 이내'),
    kept: z.string().describe('비교가 되도록 평소대로 유지한 것. 60자 이내'),
    metric: z.enum(['7일 조회수', '평균 시청 비율']).describe('훅·제목·소재 가설이면 7일 조회수, 중반 구조·길이 가설이면 평균 시청 비율'),
    why_worth_testing: z.string().describe('이 가설을 고른 이유. 데이터에서 본 약점이나 기회. 80자 이내'),
  }),
});
const SCRIPT_TASK = `# 지금 할 일: 새 대본 작성
${EVIDENCE_RULES}

# 학습 + 실험 (이 대본의 핵심)
조회수를 장기적으로 올리려면 매 대본이 두 가지를 해야 한다.
1. 학습한 것을 쓴다: 성과가 좋았던 묶음의 요소(유형, 훅 방식, 구조, 길이)를 가져오고, 무엇을 어떤 숫자 때문에 가져왔는지 why_this_way에 적는다.
2. 한 가지를 시험한다: 데이터에서 보이는 약점이나 기회 하나를 골라 평소와 다르게 써 본다. 나머지는 평소대로 둬야 결과를 비교할 수 있다. 무엇을 바꿨고 무엇을 유지했는지 experiment에 적는다. 한 번에 한 가지만 바꾼다.
- 과거 실험에서 지지된 것은 "학습한 것"으로 취급해 유지하고, 반박된 가설은 다시 시험하지 않는다.
- 시험할 가설은 대본으로 바꿀 수 있는 것(첫 문장 방식, 정보 공개 순서, 중반 전환, 길이, 마무리)에서 고른다. 썸네일이나 업로드 시간처럼 대본 밖의 것은 고르지 않는다.

위 기준 문서의 채널 규칙(구조, 말투, 제목, 길이, 금지 사항)을 그대로 적용해서 대본을 쓴다. 참고 대본은 노션의 확정 대본이고 채널 주인이 직접 쓴 글이다. 새 대본은 주인이 쓴 것처럼 읽혀야 한다.

순서:
1. 채널 문서의 "시작 전에 반드시 할 일"을 주어진 자료(참고 대본, 벤치마크, 기존 제목 목록, 사실 조사)로 수행한다.
2. 첫 문장 후보를 서로 다른 방식으로 3~4개 만든다. 공통 원칙 3번(결말을 첫 문장에 다 말하지 않는다, 모순 또는 빈칸, 제목과 같은 정보로 시작하지 않는다)을 통과한 것만 낸다. 반려된 훅과 같은 실수를 하지 않는다.
3. 추천 훅으로 대본을 쓰고, 벤치마크 구조와 한 단계씩 대조한다.
4. 문장 단위로 사실을 다시 대조한다.

사실에 관한 규칙(가장 자주 틀린 부분):
- 사실 조사 결과와 사용자가 준 자료에 있는 내용만 사실로 쓴다. 거기 없는 인물·제품·수치·사건은 쓰지 않거나, 꼭 필요하면 문장 안에 [확인 필요]를 붙이고 check_before_use에 적는다.
- 사실 조사가 없으면(검색을 끈 경우) 당신의 기억은 틀릴 수 있으니, 구체적인 수치·날짜·가격은 모두 [확인 필요]로 표시한다.
- 근거가 글 하나면 범위를 좁혀 쓴다. 과장 단어(통째로, 아무도, 최초, 유일, 모두, 처음으로)는 근거가 있을 때만 쓴다.

수정 요청이 있으면 이전 대본에서 요청된 부분만 고치고 나머지 문장은 그대로 둔다(사용자가 줄인 부분을 다시 늘리지 않는다).
대본에는 읽을 말만 넣는다. 장면 지시·편집 메모는 넣지 않는다(편집 칸은 따로 만든다).`;
async function writeScript({ source, topic, angle, contentType, notes, research, previous, feedback, preset }) {
  const ctx = await sourceContext(source);
  const long = sourceInfo(source).format === 'long';
  const refs = referenceScripts(ctx, long ? 5000 : 2500);
  if (!refs.length) throw new Error('이 채널은 참고할 대본이 없습니다. 노션 대본 백업과 유튜브 동기화를 먼저 하세요');
  const ev = await evidenceFor(source);
  const out = await askClaude({
    system: kbSystem(source, SCRIPT_TASK, 'script'), schema: KbSchema, pick: 'script', ...(await presetOf(preset)).script,
    user: JSON.stringify({
      channel: source, topic, angle: angle || null, content_type_hint: contentType || null,
      channel_data_insights: ev.insights, past_experiments: ev.past_experiments, lists: ev.lists,
      facts_and_notes_from_user: notes || null, fact_research: research || null,
      previous_draft: previous || null, revision_request: feedback || null,
      reference_scripts_from_notion: refs, existing_titles_in_this_channel: relatedTitles(ctx.all, topic, angle || ''),
    }),
  });
  out.data = { ...out.data, hooks: out.data.hooks.slice(0, 4) };
  out.references = refs.map((r) => ({ title: r.title, why: r.why }));
  // 예상 범위는 AI가 아니라 비슷한 과거 영상의 실제 7일 조회수로 계산
  out.prediction = await analysis.analogs(sourceInfo(source), out.data);
  out.channel_typical_avg_view_pct = ev.analyzed.overall.median_avg_view_pct;
  await db.logAi(previous ? 'script_revise' : 'script', out, { source, topic });
  return out;
}

// ③ 채점 + 예측 조회수 (kb/40_scoring_rubric.json, kb/60_prediction_calibration.md)
const ScoreSchema = z.object({
  gates: z.array(z.object({ id: z.string(), pass: z.boolean(), evidence: z.string().describe('통과·실패 근거. 60자 이내') })).describe('점수표의 게이트 전부'),
  items: z.array(z.object({ id: z.string(), score: z.number().int(), evidence: z.string().describe('evidence_required에 맞는 근거. 60자 이내') })).describe('점수표의 항목 전부'),
  fix_suggestions: z.array(z.string()).describe('점수가 낮은 항목을 올리는 구체적인 수정 제안. 최대 4개, 각 80자 이내'),
  unverified: z.array(z.string()).describe('확인되지 않은 채 대본에 남아 있는 주장. 없으면 빈 배열'),
});
const SCORE_TASK = `# 지금 할 일: 기준 문서 점검
아래 점수표로 대본이 채널 기준 문서를 지켰는지 점검한다. 이 점수는 조회수 예측이 아니라 규칙 준수 점검이다. 쓴 사람이 아니라 검수자의 눈으로, 후하게 주지 않는다.
- 항목마다 anchors의 0 / half / full 기준에 비춰 0~max 사이 정수로 매긴다. 근거(evidence_required)를 댈 수 없으면 max의 절반을 넘기지 않는다.
- 게이트는 verify에 적힌 방법으로 판정한다. 주어진 자료(읽은 참고 대본 목록, 벤치마크 대조, 사실 근거)로 확인되지 않으면 실패다.
- 사실 근거가 "미확인"이거나 [확인 필요]가 남아 있으면 사실 관련 항목과 게이트에 반영한다.
- 총점·등급·예측은 계산하지 않는다(코드가 계산한다).
- 중복 여부는 주어진 기존 제목 목록(existing_titles_in_this_channel)으로 직접 확인해서 판정한다.
- 댓글 반박 지점과 업로드 전 확인 목록은 comment_risks, check_before_use로 주어진다. 보고가 있으면 있는 것으로 본다.
- 편집 칸·촬영처럼 대본 다음 단계에서 만드는 산출물을 묻는 항목은 아직 만들 차례가 아니므로 만점의 절반을 주고 evidence에 "다음 단계(보류)"라고 적는다.`;
const sum = (a) => a.reduce((x, y) => x + y, 0);
async function scoreScript({ source, title, script, contentType, facts, benchmarkCheck, references, research, checkBeforeUse, commentRisks, topic, preset }) {
  const src = sourceInfo(source);
  const rubric = src.kb && RUBRIC.channels[src.kb];
  if (!rubric) throw new Error(`${source} 채널은 아직 점수표가 없습니다`);
  const out = await askClaude({
    system: [...kbSystem(source, SCORE_TASK, 'score'), { type: 'text', text: '# 점수표\n' + JSON.stringify({ scoring_method: RUBRIC.scoring_method, gates: rubric.gates, categories: rubric.categories }) }],
    schema: KbSchema, pick: 'score', ...(await presetOf(preset)).score,
    user: JSON.stringify({ channel: source, content_type: contentType || null, title, script, reference_scripts_read_before_writing: references || [], benchmark_check: benchmarkCheck || [], facts_used: facts || [], fact_research: research || null, check_before_use: checkBeforeUse || [], comment_risks: commentRisks || [], existing_titles_in_this_channel: relatedTitles(await db.sourceScripts(source), title, topic || '') }),
  });
  const d = out.data;
  const byId = Object.fromEntries(d.items.map((i) => [i.id, i]));
  const categories = rubric.categories.map((c) => {
    const items = c.items.map((it) => ({ id: it.id, question: it.question, max: it.max, score: Math.max(0, Math.min(it.max, byId[it.id]?.score ?? 0)), evidence: byId[it.id]?.evidence || '(채점 누락)' }));
    return { id: c.id, name: c.name, score: sum(items.map((i) => i.score)), max: sum(items.map((i) => i.max)), items };
  });
  const gateById = Object.fromEntries(d.gates.map((g) => [g.id, g]));
  // 기계적으로 확인되는 필수 조건은 AI 판정 대신 코드로 판정 (AI끼리 판정이 엇갈리는 것을 실제로 확인함)
  const byCode = {
    G_APPROVAL: () => ({ pass: true, evidence: '이 화면은 "노션에 추가" 버튼을 눌러야만 노션에 씀 (코드로 확인)' }),
    G_PRECHECK: () => { const n = (references || []).length, b = (benchmarkCheck || []).length; return { pass: n >= 5 && b > 0, evidence: `참고 대본 ${n}개를 읽고 구조 대조 ${b}줄을 냄 (코드로 확인)` }; },
    G_TITLE_FORMAT: () => {
      const lines = String(title).split('/').map((l) => l.replace(/\s/g, '').length);
      const ok = lines.length === 2 && lines[0] + lines[1] <= 20 && lines[0] >= 7 && lines[0] <= 9 && lines[1] >= 9 && lines[1] <= 11;
      return { pass: ok, evidence: lines.length === 2 ? `윗줄 ${lines[0]}자, 아랫줄 ${lines[1]}자, 합 ${lines[0] + lines[1]}자 (코드로 계산)` : '제목이 "/"로 두 줄로 나뉘어 있지 않음 (코드로 확인)' };
    },
  };
  const gates = rubric.gates.map((g) => ({ id: g.id, check: g.check, on_fail: g.on_fail, pass: gateById[g.id]?.pass ?? false, evidence: gateById[g.id]?.evidence || '(판정 누락)', ...(byCode[g.id] ? byCode[g.id]() : {}) }));
  const failed = gates.filter((g) => !g.pass);
  const raw = sum(categories.map((c) => c.score));
  const total = failed.length ? Math.min(raw, 59) : raw; // 게이트가 하나라도 실패하면 59점으로 제한
  const band = RUBRIC.grade_bands.find((b) => total >= b.min);
  const allItems = categories.flatMap((c) => c.items);
  const weakest = [...allItems].sort((a, b) => a.score / a.max - b.score / b.max).slice(0, 3);

  // 예상 조회수는 여기서 계산하지 않음. 점수와 조회수의 관계가 검증되지 않았기 때문에,
  // 예상 범위는 대본 작성 단계에서 "비슷한 과거 영상의 실제 7일 조회수"로 따로 냄 (analysis.analogs)
  const prediction = null;
  out.data = { rubric_version: RUBRIC.version, total, raw_total: raw, grade: band.grade, grade_meaning: band.meaning, status: failed.length ? 'revise' : 'ready', gates, categories, weakest, fix_suggestions: d.fix_suggestions.slice(0, 4), unverified: d.unverified, prediction };
  await db.logAi('score', out, { source, title, total });
  return out;
}

// ④ 편집 칸 만들기 (쇼츠: 2~4어절 자막 조각 + 장면 메모). 롱폼은 대본을 그대로 복사하므로 AI를 쓰지 않음
const EditSchema = z.object({ edit: z.string().describe('편집 칸 전체. 한 줄에 자막 조각 하나, 장면 메모는 괄호 줄') });
const EDIT_TASK = `# 지금 할 일: 노션 "2. 편집" 칸 만들기
채널 문서의 "노션 페이지 형식"과 "편집 원칙"대로 확정 대본을 편집 칸으로 옮긴다.
- 대본을 2~4어절로 끊어 한 줄씩 적는다. 글자는 대본과 정확히 일치해야 한다(고치거나 빼지 않는다).
- 묶음마다 필요한 장면을 괄호 줄로 적는다. 채널 문서에 나온 장면 메모 표현을 쓴다.
- 소스 영상 제목과 분초는 지어내지 않는다. 사용자가 채울 자리이므로 적지 않는다.
- 대본의 문단이 바뀌는 곳에는 빈 줄을 둔다.`;
async function makeEditSection({ source, script, preset }) {
  const out = await askClaude({ system: kbSystem(source, EDIT_TASK, null, true), schema: EditSchema, ...(await presetOf(preset)).other, user: JSON.stringify({ channel: source, confirmed_script: script }) });
  await db.logAi('edit_section', out, { source });
  return out;
}

// 기준 문서를 읽는 작업들이 같이 쓰는 답안 형식. 답안 형식이 요청마다 다르면 그 앞의 기준 문서를
// 매번 정가로 다시 읽게 되는 것을 실제 호출로 확인해서, 한 형식에 칸을 나눠 두고 작업마다 한 칸만 채우게 함
// (다섯 작업을 한 형식에 다 넣으면 API가 형식이 너무 크다고 거절해서, 연달아 실행되는 대본 작성과 채점만 묶음)
const KbSchema = z.object({ script: ScriptSchema.nullable(), score: ScoreSchema.nullable() });

// 중복 확인용: 기존 제목 전부가 아니라 소재와 낱말이 겹치는 제목 + 최근 제목만 보냄
function relatedTitles(all, ...texts) {
  const words = [...new Set(texts.join(' ').toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || [])].filter((w) => !['키보드', '선수', '수영', '이유', '방법', '가지', '영상'].includes(w));
  const hit = all.filter((x) => { const t = x.title.toLowerCase(); return words.some((w) => t.includes(w)); }).map((x) => x.title);
  return { overlapping_with_this_topic: hit.slice(0, 40), most_recent: all.slice(0, 25).map((x) => x.title), note: `전체 ${all.length}개 중 소재와 낱말이 겹치는 제목과 최근 제목만 추림` };
}

// 노션 대본 DB에 새 페이지 추가. 사용자가 화면에서 "노션에 추가"를 눌렀을 때만 실행됨
async function notionWrite(pathname, method, body) {
  const r = await fetch('https://api.notion.com/v1' + pathname, { method, headers: { Authorization: `Bearer ${NOTION_TOKEN}`, 'Notion-Version': '2022-06-28', 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) {
    if (j.code === 'restricted_resource' || r.status === 403) throw new Error('노션 통합에 쓰기 권한이 없습니다. 노션 통합 설정에서 "콘텐츠 삽입"을 켜세요');
    throw new Error('노션 저장 실패: ' + (j.message || r.status));
  }
  await sleep(340);
  return j;
}
async function addToNotion({ source, title, script, edit, score, experiment, prediction, tags, channelTypicalAvgViewPct }) {
  const src = sourceInfo(source);
  const dbInfo = await notion(`/databases/${src.database}`);
  const titleProp = Object.entries(dbInfo.properties).find(([, v]) => v.type === 'title')?.[0];
  if (!titleProp) throw new Error('노션 DB에서 제목 속성을 찾지 못했습니다');
  const text = (t, ann) => ({ type: 'text', text: { content: t }, ...(ann ? { annotations: ann } : {}) });
  // 기존 페이지와 같은 모양: 노란 배경의 번호 항목 "대본" / "편집"
  const label = (t) => ({ object: 'block', type: 'numbered_list_item', numbered_list_item: { rich_text: [text(t)], color: 'yellow_background' } });
  const blocks = (body) => body.split(/\n/).map((l) => l.trimEnd()).flatMap((l) => {
    const h = l.match(/^##\s+(.+)$/);
    if (h) return [{ object: 'block', type: 'heading_2', heading_2: { rich_text: [text(h[1])] } }];
    return (l.length ? l.match(/[\s\S]{1,1900}/g) : ['']).map((c) => ({ object: 'block', type: 'paragraph', paragraph: { rich_text: c ? [text(c)] : [] } }));
  });
  const children = [label('대본'), ...blocks(script)];
  if (edit?.trim()) children.push({ object: 'block', type: 'paragraph', paragraph: { rich_text: [] } }, label('편집'), ...blocks(edit));
  const page = await notionWrite('/pages', 'POST', { parent: { database_id: src.database }, properties: { [titleProp]: { title: [text(title)] } }, children: children.slice(0, 100) });
  for (let i = 100; i < children.length; i += 100) await notionWrite(`/blocks/${page.id}/children`, 'PATCH', { children: children.slice(i, i + 100) });
  if (db.enabled()) {
    await db.saveScripts([{ id: page.id, source, channel: src.channel, title, url: page.url, status: {}, edited: page.last_edited_time, body: `1. 대본\n\n${script}${edit?.trim() ? `\n\n2. 편집\n\n${edit}` : ''}` }]);
    // 업로드 전에 가설·예상 범위·점검 점수를 고정해서 남김. 올라간 뒤 실제 결과와 비교해 가설을 판정함 (나중에 고치지 않음)
    await db.sb('script_reviews', { method: 'POST', prefer: 'return=minimal', body: [{ script_id: page.id, model: null, cost_krw: 0, review: {
      kind: 'pre_upload', locked_at: new Date().toISOString(), title, tags: tags || null, experiment: experiment || null, prediction: prediction || null, channel_typical_avg_view_pct: channelTypicalAvgViewPct ?? null,
      ...(score ? { rubric_version: score.rubric_version, total: score.total, grade: score.grade, gates_failed: score.gates.filter((g) => !g.pass).map((g) => g.id) } : {}),
    } }] });
    if (tags?.content_type) { const all = (await db.getSetting('script_tags')) || {}; all[page.id] = { ...tags, subject: tags.subject || title }; await db.setSetting('script_tags', all); }
  }
  return { id: page.id, url: page.url };
}

async function runSync(days) {
  const out = { channels: [], daily: [], videos: [], reach: [], errors: [] };
  // 채널들을 동시에 동기화 (결과 순서는 연결 순서 유지)
  const list = await readJSON('youtube-tokens.json', []);
  const results = await Promise.allSettled(list.map((c) => syncChannel(c, days)));
  results.forEach((r, i) => {
    const c = list[i];
    if (r.status === 'rejected') return out.errors.push(`${c.title}: ${r.reason.message}`);
    out.channels.push({ id: c.channelId, name: c.title });
    out.daily.push(...r.value.daily); out.videos.push(...r.value.videos); out.reach.push({ name: c.title, ...r.value.reach });
  });
  if (db.enabled()) {
    try { await db.saveSync(out); await db.linkScripts().catch((e) => console.error('대본 연결 실패:', e.message)); }
    catch (e) { console.error(e); out.errors.push('Supabase 저장 실패: ' + e.message); }
  }
  return out;
}

/* ================= 대본 꼬리표 (유형·훅·주제) =================
 * 영상과 연결된 대본을 AI가 한 번씩 분류해 두고, 집계는 코드(lib/analysis.js)가 함.
 * 정해진 목록에서 고르는 단순 분류라 가장 싼 모델을 씀.
 */
const ChannelCatSchema = z.object({ items: z.array(z.object({ id: z.string(), category: z.string() })) });
const TagSchema = z.object({ items: z.array(z.object({ id: z.string(), content_type: z.string(), hook_type: z.string(), theme: z.string(), subject: z.string().describe('다루는 제품·인물·주제 이름. 20자 이내') })) });
async function tagStep(budgetMs = 40000) {
  const started = Date.now();
  const tags = (await db.getSetting('script_tags')) || {};
  const todo = [];
  for (const src of NOTION_SOURCES) for (const s of await db.sourceScripts(src.name)) if (s.video && s.body && !tags[s.id] && scriptPart(s.body).length > 80) todo.push({ src, s });
  let done = 0, krw = 0;
  const errors = [];
  for (let i = 0; i < todo.length && Date.now() - started < budgetMs; i += 24) {
    // 채널별로 8개씩 묶어 한 번에 3묶음까지 동시에
    const groups = {};
    todo.slice(i, i + 24).forEach((t) => (groups[t.src.name] ||= []).push(t));
    const batches = Object.values(groups).flatMap((g) => { const o = []; for (let k = 0; k < g.length; k += 8) o.push(g.slice(k, k + 8)); return o; });
    await Promise.all(batches.map(async (b) => {
      const ch = b[0].src.channel;
      try {
        const out = await askClaude({
          model: HAIKU, effort: 'low', schema: TagSchema,
          system: `유튜브 대본을 분류한다. 각 대본마다 아래 목록에서 정확히 하나씩 고른다. 목록에 없는 말은 쓰지 않고, 맞는 게 없으면 "기타"를 고른다.\n\ncontent_type(콘텐츠 유형): ${analysis.CONTENT_TYPES[ch].join(' / ')}\nhook_type(첫 문장이 시청자를 붙잡는 방식): ${analysis.HOOK_TYPES.join(' / ')}\ntheme(주제): ${analysis.THEMES[ch].join(' / ')}\n\n판단은 제목과 대본 앞부분으로 한다. id는 받은 그대로 돌려준다.`,
          user: JSON.stringify(b.map(({ s }) => ({ id: s.id, title: s.title, opening: scriptPart(s.body).slice(0, 600) }))),
        });
        krw += out.cost?.krw || 0;
        for (const it of out.data.items) {
          if (!b.some(({ s }) => s.id === it.id)) continue;
          const pickFrom = (list, v) => (list.includes(v) ? v : '기타');
          tags[it.id] = { content_type: pickFrom(analysis.CONTENT_TYPES[ch], it.content_type), hook_type: pickFrom(analysis.HOOK_TYPES, it.hook_type), theme: pickFrom(analysis.THEMES[ch], it.theme), subject: it.subject };
          done++;
        }
      } catch (e) { errors.push(e.message); }
    }));
    await db.setSetting('script_tags', tags);
    if (errors.length > 3) break;
  }
  const remaining = todo.length - done;
  if (done) await db.sb('coach_runs', { method: 'POST', prefer: 'return=minimal', body: [{ model: HAIKU, advice: { kind: 'tags', count: done }, cost_krw: krw }] });
  return { tagged: done, remaining, cost_krw: krw, errors: errors.slice(0, 3) };
}

/* ================= 라우팅 ================= */
const STATIC = { '/': 'index.html', '/index.html': 'index.html', '/app.js': 'app.js', '/content.js': 'content.js', '/band.js': 'band.js', '/analysis.js': 'analysis.js', '/audience.js': 'audience.js', '/style.css': 'style.css', '/finder': 'finder.html', '/finder.js': 'finder.js', '/finder.css': 'finder.css' };
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

// 매일 아침 자동 최신화의 작업별 마지막 결과 (수익·영상 / 노션 대본 / 댓글 / 채널 파인더)
async function autoLog(job, fn) {
  const started = Date.now(); let entry;
  try { const detail = await fn(); entry = { at: new Date().toISOString(), ok: !(detail?.errors?.length), sec: Math.round((Date.now() - started) / 1000), detail }; }
  catch (e) { entry = { at: new Date().toISOString(), ok: false, sec: Math.round((Date.now() - started) / 1000), error: e.message }; }
  try { await writeJSON('auto-log.json', { ...(await readJSON('auto-log.json', {})), [job]: entry }); } catch {}
  return entry;
}
const cronOk = (req) => !!process.env.CRON_SECRET && req.headers.authorization === `Bearer ${process.env.CRON_SECRET}`;

async function handler(req, res) {
  const url = new URL(req.url, originOf(req));
  const p = url.pathname;
  try {
    // --- 매일 자동 동기화 (Vercel Cron이 CRON_SECRET 을 달고 호출)
    if (p === '/api/cron/sync') {
      if (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return send(res, 401, { error: 'unauthorized' });
      return send(res, 200, await autoLog('sync', async () => { const out = await runSync(120); return { channels: out.channels.length, daily: out.daily.length, videos: out.videos.length, errors: out.errors }; }));
    }

    // --- 노션 대본 자동 백업 + 영상 연결 + 꼬리표 (콘텐츠 관리·조회수 분석 탭이 아침에 최신 상태가 되도록)
    if (p === '/api/cron/notion') {
      if (!cronOk(req)) return send(res, 401, { error: 'unauthorized' });
      return send(res, 200, await autoLog('notion', async () => {
        if (!NOTION_TOKEN) return { errors: ['노션 토큰 없음'] };
        const started = Date.now(); let saved = 0, remaining = 0, errors = [];
        do { const st = await backupStep(40000); saved += st.saved || 0; remaining = st.remaining || 0; errors = errors.concat(st.errors || []); if (!st.saved && remaining) break; } while (remaining > 0 && Date.now() - started < 200000);
        if (db.enabled()) await db.linkScripts().catch((e) => errors.push('영상 연결 실패: ' + e.message));
        let tagged = 0; if (aiConfigured() && db.enabled()) { try { for (let i = 0; i < 4; i++) { const t = await tagStep(30000); tagged += t.tagged || 0; if (!t.remaining || !t.tagged) break; } } catch (e) { errors.push('꼬리표 실패: ' + e.message); } }
        return { saved, remaining, tagged, errors: errors.slice(0, 5) };
      }));
    }

    // --- 댓글 자동 수집 + 요약 (매일. 요약은 새 댓글이 쌓였을 때만 다시 만듦)
    if (p === '/api/cron/comments') {
      if (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return send(res, 401, { error: 'unauthorized' });
      return send(res, 200, await autoLog('comments', async () => { const c = await comments.collect(35000); return { fetched: c.fetched, comments: c.comments, pending: c.pending, errors: c.errors || (c.ok ? [] : ['API 키 없음']), digests: c.ok && aiConfigured() ? await comments.digestAll() : [] }; }));
    }

    // --- 채널 파인더 자동 수집 (아침: 전체, 저녁: 숫자만)
    if (p === '/api/cron/finder') {
      if (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return send(res, 401, { error: 'unauthorized' });
      const mode = ['light', 'half', 'niche'].includes(url.searchParams.get('mode')) ? url.searchParams.get('mode') : 'full';
      const r = await autoLog('finder', async () => { const o = await finder.collect(mode); return { mode, added: o.added, channels: o.channels, units: o.units, errors: o.errors || [] }; });
      return send(res, 200, r);
    }

    // --- 누구나 볼 수 있는 소개·개인정보처리방침 페이지 (구글 로그인 앱을 게시하려면 이 두 주소가 필요함. 데이터는 전혀 없음)
    if (p === '/about' || p === '/privacy') return send(res, 200, PUBLIC_PAGES[p], 'text/html; charset=utf-8');

    // --- 로그인. 인터넷에 올렸는데 비밀번호가 없으면 아무것도 보여주지 않음
    if (ON_VERCEL && !PASSWORD) return send(res, 503, 'DASHBOARD_PASSWORD 환경변수를 설정하세요', 'text/plain; charset=utf-8');
    if (PASSWORD) {
      if (p === '/login') return send(res, 200, LOGIN_PAGE, 'text/html; charset=utf-8');
      if (p === '/api/login' && req.method === 'POST') {
        const { password } = await readBody(req);
        if (!samePassword(password)) { await sleep(700); return send(res, 401, { error: '비밀번호가 맞지 않습니다' }); }
        res.setHeader('Set-Cookie', sessionCookie(req, signSession(Date.now() + 30 * 864e5), 30 * 86400));
        return send(res, 200, { ok: true });
      }
      if (p === '/api/logout') { res.setHeader('Set-Cookie', sessionCookie(req, 'x', 0)); return send(res, 200, { ok: true }); }
      if (!loggedIn(req)) return p.startsWith('/api/') ? send(res, 401, { error: '로그인이 필요합니다' }) : redirect(res, '/login');
    }

    if (STATIC[p]) {
      const f = path.join(WEB, STATIC[p]);
      return send(res, 200, fs.readFileSync(f), MIME[path.extname(f)]);
    }

    if (p === '/api/status') {
      return send(res, 200, {
        google: { configured: !!(GOOGLE_ID && GOOGLE_SECRET), channels: (await readJSON('youtube-tokens.json', [])).map(({ channelId, title }) => ({ channelId, title })) },
        ai: { configured: aiConfigured(), model: AI_MODEL },
        supabase: { configured: db.enabled() },
        notion: { configured: !!NOTION_TOKEN, sources: (await activeSources()).map((s) => s.name), lastBackup: await readJSON('notion-backup-last.json', null) },
        auth: { enabled: !!PASSWORD },
        auto: await readJSON('auto-log.json', {}),
      });
    }

    // --- YouTube
    if (p === '/auth/google') {
      if (!GOOGLE_ID) return send(res, 400, '.env에 GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET을 먼저 넣으세요 (README 참고)', 'text/plain; charset=utf-8');
      return redirect(res, 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
        client_id: GOOGLE_ID, redirect_uri: redirectUri(req), response_type: 'code', scope: SCOPES,
        access_type: 'offline', prompt: 'consent select_account',
      }));
    }
    if (p === '/auth/google/callback') {
      const err = url.searchParams.get('error');
      if (err) return redirect(res, '/?yt_error=' + encodeURIComponent('구글 로그인 취소/거부됨: ' + err) + '#revenue');
      try {
        const c = await oauthCallback(url.searchParams.get('code'), redirectUri(req));
        console.log('채널 연결됨:', c.title);
        return redirect(res, '/?connected=' + encodeURIComponent(c.title) + '#revenue');
      } catch (e) {
        console.error('채널 연결 실패:', e.message);
        return redirect(res, '/?yt_error=' + encodeURIComponent(e.message) + '#revenue');
      }
    }
    if (p === '/api/youtube/sync') return send(res, 200, await runSync(Math.min(Number(url.searchParams.get('days') || 120), 365)));
    // 저장된 데이터 읽기 (유튜브에 다시 묻지 않음 → 빠르고, 어느 기기에서 열어도 같은 값)
    if (p === '/api/data') {
      if (!db.enabled()) return send(res, 200, {});
      // 연결을 해제한 채널은 화면·합계에서 뺌 (저장된 기록은 지우지 않아서, 다시 연결하면 그대로 돌아옴)
      const [d, tokens] = await Promise.all([db.loadData(), readJSON('youtube-tokens.json', [])]);
      const on = new Set(tokens.map((c) => c.channelId));
      return send(res, 200, { ...d, channels: d.channels.filter((c) => on.has(c.id)), daily: d.daily.filter((r) => on.has(r.channelId)), videos: d.videos.filter((v) => on.has(v.channelId)) });
    }
    if (p === '/api/youtube/disconnect' && req.method === 'POST') {
      const { channelId } = await readBody(req);
      await writeJSON('youtube-tokens.json', (await readJSON('youtube-tokens.json', [])).filter((c) => c.channelId !== channelId));
      return send(res, 200, { ok: true });
    }

    // --- Notion
    if (p.startsWith('/api/notion') && !NOTION_TOKEN) return send(res, 400, { error: '.env에 NOTION_TOKEN을 먼저 넣으세요 (README 참고)' });
    if (p === '/api/notion/scripts') {
      const [list, done] = await Promise.all([listScripts(), backedUpMap()]);
      return send(res, 200, list.map((s) => ({ ...s, backedUp: done.get(s.id) === Date.parse(s.edited) })));
    }
    if (p.startsWith('/api/notion/page/')) {
      const id = p.split('/').pop();
      return send(res, 200, { markdown: await blocksToMd(id) });
    }
    if (p === '/api/notion/backup' && req.method === 'POST') return send(res, 200, await backupStep());
    if (p === '/api/notion/backup/status') return send(res, 200, { running: false, last: await readJSON('notion-backup-last.json', null) });

    // --- 목표 (브라우저마다 따로 저장되지 않도록 서버에 보관)
    if (p === '/api/goals' && req.method === 'GET') return send(res, 200, (db.enabled() ? await db.getSetting('goals') : await readJSON('goals.json', null)) || {});
    if (p === '/api/goals' && req.method === 'POST') {
      const g = await readBody(req);
      const clean = {};
      for (const k of ['revenue', 'videos']) if (Number.isFinite(Number(g[k]))) clean[k] = Number(g[k]);
      if (g.weekly && typeof g.weekly === 'object') clean.weekly = Object.fromEntries(Object.entries(g.weekly).filter(([id, n]) => /^[\w-]{1,40}$/.test(id) && Number.isFinite(Number(n))).map(([id, n]) => [id, Math.max(0, Math.min(70, Number(n)))]));
      if (db.enabled()) {
        const merged = { ...((await db.getSetting('goals')) || {}), ...clean };
        await db.setSetting('goals', merged);
        return send(res, 200, merged);
      }
      await writeJSON('goals.json', { ...(await readJSON('goals.json', null) || {}), ...clean });
      return send(res, 200, await readJSON('goals.json', {}));
    }

    // --- 콘텐츠 (대본 목록 / 상세 / AI 평가 / 대본 생성)
    if (p === '/api/scripts' && req.method === 'GET') { const act = await activeSources(), names = new Set(act.map((x) => x.name)); return send(res, 200, { scripts: (await db.listScriptRows()).filter((r) => names.has(r.source)), sources: act.map((s) => ({ name: s.name, format: s.format, hasRubric: !!s.kb })), month: await aiMonthInfo(), ai: { ...(await getAiConfig()), presets: Object.entries(PRESETS).map(([key, v]) => ({ key, label: v.label, est: v.est })) } }); }
    const sm = p.match(/^\/api\/scripts\/([0-9a-f-]{32,36})(\/review)?$/);
    if (sm && !sm[2] && req.method === 'GET') {
      const s = await db.getScript(sm[1]);
      return s ? send(res, 200, s) : send(res, 404, { error: '대본을 찾을 수 없습니다' });
    }
    if (p.startsWith('/api/gen/') || (sm && sm[2])) {
      if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
      const body = await readBody(req);
      if (p === '/api/gen/notion') {
        if (!body.title?.trim() || !body.script?.trim()) return send(res, 400, { error: '제목과 대본이 필요합니다' });
        return send(res, 200, await addToNotion(body));
      }
      if (!aiConfigured()) return send(res, 400, { error: 'ANTHROPIC_API_KEY가 설정되지 않았습니다' });
      try {
        let out;
        if (sm) out = await reviewScript(sm[1]);
        else if (p === '/api/gen/topics') out = await suggestTopics(body.source, body.direction, body.preset);
        else if (p === '/api/gen/research') { if (!body.topic?.trim()) return send(res, 400, { error: '소재가 필요합니다' }); out = await researchTopic(body); }
        else if (p === '/api/gen/script') { if (!body.topic?.trim()) return send(res, 400, { error: '소재가 필요합니다' }); out = await writeScript(body); }
        else if (p === '/api/gen/score') { if (!body.script?.trim()) return send(res, 400, { error: '대본이 필요합니다' }); out = await scoreScript(body); }
        else if (p === '/api/gen/edit') { if (!body.script?.trim()) return send(res, 400, { error: '대본이 필요합니다' }); out = await makeEditSection(body); }
        else return send(res, 404, { error: 'not found' });
        console.log(`AI ${p}: 입력 ${out.usage.input}(캐시 ${out.usage.cached}) / 출력 ${out.usage.output} 토큰, 검색 ${out.usage.searches}회, ₩${out.cost?.krw}`);
        return send(res, 200, { ...out, month: await aiMonthInfo() });
      } catch (e) { return sendAiError(res, e); }
    }

    // --- 시청자 댓글 + 서비스 아이디어 장부
    if (p === '/api/comments' && req.method === 'GET') return send(res, 200, await comments.view(url.searchParams.get('channel')));
    if (p === '/api/comments/key' && req.method === 'POST') { try { await comments.setKey((await readBody(req)).key); return send(res, 200, { ok: true }); } catch (e) { return send(res, 400, { error: e.message }); } }
    if (p === '/api/comments/collect' && req.method === 'POST') {
      const c = await comments.collect(40000);
      if (!c.ok) return send(res, 400, { error: '유튜브 API 키를 먼저 넣어 주세요' });
      try { return send(res, 200, { ...c, digests: aiConfigured() && !c.pending ? await comments.digestAll() : [] }); } catch (e) { return sendAiError(res, e); }
    }
    if (p === '/api/ideas' && req.method === 'GET') return send(res, 200, await comments.ideasView());
    if (p === '/api/ideas' && req.method === 'POST') return send(res, 200, await comments.ideasAction(await readBody(req)));
    // 기획 세션(Claude Code의 /service-plan)이 읽는 재료: 댓글 + 대본 분석 + 같은 분야에서 터진 영상 + 장부
    if (p === '/api/planning/material' && req.method === 'GET') {
      const m = await comments.material(url.searchParams.get('channel'));
      if (!m.channel) return send(res, 200, m);
      const chans = await connectedChannels(), ch = chans.find((c) => c.title === m.channel);
      const hits = ch ? await finder.nicheHits(ch.channelId, 14, 10).catch(() => []) : [];
      const works = [];
      for (const src of NOTION_SOURCES.filter((x) => x.name.startsWith(m.channel))) { try { const a = await analysis.analyze(src); if (a.tagged) works.push({ script_group: src.name, ...analysis.insightsFor(a) }); } catch {} }
      return send(res, 200, { ...m, what_works_on_channel: works, outside_hits: hits.map((h) => ({ title: h.title, channel: h.channel.title, views: h.views, times_channel_typical: h.vsAvg == null ? null : Math.round(h.vsAvg * 10) / 10 })) });
    }

    // --- 조회수 분석
    if (p === '/api/analysis/tag' && req.method === 'POST') { try { return send(res, 200, await tagStep()); } catch (e) { return sendAiError(res, e); } }
    if (p === '/api/analysis' && req.method === 'GET') {
      const act = await activeSources(), want = url.searchParams.get('source');
      const src = sourceInfo(act.some((x) => x.name === want) ? want : act[0].name);
      return send(res, 200, { ...(await analysis.analyze(src)), experiments: await analysis.experiments(act), sources: act.map((x) => x.name) });
    }

    // --- AI 설정 (대본 만들기 품질 단계, 자동 채점)
    if (p === '/api/ai/config' && req.method === 'POST') {
      const b = await readBody(req), cur = await getAiConfig();
      const next = { preset: PRESETS[b.preset] ? b.preset : cur.preset, autoScore: typeof b.autoScore === 'boolean' ? b.autoScore : cur.autoScore };
      await db.setSetting('ai_config', next);
      return send(res, 200, next);
    }

    // --- AI 코치
    if (p === '/api/ai/coach' && req.method === 'GET') {
      const month = new Date().toISOString().slice(0, 7);
      if (db.enabled()) return send(res, 200, { ...(await db.latestCoach()), month: await aiMonthInfo() });
      const m = (await readJSON('ai-usage.json', {}))[month] || { krw: 0, runs: 0 };
      return send(res, 200, { ...(await readJSON('ai-coach.json', null) || {}), month: { ...m, budget_krw: AI_BUDGET_KRW } });
    }
    if (p === '/api/ai/coach' && req.method === 'POST') {
      if (!aiConfigured()) return send(res, 400, { error: '.env에 ANTHROPIC_API_KEY를 먼저 넣으세요 (README 참고)' });
      const { snapshot, auto } = await readBody(req);
      try {
        if (auto && db.enabled()) {
          const kst = new Date(Date.now() + 9 * 3600e3), monday = new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate() - ((kst.getUTCDay() + 6) % 7)) - 9 * 3600e3);
          const last = await db.latestCoach();
          if (last.at && new Date(last.at) >= monday && last.advice?.last_week) return send(res, 200, { ...last, month: await aiMonthInfo(), skipped: true });
        }
        const out = await runCoach(snapshot);
        // 카드에 "지금대로면 → 추천대로 하면"을 계산해 보여주기 위해 분석 시점의 기준값을 같이 저장
        out.basis = {
          goal_krw: snapshot.goal?.month_revenue_krw, video_goal: snapshot.goal?.month_videos,
          so_far_krw: snapshot.this_month?.revenue_so_far_krw, forecast_krw: snapshot.this_month?.forecast_if_nothing_changes_krw,
          data_through: snapshot.this_month?.revenue_data_through, uploads_so_far: snapshot.this_month?.uploads_so_far,
          days_left: snapshot.days_left_including_today, videos_reviewed: snapshot.videos?.length,
          evidence: out.evidence || null,
        };
        // 이번 달 AI 비용 누적 (예산 표시용)
        const month = out.at.slice(0, 7), use = await readJSON('ai-usage.json', {});
        use[month] = { krw: (use[month]?.krw || 0) + (out.cost?.krw || 0), runs: (use[month]?.runs || 0) + 1 };
        await writeJSON('ai-usage.json', use);
        out.month = { ...use[month], budget_krw: AI_BUDGET_KRW };
        await writeJSON('ai-coach.json', out);
        if (db.enabled()) { await db.saveCoachRun(out); out.month = await aiMonthInfo(); }
        console.log(`AI 코치: ${out.model} 입력 ${out.usage.input} / 출력 ${out.usage.output} 토큰, $${out.cost?.usd}`);
        return send(res, 200, out);
      } catch (e) {
        return sendAiError(res, e);
      }
    }

    // --- 채널 파인더
    if (p.startsWith('/api/finder/')) {
      if (!db.enabled()) return send(res, 400, { error: '채널 파인더는 Supabase 연결이 필요합니다' });
      const q = Object.fromEntries(url.searchParams), body = req.method === 'POST' ? await readBody(req) : {};
      const name = p.slice('/api/finder/'.length);
      try {
        const fmt = q.fmt === 'long' ? 'long' : 'short';
        if (name === 'dashboard') return send(res, 200, await finder.dashboard(q.region, fmt));
        if (name === 'daily') return send(res, 200, await finder.daily({ date: q.date, lens: q.lens, cut: +q.cut || 0, region: q.region, fmt }));
        if (name === 'explore') return send(res, 200, await finder.explore({ ...q, fmt }));
        if (name === 'top') return send(res, 200, await finder.top({ days: q.days, region: q.region, fmt }));
        if (name === 'channel') return send(res, 200, await finder.channel(q.id, fmt));
        if (name === 'activity') return send(res, 200, await finder.activity(fmt));
        if (name === 'status') return send(res, 200, { ...(await finder.status()), running: finder.isRunning(), ai: aiConfigured() });
        if (name === 'niches') return send(res, 200, req.method === 'POST' ? await finder.setNiche(String(body.channelId || ''), body.keywords) : await finder.niches());
        if (name === 'config') return send(res, 200, req.method === 'POST' ? await finder.setConfig(body) : await finder.config());
        if (req.method === 'POST' && name === 'diagnose') return send(res, 200, await finder.diagnose(body.q, body.fmt === 'long' ? 'long' : 'short'));
        if (req.method === 'POST' && name === 'user') return send(res, 200, await finder.userAction(body));
        if (req.method === 'POST' && name === 'classify') return send(res, 200, await finder.classifyAll());
        if (req.method === 'POST' && name === 'collect') return send(res, 200, await finder.collect(['light', 'half', 'niche'].includes(body.mode) ? body.mode : 'full'));
      } catch (e) { console.error(e); return send(res, 400, { error: e.message }); }
    }

    send(res, 404, { error: 'not found' });
  } catch (e) {
    console.error(e);
    send(res, 500, { error: e.message });
  }
}

module.exports = handler;
module.exports._schemas = { KbSchema, ReviewSchema, TopicsSchema, ScriptSchema, ScoreSchema }; // 형식 점검용
if (require.main === module) http.createServer(handler).listen(PORT, '127.0.0.1', () => console.log(`대시보드: http://localhost:${PORT}`));
