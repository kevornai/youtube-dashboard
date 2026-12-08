// Supabase 저장소. .env 에 SUPABASE_URL / SUPABASE_SERVICE_KEY 가 있을 때만 켜짐.
// 비밀 키는 서버에서만 쓰고 브라우저로는 절대 보내지 않음.
const URL_ = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const KEY = process.env.SUPABASE_SERVICE_KEY || '';
const enabled = () => !!(URL_ && KEY);

async function sb(pathAndQuery, { method = 'GET', body, prefer } = {}) {
  const r = await fetch(`${URL_}/rest/v1/${pathAndQuery}`, {
    method,
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json', ...(prefer ? { Prefer: prefer } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`Supabase ${method} ${pathAndQuery.split('?')[0]} 실패 (${r.status}): ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}

// 같은 키가 있으면 덮어쓰고 없으면 추가. 보낸 열만 바뀌고 나머지 열은 그대로 유지됨
async function upsert(table, rows, onConflict) {
  for (let i = 0; i < rows.length; i += 500) {
    await sb(`${table}?on_conflict=${onConflict}`, { method: 'POST', body: rows.slice(i, i + 500), prefer: 'resolution=merge-duplicates,return=minimal' });
  }
}
// 한 번에 1,000줄까지만 내려오므로 끝까지 이어서 받음
async function selectAll(table, query, order) {
  const out = [];
  for (let off = 0; ; off += 1000) {
    const page = await sb(`${table}?${query}&order=${order}&limit=1000&offset=${off}`);
    out.push(...page);
    if (page.length < 1000) return out;
  }
}

/* ---------- 유튜브 데이터 ---------- */
async function saveSync(out) {
  if (!out.channels.length) return;
  await upsert('channels', out.channels.map((c) => ({ id: c.id, name: c.name })), 'id');
  await upsert('channel_daily', out.daily.map((r) => ({ channel_id: r.channelId, date: r.date, revenue_krw: r.revenue, views: r.views ?? null })), 'channel_id,date');
  const now = new Date().toISOString();
  await upsert('videos', out.videos.map((v) => ({
    id: v.youtubeId, channel_id: v.channelId, title: v.title, published_on: v.date || null, format: v.type || null,
    views: v.views || 0, revenue_krw: v.revenue || 0, impressions: v.impressions, ctr_pct: v.ctr == null ? null : Math.round(v.ctr * 100) / 100,
    daily_revenue: v.curve || null, updated_at: now,
  })), 'id');
  await setSetting('last_sync', { at: now, reach: out.reach || [] });
}

async function loadData() {
  const [channels, daily, videos, last] = await Promise.all([
    selectAll('channels', 'select=id,name,color', 'created_at.asc'),
    selectAll('channel_daily', 'select=channel_id,date,revenue_krw,views', 'date.asc,channel_id.asc'),
    selectAll('videos', 'select=*', 'id.asc'),
    getSetting('last_sync'),
  ]);
  return {
    channels: channels.map((c) => ({ id: c.id, name: c.name, color: c.color })),
    daily: daily.map((r) => ({ date: r.date, channelId: r.channel_id, revenue: r.revenue_krw, views: r.views })),
    videos: videos.map((v) => ({
      id: 'yt:' + v.id, youtubeId: v.id, channelId: v.channel_id, title: v.title, date: v.published_on || '',
      views: Number(v.views), revenue: v.revenue_krw, type: v.format, impressions: v.impressions == null ? null : Number(v.impressions),
      ctr: v.ctr_pct == null ? null : Number(v.ctr_pct), curve: v.daily_revenue,
    })),
    reach: last?.reach || [], lastSync: last?.at || null,
  };
}

/* ---------- 설정 ---------- */
async function getSetting(key) {
  const rows = await sb(`settings?key=eq.${encodeURIComponent(key)}&select=value`);
  return rows[0]?.value ?? null;
}
async function setSetting(key, value) {
  await upsert('settings', [{ key, value, updated_at: new Date().toISOString() }], 'key');
}

/* ---------- AI 코치 ---------- */
async function saveCoachRun(out) {
  await sb('coach_runs', { method: 'POST', prefer: 'return=minimal', body: [{ created_at: out.at, model: out.model, advice: out.advice, basis: out.basis || null, usage: { ...out.usage, cost: out.cost }, cost_krw: out.cost?.krw ?? null }] });
}
async function latestCoach() {
  const rows = await sb('coach_runs?select=*&advice->>headline=not.is.null&order=created_at.desc&limit=1');
  const r = rows[0];
  if (!r) return {};
  const { cost, ...usage } = r.usage || {};
  return { advice: r.advice, basis: r.basis, model: r.model, at: r.created_at, usage, cost: cost || (r.cost_krw != null ? { krw: r.cost_krw, usd: null } : null) };
}
async function coachMonth(month /* YYYY-MM */) {
  const [y, m] = month.split('-').map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  const rows = await sb(`coach_runs?select=cost_krw&created_at=gte.${month}-01T00:00:00Z&created_at=lt.${next}-01T00:00:00Z`);
  return { krw: rows.reduce((s, r) => s + (r.cost_krw || 0), 0), runs: rows.length };
}

/* ---------- 노션 대본 ---------- */
async function saveScripts(rows) {
  await upsert('scripts', rows.map((p) => ({
    id: p.id, source: p.source, channel: p.channel || null, title: p.title, notion_url: p.url || null, status: p.status || {},
    notion_edited_at: p.edited || null, ...(p.body != null ? { body_md: p.body, backed_up_at: new Date().toISOString() } : {}),
  })), 'id');
}

// 대본 제목 ↔ 영상 제목 자동 연결 (같은 채널 안에서, 번호·공백·기호 무시). 직접 지정한 연결은 건드리지 않음
const norm = (s) => String(s || '').normalize('NFC').replace(/^\s*\d+\.\s*/, '').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
async function linkScripts() {
  const [scripts, videos, channels, links] = await Promise.all([
    selectAll('scripts', 'select=id,title,channel', 'id.asc'),
    selectAll('videos', 'select=id,title,channel_id,revenue_krw', 'id.asc'),
    selectAll('channels', 'select=id,name', 'id.asc'),
    selectAll('script_video', 'select=script_id,matched_by', 'script_id.asc'),
  ]);
  const manual = new Set(links.filter((l) => l.matched_by === 'manual').map((l) => l.script_id));
  const chName = Object.fromEntries(channels.map((c) => [c.id, c.name]));
  const vids = videos.filter((v) => v.revenue_krw > 0 || true).map((v) => ({ id: v.id, n: norm(v.title), ch: chName[v.channel_id] }));
  const rows = [];
  for (const s of scripts) {
    if (manual.has(s.id)) continue;
    const t = norm(s.title);
    if (t.length < 4) continue;
    const same = vids.filter((v) => !s.channel || v.ch === s.channel);
    const hit = same.find((v) => v.n === t) || same.find((v) => v.n.length >= 4 && (v.n.includes(t) || t.includes(v.n)));
    if (hit) rows.push({ script_id: s.id, video_id: hit.id, matched_by: 'auto' });
  }
  if (rows.length) await upsert('script_video', rows, 'script_id');
  return { scripts: scripts.length, linked: rows.length + manual.size };
}

/* ---------- 대본 화면 ---------- */
const VIDEO_COLS = 'videos(id,title,views,revenue_krw,published_on,format,ctr_pct,impressions)';
const one = (x) => (Array.isArray(x) ? x[0] : x) || null;
const shapeScript = (r) => {
  const link = one(r.script_video), v = link ? one(link.videos) : null;
  // script_reviews 에는 올라간 뒤의 AI 평가와, 업로드 전에 고정해둔 점수·예측(kind: pre_upload)이 같이 들어 있음
  const kindOf = (x) => x.kind ?? x.review?.kind ?? null;
  const sorted = (r.script_reviews || []).slice().sort((x, y) => y.created_at.localeCompare(x.created_at));
  const reviews = sorted.filter((x) => kindOf(x) !== 'pre_upload'), pre = sorted.find((x) => kindOf(x) === 'pre_upload');
  return {
    id: r.id, source: r.source, channel: r.channel, title: r.title, url: r.notion_url, status: r.status || {}, edited: r.notion_edited_at,
    body: r.body_md, hasBody: r.body_md !== undefined ? !!r.body_md : undefined,
    video: v && { id: v.id, title: v.title, views: Number(v.views), revenue: v.revenue_krw, date: v.published_on, format: v.format, ctr: v.ctr_pct == null ? null : Number(v.ctr_pct), impressions: v.impressions == null ? null : Number(v.impressions), matchedBy: link.matched_by },
    review: reviews[0] || null, reviewed: reviews.length > 0, preUpload: pre?.review || (pre ? true : null),
  };
};
async function listScriptRows() {
  const rows = await selectAll('scripts', `select=id,source,channel,title,notion_url,status,notion_edited_at,script_video(matched_by,${VIDEO_COLS}),script_reviews(created_at,kind:review->>kind)`, 'notion_edited_at.desc.nullslast');
  return rows.map(shapeScript);
}
async function getScript(id) {
  const rows = await sb(`scripts?id=eq.${encodeURIComponent(id)}&select=*,script_video(matched_by,${VIDEO_COLS}),script_reviews(id,created_at,model,review,cost_krw)`);
  return rows[0] ? shapeScript(rows[0]) : null;
}
// 같은 대본 묶음(source) 안에서 영상과 연결된 대본들. 본문 포함
async function sourceScripts(source) {
  const rows = await selectAll('scripts', `select=id,title,body_md,notion_edited_at,script_video(matched_by,${VIDEO_COLS})&source=eq.${encodeURIComponent(source)}`, 'notion_edited_at.desc.nullslast');
  return rows.map(shapeScript);
}
async function saveReview(scriptId, out) {
  await sb('script_reviews', { method: 'POST', prefer: 'return=minimal', body: [{ script_id: scriptId, created_at: out.at, model: out.model, review: { ...out.data, usage: out.usage, cost: out.cost }, cost_krw: out.cost?.krw ?? null }] });
}
// 대본 생성처럼 결과를 따로 저장하지 않는 AI 호출도 비용은 남김 (coach_runs 표를 AI 사용 기록으로 같이 씀)
async function logAi(kind, out, extra = {}) {
  await sb('coach_runs', { method: 'POST', prefer: 'return=minimal', body: [{ created_at: out.at, model: out.model, advice: { kind, ...extra }, usage: { ...out.usage, cost: out.cost }, cost_krw: out.cost?.krw ?? null }] });
}
// 이번 달 AI 비용 = AI 코치·대본 생성(coach_runs) + 대본 평가(script_reviews)
async function aiMonth(month) {
  const [y, m] = month.split('-').map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  const range = `created_at=gte.${month}-01T00:00:00Z&created_at=lt.${next}-01T00:00:00Z`;
  const [a, b] = await Promise.all([sb(`coach_runs?select=cost_krw&${range}`), sb(`script_reviews?select=cost_krw&${range}`)]);
  const all = [...a, ...b];
  return { krw: all.reduce((s, r) => s + (r.cost_krw || 0), 0), runs: all.length };
}

module.exports = { listScriptRows, getScript, sourceScripts, saveReview, logAi, aiMonth, enabled, sb, upsert, selectAll, saveSync, loadData, getSetting, setSetting, saveCoachRun, latestCoach, coachMonth, saveScripts, linkScripts };
