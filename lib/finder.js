// 채널 파인더: 구독자에 비해 조회수가 크게 나오는 채널을 찾는 도구 (쇼츠 / 롱폼).
// 유튜브 공개 데이터(Data API)를 하루에 몇 번 모아 Supabase settings 표에 쌓고, 그 차이로 "지난 24시간에 얼마나 늘었나"를 계산한다.
// 숫자는 전부 코드로 계산한다. AI는 채널을 12개 분류로 나눌 때만 쓴다(가장 싼 모델, 채널 수백 개에 수십 원).
const YT = 'https://www.googleapis.com/youtube/v3/';
const K = { pool: 'finder:pool', index: 'finder:index', user: 'finder:user', config: 'finder:config', snap: (iso) => 'finder:snap:' + iso, vid: (d) => 'finder:vid:' + d };
const DAY = 864e5, HOUR = 36e5;
const KRW_PER_VIEW = 0.35 / 2; // 쇼츠 조회수 1회당 대략 0.175원 (채널끼리 비교하는 용도)
const KRW_PER_VIEW_LONG = 2; // 롱폼 조회수 1회당 대략 2원으로 잡은 어림값 (국내 광고 단가 기준 추정)
const QUOTA_DAY = 10000, QUOTA_STOP = 9000;

const DEFAULT_CONFIG = {
  regions: ['KR'],
  searchesPerRun: 15, // 쇼츠 검색 횟수 (검색 1번 = 한도 100)
  nicheSearches: 6, // 내 채널 분야 키워드 검색 횟수 (연결된 채널들이 나눠 씀)
  niches: {}, // 내 채널 ID -> { keywords: [...] }. 채널이 연결돼 있을 때만 쓰임
  longSearches: 5, // 롱폼 검색 횟수
  maxNewPerRun: 500, // 한 번에 새로 등록할 채널 수
  refreshPerRun: 100, // 이미 아는 채널 중 최근 영상을 다시 확인할 수
  maxShortSec: 180,
  poolMax: 5000,
  keywords: {
    KR: ['#shorts', '쇼츠', '썰', '꿀팁', '레전드', '요리', '먹방', '강아지', '고양이', '동물', '게임', '축구', '야구', '운동', '다이어트', '뷰티', '패션', '자동차', '연예인', '아이돌', '드라마', '영화', '애니', '노래', '댄스', '웃긴', '정보', '뉴스', '과학', '역사', '여행', '육아', '재테크', 'AI', '리뷰', '챌린지', '사연', '실화', '몰카', '공포'],
    JP: ['#shorts', 'ショート', '猫', '犬', '料理', 'ゲーム', 'アニメ', 'ダンス', '面白い', '雑学', 'メイク', '野球', 'サッカー', '旅行', '検証', 'あるある', '歌ってみた', '筋トレ', '車', 'ニュース'],
    US: ['#shorts', 'shorts', 'funny', 'facts', 'cooking', 'gaming', 'cat', 'dog', 'football', 'basketball', 'makeup', 'fashion', 'cars', 'dance', 'music', 'movie', 'anime', 'science', 'history', 'travel', 'fitness', 'life hack', 'challenge', 'story', 'ai'],
  },
  langs: { KR: 'ko', JP: 'ja', US: 'en' },
};
const CATEGORIES = ['동물', '썰·사연·이슈', '밈·유머', '영화·드라마', '게임', '스포츠', '자극·동기부여', '정보·지식', '음악·플리', '아이돌·연예', '먹방·음식', '리뷰·IT·제품', '정식·공식', '기타'];
// AI 분류 전까지 쓰는 임시 분류: 유튜브가 채널에 붙여 둔 주제(위키백과 주소)로 추정
const TOPIC = [
  ['게임', /game|gaming/i], ['음악·플리', /music|pop|hip_hop|rock|jazz|soul|reggae|electronic|classical|country/i], ['스포츠', /sport|football|baseball|basketball|golf|tennis|boxing|wrestling|martial|motorsport|cricket|volleyball|hockey/i],
  ['먹방·음식', /food|cook/i], ['동물', /pet|animal/i], ['밈·유머', /humou?r|comedy/i], ['영화·드라마', /film|television/i], ['정보·지식', /knowledge|science/i], ['리뷰·IT·제품', /technology|vehicle/i], ['썰·사연·이슈', /politic|society/i],
];
const catOf = (topics = []) => { const names = topics.map((u) => u.split('/').pop()); for (const [k, re] of TOPIC) if (names.some((n) => re.test(n))) return k; return '기타'; };

const kstDate = (t) => new Date(new Date(t).getTime() + 9 * HOUR).toISOString().slice(0, 10);
const ptDate = (t) => new Date(new Date(t).getTime() - 8 * HOUR).toISOString().slice(0, 10); // 유튜브 한도는 미국 태평양 시간 자정에 초기화
const durSec = (s = '') => { const m = /P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(s) || []; return (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0); };
const clamp = (x) => Math.max(0, Math.min(1, x));
const chunk = (a, n) => { const o = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; };
async function pmap(items, n, fn) { const out = new Array(items.length); let i = 0; await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } })); return out; }
const cut = (t, n) => String(t || '').replace(/\u0000/g, '').slice(0, n).toWellFormed().replace(/�$/, ''); // 이모지가 반쪽으로 잘리면 저장이 거부되므로 정리
// 채널이 어느 나라 것인지: 채널에 적힌 국가가 한국·일본·미국이면 그대로, 아니면 채널명과 영상 제목의 글자로 판단. 나머지는 '해외 기타'(GL)
const HANGUL = /[가-힣]/, KANA = /[぀-ヿ]/;
function regionOf(country, title, titles = []) {
  if (country === 'KR' || country === 'JP' || country === 'US') return country;
  const share = (re) => (titles.length ? titles.filter((t) => re.test(t)).length / titles.length : 0);
  if (HANGUL.test(title) || share(HANGUL) >= 0.5) return 'KR';
  if (KANA.test(title) || share(KANA) >= 0.5) return 'JP';
  return 'GL';
}
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const isLong = (fmt) => fmt === 'long';

module.exports = function makeFinder({ db, gfetch, getToken, classify, getChannels = async () => [] }) {
  const get = (k) => db.getSetting(k);
  const set = (k, v) => db.setSetting(k, v);
  const del = (k) => db.sb(`settings?key=eq.${encodeURIComponent(k)}`, { method: 'DELETE', prefer: 'return=minimal' });
  const config = async () => { const c = (await get(K.config)) || {}; return { ...DEFAULT_CONFIG, ...c, keywords: { ...DEFAULT_CONFIG.keywords, ...(c.keywords || {}) } }; };
  const getIndex = async () => ({ snaps: [], runs: [], quota: {}, cursor: {}, ...((await get(K.index)) || {}) });
  const getUser = async () => ({ watch: {}, bookmarks: {}, recent: [], hidden: {}, ...((await get(K.user)) || {}) });

  let cache = null; // 화면용 묶음을 잠깐 기억 (같은 서버가 살아 있는 동안만)
  const invalidate = () => { cache = null; };

  /* ================= 수집 ================= */
  let running = false;
  async function collect(mode = 'full') {
    if (running) throw new Error('이미 수집 중입니다');
    running = true;
    try { return await collectInner(mode); } finally { running = false; invalidate(); }
  }
  async function collectInner(mode) {
    const t0 = Date.now(), now = new Date(), nowIso = now.toISOString();
    const [cfg, index, token] = await Promise.all([config(), getIndex(), getToken()]);
    const pool = (await get(K.pool)) || {};
    const qd = ptDate(now); let units = 0; const errors = [];
    const usedToday = index.quota[qd] || 0;
    // niche = 내 분야 검색만 (한도 약 1,000). 한도가 얼마 안 남았으면 검색 없이 숫자만 갱신
    if (mode !== 'light' && usedToday > QUOTA_STOP - (mode === 'niche' ? 1500 : 3600)) mode = 'light';
    const scale = mode === 'half' ? 0.5 : 1; // half = 검색을 절반만 (하루 두 번째 수집용)
    const yt = (path, params, cost = 1) => { units += cost; return gfetch(YT + path + '?' + new URLSearchParams(params), token); };

    // 1) 새 영상 찾기: 인기 급상승 + 키워드 검색(쇼츠: 최근 48시간·4분 미만 / 롱폼: 최근 3일·4~20분, 조회수순)
    const found = new Map(); // videoId -> region
    const nicheVid = new Map(); // videoId -> 내 채널 ID (분야 검색으로 찾은 영상)
    const mine = await getChannels().catch(() => []);
    if (mode !== 'light') {
      // 내 분야 검색: 지금 연결된 채널 중 키워드가 있는 것만. 채널을 해제하면 자동으로 빠지고, 새로 연결하면 키워드를 넣는 순간부터 들어감
      const withKw = mine.filter((c) => cfg.niches?.[c.channelId]?.keywords?.length);
      const nJobs = [];
      for (let i = 0; withKw.length && i < Math.ceil(cfg.nicheSearches * scale); i++) {
        const c = withKw[i % withKw.length], kws = cfg.niches[c.channelId].keywords, key = 'N:' + c.channelId;
        const at = (index.cursor[key] || 0) % kws.length; index.cursor[key] = (at + 1) % kws.length;
        nJobs.push({ q: kws[at], owner: c.channelId });
      }
      await pmap(nJobs, 5, async ({ q, owner }) => {
        try {
          const j = await yt('search', { part: 'id', type: 'video', order: 'viewCount', publishedAfter: new Date(now - 14 * DAY).toISOString(), regionCode: 'KR', relevanceLanguage: 'ko', maxResults: 50, q }, 100);
          j.items.forEach((v) => { if (v.id?.videoId) { found.set(v.id.videoId, 'KR'); nicheVid.set(v.id.videoId, owner); } });
        } catch (e) { errors.push(`분야 검색 "${q}": ${e.message}`); }
      });
      for (const region of mode === 'niche' ? [] : cfg.regions) {
        try {
          let pageToken;
          for (let i = 0; i < 4; i++) {
            const j = await yt('videos', { part: 'id', chart: 'mostPopular', regionCode: region, maxResults: 50, ...(pageToken ? { pageToken } : {}) });
            j.items.forEach((v) => found.set(v.id, region));
            if (!(pageToken = j.nextPageToken)) break;
          }
        } catch (e) { errors.push(`인기 영상(${region}): ${e.message}`); }
        const kws = cfg.keywords[region] || [];
        const pickKw = (key, n) => { const start = (index.cursor[key] || 0) % (kws.length || 1); index.cursor[key] = (start + n) % (kws.length || 1); return Array.from({ length: Math.min(n, kws.length) }, (_, i) => kws[(start + i) % kws.length]); };
        const jobs = [
          ...pickKw(region, Math.ceil((cfg.searchesPerRun * scale) / cfg.regions.length)).map((q) => ({ q, dur: 'short', after: 2 })),
          ...pickKw(region + ':L', Math.ceil((cfg.longSearches * scale) / cfg.regions.length)).map((q) => ({ q: q.replace('#shorts', '').replace('쇼츠', '') || '브이로그', dur: 'medium', after: 3 })),
        ];
        await pmap(jobs, 5, async ({ q, dur, after }) => {
          try {
            const j = await yt('search', { part: 'id', type: 'video', videoDuration: dur, order: 'viewCount', publishedAfter: new Date(now - after * DAY).toISOString(), regionCode: region, relevanceLanguage: cfg.langs[region] || 'en', maxResults: 50, q }, 100);
            j.items.forEach((v) => v.id?.videoId && found.set(v.id.videoId, region));
          } catch (e) { errors.push(`검색 "${q}": ${e.message}`); }
        });
      }
    }

    // 2) 영상 숫자 받기: 새로 찾은 영상 + 최근 3일치로 이미 갖고 있던 영상(조회수 갱신)
    const dayFiles = {}; // date -> {videoId: entry}
    const loadDay = async (d) => (dayFiles[d] ??= (await get(K.vid(d))) || {});
    const recentDays = [0, 1, 2, 3].map((i) => kstDate(now - i * DAY));
    await Promise.all(recentDays.map(loadDay));
    const known = new Set(); recentDays.forEach((d) => Object.keys(dayFiles[d]).forEach((id) => known.add(id)));
    const ids = [...new Set([...found.keys(), ...known])];
    const minDate = kstDate(now - 30 * DAY);
    const putVideo = async (v, region, kind) => {
      const d = durSec(v.contentDetails?.duration); if (!d || d > 4 * 3600) return null; // 길이 0 = 생방송 예정 등
      const date = kstDate(v.snippet.publishedAt); if (date < minDate) return { c: v.snippet.channelId, old: true };
      const file = await loadDay(date), prev = file[v.id], views = +v.statistics?.viewCount || 0, tm = Math.round(now / 60000);
      const h = [...(prev?.h || []), [tm, views]].slice(-16);
      file[v.id] = { c: v.snippet.channelId, t: cut(v.snippet.title, 100), p: v.snippet.publishedAt, d, k: kind || prev?.k || (d > cfg.maxShortSec ? 'l' : 's'), v: views, l: +v.statistics?.likeCount || 0, cm: +v.statistics?.commentCount || 0, f: prev?.f || nowIso, v0: prev?.v0 ?? views, h, r: prev?.r || region || 'KR' };
      file._dirty = true;
      return file[v.id];
    };
    const foundChannels = new Map(); // channelId -> {region, best}
    await pmap(chunk(ids, 50), 5, async (part) => {
      try {
        const j = await yt('videos', { part: 'snippet,contentDetails,statistics', id: part.join(','), maxResults: 50 });
        for (const v of j.items) {
          const e = await putVideo(v, found.get(v.id)); if (!e || !found.has(v.id)) continue;
          const cur = foundChannels.get(e.c), views = +v.statistics?.viewCount || 0;
          if (!cur || views > cur.best) foundChannels.set(e.c, { ...(cur || {}), region: found.get(v.id), best: views });
          if (nicheVid.has(v.id)) { const fc = foundChannels.get(e.c); (fc.ni ||= new Set()).add(nicheVid.get(v.id)); }
        }
      } catch (e) { errors.push(`영상 정보: ${e.message}`); }
    });

    // 3) 채널 숫자 받기: 이미 아는 채널 전부 + 새로 본 채널(조회수 높은 영상 순으로 정원만큼)
    const myIds = new Set(mine.map((c) => c.channelId));
    // 내 분야에서 찾은 채널을 먼저 등록하고, 나머지는 조회수 높은 순. 내 채널 자신은 넣지 않음
    const fresh = [...foundChannels.entries()].filter(([id]) => !pool[id] && !myIds.has(id)).sort((a, b) => (b[1].ni ? 1 : 0) - (a[1].ni ? 1 : 0) || b[1].best - a[1].best).slice(0, cfg.maxNewPerRun);
    for (const [id, fc] of foundChannels) if (fc.ni && pool[id]) pool[id].ni = [...new Set([...(pool[id].ni || []), ...fc.ni])]; // 이미 아는 채널에도 분야 표시
    const room = Math.max(0, cfg.poolMax - Object.keys(pool).length);
    const newIds = fresh.slice(0, room).map(([id]) => id);
    const snap = {};
    await pmap(chunk([...Object.keys(pool), ...newIds], 50), 6, async (part) => {
      try {
        const j = await yt('channels', { part: 'snippet,statistics,topicDetails', id: part.join(','), maxResults: 50 });
        for (const c of j.items || []) {
          const st = c.statistics || {}; if (st.hiddenSubscriberCount && !pool[c.id]) continue;
          const s = +st.subscriberCount || 0, v = +st.viewCount || 0, n = +st.videoCount || 0;
          const prev = pool[c.id];
          pool[c.id] = { ...(prev || { f: nowIso, r: foundChannels.get(c.id)?.region || 'KR', isNew: true, ...(foundChannels.get(c.id)?.ni ? { ni: [...foundChannels.get(c.id).ni] } : {}) }), t: cut(c.snippet.title, 100), h: c.snippet.customUrl || '', th: c.snippet.thumbnails?.default?.url || '', co: c.snippet.country || '', p: c.snippet.publishedAt, cat: catOf(c.topicDetails?.topicCategories), s, v, n };
          snap[c.id] = [s, v, n];
        }
      } catch (e) { errors.push(`채널 정보: ${e.message}`); }
    });

    // 4) 채널의 최근 영상 확인: 새 채널은 전부, 아는 채널은 오래 안 본 순서로 일부. 쇼츠 전용 목록(UUSH…)과 롱폼 전용 목록(UULF…)을 따로 읽어서 형식을 정확히 구분
    const stale = mode !== 'light' && mode !== 'niche' ? Object.keys(pool).filter((id) => !pool[id].isNew).sort((a, b) => (pool[a].chk2 || '').localeCompare(pool[b].chk2 || '')).slice(0, Math.ceil(cfg.refreshPerRun * scale)) : [];
    const toCheck = [...Object.keys(pool).filter((id) => pool[id].isNew), ...stale];
    const titles = {}; // 분류에 쓸 영상 제목
    let added = 0, dropped = 0;
    const none = () => ({ count: 0, raw: [], list: [] });
    await pmap(toCheck, 8, async (id) => {
      const c = pool[id];
      try {
        const [sh, lf] = await Promise.all([listOf(id, 's', yt).catch(none), listOf(id, 'l', yt).catch(none)]);
        if (c.isNew && sh.count < 3 && lf.count < 3) { delete pool[id]; delete snap[id]; dropped++; return; }
        applyLists(c, sh, lf, nowIso);
        titles[id] = [...sh.list, ...lf.list].slice(0, 8).map((v) => v.title);
        if (c.isNew) { delete c.isNew; added++; }
        for (const v of sh.raw) await putVideo(v, c.r, 's');
        for (const v of lf.raw) await putVideo(v, c.r, 'l');
      } catch (e) {
        if (c.isNew) { delete pool[id]; delete snap[id]; dropped++; } else c.chk2 = nowIso;
      }
    });
    for (const id of Object.keys(pool)) if (pool[id].isNew) { delete pool[id]; delete snap[id]; }

    // 5) 아직 분류가 없는 채널을 12개 분류로 나눔 (AI, 가장 싼 모델)
    const cls = await classifyPending(pool, titles, 800).catch((e) => { errors.push('분류: ' + e.message); return { done: 0, krw: 0 }; });

    // 6) 저장 + 오래된 기록 정리
    await set(K.snap(nowIso), { at: nowIso, c: snap });
    index.snaps.push(nowIso);
    const keep = new Set(), seenDay = new Set();
    for (const iso of [...index.snaps].sort()) {
      const age = now - new Date(iso);
      if (age > 100 * DAY) continue;
      if (age <= 4 * DAY) { keep.add(iso); continue; }
      const d = kstDate(iso); if (!seenDay.has(d)) { seenDay.add(d); keep.add(iso); }
    }
    const gone = index.snaps.filter((s) => !keep.has(s));
    index.snaps = index.snaps.filter((s) => keep.has(s)).sort();
    await Promise.all(gone.map((s) => del(K.snap(s)).catch(() => {})));
    await Promise.all(Object.entries(dayFiles).filter(([, f]) => f._dirty).map(([d, f]) => { delete f._dirty; return set(K.vid(d), f); }));
    await set(K.pool, pool);
    index.quota = { [qd]: usedToday + units };
    const run = { at: nowIso, mode, units, found: found.size, added, dropped, classified: cls.done, ai_krw: cls.krw, channels: Object.keys(pool).length, sec: Math.round((Date.now() - t0) / 1000), errors: errors.slice(0, 5) };
    index.runs = [...index.runs, run].slice(-30);
    await set(K.index, index);
    return run;
  }

  // 채널의 쇼츠(kind 's') 또는 롱폼(kind 'l') 목록 최근 50개와 조회수. 영상이 있으면 한도 2, 없으면 1 사용
  async function listOf(channelId, kind, yt) {
    const pl = await yt('playlistItems', { part: 'contentDetails', playlistId: (kind === 'l' ? 'UULF' : 'UUSH') + channelId.slice(2), maxResults: 50 });
    const ids = (pl.items || []).map((i) => i.contentDetails.videoId);
    if (!ids.length) return { count: 0, raw: [], list: [] };
    const j = await yt('videos', { part: 'snippet,contentDetails,statistics', id: ids.join(','), maxResults: 50 });
    const now = Date.now();
    const list = j.items.map((v) => ({ id: v.id, title: v.snippet.title, publishedAt: v.snippet.publishedAt, views: +v.statistics?.viewCount || 0, likes: +v.statistics?.likeCount || 0, comments: +v.statistics?.commentCount || 0, dur: durSec(v.contentDetails?.duration) })).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
    const settled = list.filter((v) => now - new Date(v.publishedAt) > DAY).slice(0, 20); // 올린 지 하루가 안 된 영상은 평균에서 제외
    const base = settled.length >= 3 ? settled : list.slice(0, 20);
    const bv = base.reduce((s, v) => s + v.views, 0);
    // 최근 30일에 올린 영상들이 지금까지 받은 조회수 합 = 한 달 조회수의 추정치. 목록(최대 50개)이 30일을 다 못 덮으면 덮은 기간만큼으로 늘려 잡음
    const in30 = list.filter((v) => now - new Date(v.publishedAt) < 30 * DAY), oldest = list.length ? (now - new Date(list[list.length - 1].publishedAt)) / DAY : 0;
    const cover = list.length >= 50 && oldest < 30 ? Math.max(3, oldest) : 30;
    return {
      m30: Math.round(in30.reduce((s, v) => s + v.views, 0) * (30 / cover)), per30: Math.round(in30.length * (30 / cover)),
      count: list.length, avg: Math.round(bv / (base.length || 1)), med: median(base.map((v) => v.views)), last: list[0]?.publishedAt || null,
      eng: bv ? base.reduce((s, v) => s + v.likes + v.comments, 0) / bv : null,
      u30: list.filter((v) => now - new Date(v.publishedAt) < 30 * DAY).length, u7: list.filter((v) => now - new Date(v.publishedAt) < 7 * DAY).length,
      top: [...list].sort((a, b) => b.views - a.views).slice(0, 1).map((v) => [v.id, cut(v.title, 60), v.views])[0] || null,
      raw: j.items, list,
    };
  }
  const pack = (st) => ({ m30: st.m30, per30: st.per30, avg: st.avg, med: st.med, u30: st.u30, u7: st.u7, last: st.last, top: st.top, eng: st.eng, cnt: st.count });
  function applyLists(c, sh, lf, nowIso) {
    if (sh.count >= 3) Object.assign(c, pack(sh)); else Object.assign(c, { avg: null, u30: 0, u7: 0 });
    c.lf = lf.count >= 3 ? pack(lf) : null;
    c.chk = c.chk2 = nowIso; // chk2 = 쇼츠·롱폼을 둘 다 확인한 시각
    c.r = regionOf(c.co, c.t, [...sh.list, ...lf.list].map((v) => v.title));
  }

  // 분류가 없는 채널을 채널명 + 영상 제목 몇 개로 분류. 한 번에 40개씩
  async function classifyPending(pool, titles = {}, limit = 800) {
    if (!classify) return { done: 0, krw: 0 };
    const todo = Object.keys(pool).filter((id) => !pool[id].cat2 && !pool[id].isNew).slice(0, limit);
    if (!todo.length) return { done: 0, krw: 0 };
    const missing = todo.filter((id) => !titles[id]);
    if (missing.length) { const want = new Set(missing); (await recentVideos(30)).forEach((v) => { if (want.has(v.c) && (titles[v.c] ||= []).length < 8) titles[v.c].push(v.t); }); }
    let done = 0, krw = 0;
    await pmap(chunk(todo, 40), 4, async (part) => {
      const out = await classify(part.map((id) => ({ id, name: pool[id].t, videos: (titles[id] || (pool[id].top ? [pool[id].top[1]] : [])).slice(0, 6).map((t) => cut(t, 60)) })), CATEGORIES);
      krw += out.krw || 0;
      for (const id of part) { const c = out.map[id]; if (CATEGORIES.includes(c)) { pool[id].cat2 = c; done++; } }
    });
    return { done, krw: Math.round(krw * 10) / 10 };
  }
  async function classifyAll() {
    const pool = (await get(K.pool)) || {};
    const out = await classifyPending(pool, {}, 1500);
    if (out.done) { await set(K.pool, pool); invalidate(); }
    return { ...out, remaining: Object.keys(pool).filter((id) => !pool[id].cat2).length };
  }

  /* ================= 계산 ================= */
  async function base() {
    if (cache && Date.now() - cache.at < 60000) return cache;
    const [pool, index, user] = await Promise.all([get(K.pool), getIndex(), getUser()]);
    const snaps = [...index.snaps].sort();
    const latest = snaps[snaps.length - 1];
    const pick = (hours, minGap) => { // 목표 시점에 가장 가까운 기록 (최신 기록과 최소 minGap 시간은 떨어진 것)
      if (!latest) return null;
      const t = new Date(latest) - hours * HOUR; let best = null, bd = Infinity;
      for (const s of snaps) { const gap = new Date(latest) - new Date(s); if (gap < minGap * HOUR) continue; const d = Math.abs(new Date(s) - t); if (d < bd) { bd = d; best = s; } }
      return best;
    };
    // 유튜브는 채널 전체 조회수를 하루에 한 번쯤만 갱신하므로, 몇 시간 간격의 기록끼리는 차이가 0으로 나옴. 그래서 최소 12시간 떨어진 기록과 비교
    const want = { d1: pick(24, 12), d3: pick(72, 30), d7: pick(168, 100), d30: pick(720, 140) };
    const uniq = [...new Set([latest, ...Object.values(want)].filter(Boolean))];
    const loaded = Object.fromEntries(await Promise.all(uniq.map(async (s) => [s, (await get(K.snap(s)))?.c || {}])));
    const span = (s) => (s ? (new Date(latest) - new Date(s)) / HOUR : null);
    cache = { at: Date.now(), pool: pool || {}, index, user, latest, now: loaded[latest] || {}, old: Object.fromEntries(Object.entries(want).map(([k, s]) => [k, s ? { c: loaded[s], hours: span(s) } : null])) };
    return cache;
  }
  const grade = (x) => (x >= 80 ? 'SSS' : x >= 60 ? 'SS' : x >= 40 ? 'S' : x >= 20 ? 'A' : 'B');

  function metrics(id, b, fmt) {
    const c = b.pool[id]; if (!c) return null;
    const long = isLong(fmt), f = long ? c.lf || {} : c; // 형식별 숫자(평균 조회수·업로드 수 등)
    const cur = b.now[id] || [c.s, c.v, c.n];
    const diff = (k) => { const o = b.old[k]?.c?.[id]; return o ? { views: Math.max(0, cur[1] - o[1]), subs: cur[0] - o[0], hours: b.old[k].hours } : null; };
    const d1 = diff('d1'), d3 = diff('d3'), d7 = diff('d7'), d30 = diff('d30');
    const longest = d30 || d7 || d3 || (d1 && d1.hours >= 20 ? d1 : null);
    // 기록이 하루 이상 쌓이면 "채널 전체 조회수가 실제로 늘어난 양"으로 한 달 조회수를 잼 (옛 영상이 다시 도는 조회수까지 포함). 롱폼 화면은 형식이 섞이므로 추정만 씀
    const perDay = !long && longest && longest.hours >= 20 ? longest.views / (longest.hours / 24) : null;
    const estByUploads = f.m30 ?? (f.avg || 0) * (f.u30 || 0);
    const rate = long ? KRW_PER_VIEW_LONG : KRW_PER_VIEW;
    const revenue = Math.round((perDay != null ? perDay * 30 : estByUploads) * rate);
    const ratio = c.s > 0 && f.avg != null ? f.avg / c.s : null;
    // 성장률: 기록이 6일 이상이면 "최근 30일에 늘어난 조회수 ÷ 그 전까지의 누적 조회수", 아직 기록이 짧으면 조회/구독 비율을 대신 씀
    const measured = longest && longest.hours >= 144 && c.v > longest.views;
    const growth = measured ? (longest.views / (longest.hours / 720)) / (c.v - longest.views) : ratio;
    const u30 = f.per30 ?? f.u30 ?? 0, active = f.last && Date.now() - new Date(f.last) < 14 * DAY;
    // 꿀통 점수 = 월 예상 수익 50점(500만원이면 만점) + 조회/구독 25점(500%면 만점) + 업로드 25점(쇼츠 월 30개 / 롱폼 월 8개면 만점)
    const honey = Math.round(50 * clamp(revenue / 5e6) + 25 * clamp((ratio || 0) / 5) + 25 * clamp(u30 / (long ? 8 : 30)));
    // 떡상 점수 = 조회/구독 50점(40%면 만점) + 성장률 30점(500%면 만점) + 최근 활동 20점(2주 안에 올렸으면 만점)
    const surge = Math.round(50 * clamp((ratio || 0) / 0.4) + 30 * clamp((growth || 0) / 5) + 20 * (active ? 1 : clamp(u30 / 4)));
    const heat = ratio == null ? null : ratio >= 10 ? 'EXPLOSIVE' : ratio >= 5 ? 'HOT' : ratio >= 2 ? 'RISING' : 'STEADY';
    const dayViews = perDay != null ? perDay : estByUploads / 30;
    const ageDays = Math.floor((Date.now() - new Date(c.p)) / DAY);
    return {
      id, title: c.t, handle: c.h, thumb: c.th, country: c.co, region: c.r, category: c.cat2 || c.cat, publishedAt: c.p, ageDays, firstSeen: c.f, hasShorts: c.avg != null, hasLong: !!c.lf,
      subs: cur[0], views: cur[1], videos: cur[2], avgViews: f.avg ?? null, uploads30: f.per30 ?? f.u30 ?? null, uploads7: f.u7 ?? null, lastUpload: f.last || null, top: f.top || null,
      ratio, heat, growth, growthMeasured: !!measured, engagement: f.eng ?? null, revenue, revenueMeasured: perDay != null, dayRevenue: [Math.round(dayViews * rate * 0.6), Math.round(dayViews * rate * 1.4)],
      honey, honeyGrade: grade(honey), honeyLabel: honey >= 80 ? '초대박 꿀통' : honey >= 60 ? '꿀통' : honey >= 40 ? '유망' : honey >= 20 ? '보통' : '관찰 필요', surge, surgeGrade: surge >= 80 ? 'S' : surge >= 60 ? 'A' : surge >= 40 ? 'B' : 'C', surgeLabel: surge >= 80 ? '떡상 임박' : surge >= 60 ? '고성장' : surge >= 40 ? '성장 중' : '보통', d1, d3, d7, d30,
      // 역량 그래프용 0~100 점수 (조회/구독 40%, 성장률 500%, 월 업로드 30개(롱폼 8개), 참여율 7%, 평균 조회수 10만이면 각각 100)
      radar: { ratio: Math.round(100 * clamp((ratio || 0) / 0.4)), growth: Math.round(100 * clamp((growth || 0) / 5)), activity: Math.round(100 * clamp(u30 / (long ? 8 : 30))), engagement: Math.round(100 * clamp((f.eng || 0) / 0.07)), avg: Math.round(100 * clamp((f.avg || 0) / 100000)) },
      watched: !!b.user.watch[id], hidden: !!b.user.hidden[id],
    };
  }
  const has = (c, fmt) => (isLong(fmt) ? !!c.lf : c.avg != null);
  const all = (b, region, fmt) => Object.keys(b.pool).filter((id) => (!region || b.pool[id].r === region) && has(b.pool[id], fmt) && !b.user.hidden[id]).map((id) => metrics(id, b, fmt));
  const status = (b) => {
    const last = b.index.runs[b.index.runs.length - 1] || null, vals = Object.values(b.pool);
    return { channels: vals.length, longChannels: vals.filter((c) => c.lf).length, unchecked: vals.filter((c) => !c.chk2).length, unclassified: vals.filter((c) => !c.cat2).length, snapshots: b.index.snaps.length, latest: b.latest || null, lastRun: last, quotaUsed: b.index.quota[ptDate(Date.now())] || 0, quotaDay: QUOTA_DAY, spans: Object.fromEntries(Object.entries(b.old).map(([k, v]) => [k, v ? Math.round(v.hours) : null])) };
  };

  async function recentVideos(days) {
    const dates = Array.from({ length: days }, (_, i) => kstDate(Date.now() - i * DAY));
    const files = await Promise.all(dates.map((d) => get(K.vid(d))));
    const out = [];
    files.forEach((f, i) => f && Object.entries(f).forEach(([id, v]) => out.push({ id, date: dates[i], ...v })));
    return out;
  }
  const kindOf = (v) => v.k || (v.d > 180 ? 'l' : 's');
  const okVideo = (v, b, region, fmt) => { const c = b.pool[v.c]; return c && c.r === region && !b.user.hidden[v.c] && kindOf(v) === (isLong(fmt) ? 'l' : 's'); };
  const videoView = (v, b) => {
    const c = b.pool[v.c], hrs = Math.max(1, (Date.now() - new Date(v.p)) / HOUR), long = kindOf(v) === 'l';
    const avg = c ? (long ? c.lf?.avg : c.avg) ?? null : null;
    const h = v.h || []; let vel = v.v / hrs; // 시간당 조회수: 기록이 두 번 이상이면 최근 두 기록 사이의 실제 증가 속도
    if (h.length >= 2) { const a = h[h.length - 2], z = h[h.length - 1]; if (z[0] - a[0] >= 30) vel = Math.max(0, (z[1] - a[1]) / ((z[0] - a[0]) / 60)); }
    const pubMin = new Date(v.p) / 60000;
    return {
      id: v.id, title: v.t, publishedAt: v.p, date: v.date, dur: v.d, long, views: v.v, likes: v.l, comments: v.cm, velocity: Math.round(vel), region: c?.r || v.r,
      fire: h.some(([tm, vw]) => tm - pubMin <= 1440 && vw >= 500000), // 올린 지 24시간 안에 50만 회를 넘긴 것이 기록으로 확인된 영상
      channel: c ? { id: v.c, title: c.t, thumb: c.th, subs: c.s, avgViews: avg, ageDays: Math.floor((Date.now() - new Date(c.p)) / DAY) } : { id: v.c, title: '(목록에 없는 채널)', subs: null },
      vsAvg: avg ? v.v / avg : null, vsSubs: c?.s ? v.v / c.s : null, bookmarked: !!b.user.bookmarks[v.id],
    };
  };

  /* ================= 내 분야 ================= */
  // 내 채널(channelId)의 분야에서 최근에 "그 채널 평소보다 유독 잘된" 영상
  // 분야 검색에 한 번 걸렸다고 그 채널이 그 분야인 것은 아님(예: "수영"이 들어간 뉴스 한 건). 그래서 채널의 최근 30일 영상 제목 중
  // 분야 키워드가 들어간 비율이 30% 이상이거나 채널 이름에 키워드가 있는 채널만 "분야 채널"로 봄. 키워드를 바꾸면 바로 다시 계산됨
  async function nicheScope(owner) {
    const b = await base(); b.nm ||= {};
    if (b.nm[owner]) return b.nm[owner];
    const kws = ((await config()).niches?.[owner]?.keywords || []).map((k) => k.toLowerCase());
    const hit = (t) => kws.some((k) => String(t || '').toLowerCase().includes(k));
    const vids = (await recentVideos(30)).filter((v) => b.pool[v.c]?.ni?.includes(owner));
    const stat = {};
    for (const v of vids) { const s = (stat[v.c] ||= { n: 0, m: 0 }); s.n++; if (hit(v.t)) s.m++; }
    const ok = new Set(Object.entries(stat).filter(([id, s]) => hit(b.pool[id].t) || (s.n >= 3 && s.m / s.n >= 0.3)).map(([id]) => id));
    return (b.nm[owner] = { ok, vids: vids.filter((v) => ok.has(v.c)) });
  }
  // 내 채널(channelId)의 분야에서 최근에 "그 채널 평소보다 유독 잘된" 영상
  async function nicheHits(channelId, days = 14, limit = 12) {
    const b = await base(), sc = await nicheScope(channelId), since = Date.now() - days * DAY;
    const vids = sc.vids.filter((v) => new Date(v.p) >= since && !b.user.hidden[v.c]).map((v) => videoView(v, b))
      // 조회수에 비해 좋아요가 거의 없는 영상(광고로 조회수를 채운 경우가 많음)과, 채널 평균이 너무 작아 배수가 부풀려지는 경우는 뺌
      .filter((v) => v.views >= 3000 && v.likes / v.views >= 0.002 && (v.channel.avgViews || 0) >= 500);
    return vids.sort((x, y) => (y.vsAvg ?? 0) - (x.vsAvg ?? 0) || y.views - x.views).slice(0, limit);
  }
  async function niches() {
    const [cfg, mine] = await Promise.all([config(), getChannels()]);
    return Promise.all(mine.map(async (c) => ({ channelId: c.channelId, title: c.title, keywords: cfg.niches?.[c.channelId]?.keywords || [], channels: (await nicheScope(c.channelId)).ok.size, hits: await nicheHits(c.channelId, 14, 12) })));
  }
  async function setNiche(channelId, keywords) {
    const cur = (await get(K.config)) || {};
    const list = (keywords || []).map((k) => cut(String(k).trim(), 30)).filter(Boolean).slice(0, 8);
    await set(K.config, { ...cur, niches: { ...(cur.niches || {}), [channelId]: { keywords: list } } });
    invalidate();
    return niches();
  }

  /* ================= 화면용 API ================= */
  async function dashboard(region = 'KR', fmt) {
    const b = await base(), list = all(b, region, fmt);
    const by = (k) => list.filter((c) => c[k] && c[k].views > 0).sort((x, y) => y[k].views / y[k].hours - x[k].views / x[k].hours).slice(0, 30);
    const speed = (c) => c.d1?.views ?? ((c.avgViews || 0) * (c.uploads7 || 0)) / 7;
    const newborn = list.filter((c) => c.ageDays <= 90).sort((x, y) => speed(y) - speed(x)).slice(0, 30);
    const vids = (await recentVideos(isLong(fmt) ? 4 : 2)).filter((v) => okVideo(v, b, region, fmt)).map((v) => videoView(v, b));
    const hits = vids.filter((v) => v.vsAvg && v.channel.avgViews >= 1000 && v.views >= 30000).sort((x, y) => y.vsAvg - x.vsAvg).slice(0, 12);
    const gems = list.filter((c) => c.subs <= 50000 && c.ratio >= 2 && c.uploads30 >= (isLong(fmt) ? 2 : 4));
    const seed = Number(kstDate(Date.now()).replace(/-/g, '')); // 날짜가 같으면 같은 채널이 나오도록
    const discover = [...gems].sort((x, y) => ((parseInt(x.id.slice(-4), 36) ^ seed) % 9973) - ((parseInt(y.id.slice(-4), 36) ^ seed) % 9973)).slice(0, 6);
    const ratios = list.map((c) => c.ratio).filter((r) => r != null);
    const summary = { channels: list.length, avgRatio: ratios.length ? ratios.reduce((s, r) => s + r, 0) / ratios.length : null, honeyChannels: list.filter((c) => c.honey >= 60).length, maxRevenue: list.reduce((m, c) => Math.max(m, c.revenue), 0) };
    return { status: status(b), summary, radar24: by('d1'), radar72: by('d3'), newborn, hits, honeyTop: [...list].sort((x, y) => y.honey - x.honey || y.revenue - x.revenue).slice(0, 3), discover, categories: CATEGORIES };
  }

  async function daily({ date, lens = 'views', cut: min = 0, region = 'KR', fmt }) {
    const b = await base(); const d = date || kstDate(Date.now());
    const f = (await get(K.vid(d))) || {};
    let list = Object.entries(f).map(([id, v]) => ({ id, date: d, ...v })).filter((v) => okVideo(v, b, region, fmt)).map((v) => videoView(v, b)).filter((v) => v.views >= min);
    if (lens === 'new') list = list.filter((v) => v.channel.ageDays != null && v.channel.ageDays <= 90);
    if (lens === 'ratio') list = list.filter((v) => v.vsSubs != null);
    const key = { views: (v) => v.views, velocity: (v) => v.velocity, ratio: (v) => v.vsSubs, new: (v) => v.views }[lens] || ((v) => v.views);
    list.sort((x, y) => key(y) - key(x));
    return { date: d, total: list.length, videos: list.slice(0, 200) };
  }

  async function explore(q) {
    const b = await base();
    const scope = q.niche ? (await nicheScope(q.niche)).ok : null;
    let list = scope ? all(b, null, q.fmt).filter((c) => scope.has(c.id)) : all(b, q.region || 'KR', q.fmt);
    if (q.cat) list = list.filter((c) => c.category === q.cat);
    const f = new Set((q.filter || '').split(',').filter(Boolean));
    if (f.has('fav')) list = list.filter((c) => c.watched);
    if (f.has('gem')) list = list.filter((c) => c.subs <= 50000 && c.ratio >= 2);
    if (f.has('rising')) list = list.filter((c) => c.surge >= 80 || (c.d1 && c.avgViews && c.d1.views / (c.d1.hours / 24) > c.avgViews * 2));
    if (f.has('new')) list = list.filter((c) => c.ageDays <= 90);
    if (f.has('active')) list = list.filter((c) => c.uploads7 >= (isLong(q.fmt) ? 1 : 3));
    if (q.ageMax) list = list.filter((c) => c.ageDays <= +q.ageMax);
    if (q.ratioMin) list = list.filter((c) => c.ratio >= +q.ratioMin);
    if (q.subsMin) list = list.filter((c) => c.subs >= +q.subsMin);
    if (q.subsMax) list = list.filter((c) => c.subs <= +q.subsMax);
    if (q.revMin) list = list.filter((c) => c.revenue >= +q.revMin);
    if (q.q) { const s = q.q.toLowerCase(); list = list.filter((c) => (c.title + ' ' + c.handle).toLowerCase().includes(s)); }
    const sort = { honey: (c) => c.honey * 1e12 + c.revenue, surge: (c) => c.surge * 1e6 + (c.ratio || 0), ratio: (c) => c.ratio || 0, revenue: (c) => c.revenue, subs: (c) => c.subs, growth: (c) => c.growth || 0, d1: (c) => (c.d1 ? c.d1.views / c.d1.hours : -1), newest: (c) => -c.ageDays, avg: (c) => c.avgViews || 0 }[q.sort] || ((c) => c.honey);
    list.sort((x, y) => sort(y) - sort(x));
    const page = Math.max(1, +q.page || 1), size = 60;
    return { total: list.length, page, pages: Math.ceil(list.length / size), channels: list.slice((page - 1) * size, page * size), categories: CATEGORIES };
  }

  async function top({ days = 2, region = 'KR', fmt }) {
    const b = await base(); const n = Math.max(1, Math.min(14, +days || 2));
    const vids = (await recentVideos(n)).filter((v) => okVideo(v, b, region, fmt)).sort((x, y) => y.v - x.v);
    const seen = new Set(), out = [];
    for (const v of vids) { if (seen.has(v.c)) continue; seen.add(v.c); out.push(videoView(v, b)); if (out.length >= 300) break; }
    return { days: n, videos: out };
  }

  // 한 채널의 지난 기록을 한 번에 읽음 (기록 파일마다 그 채널 줄만 골라서)
  async function series(id) {
    const rows = await db.sb(`settings?key=like.finder:snap:*&select=at:value->>at,row:value->c->${encodeURIComponent(id)}&order=key.asc`);
    return rows.filter((r) => r.row).map((r) => ({ at: r.at, subs: r.row[0], views: r.row[1], videos: r.row[2] }));
  }
  async function channel(id, fmt) {
    const b = await base(); if (!b.pool[id]) throw new Error('목록에 없는 채널입니다');
    if (!fmt || !has(b.pool[id], fmt)) fmt = b.pool[id].avg != null ? 'short' : 'long';
    const token = await getToken();
    const yt = (path, params) => gfetch(YT + path + '?' + new URLSearchParams(params), token);
    const [ser, st] = await Promise.all([series(id), listOf(id, isLong(fmt) ? 'l' : 's', yt).catch(() => ({ list: [] }))]);
    const m = metrics(id, b, fmt), w = b.user.watch[id] || null;
    const avg = st.avg || m.avgViews;
    const user = await getUser(); // 최근 본 채널 기록
    user.recent = [id, ...user.recent.filter((x) => x !== id)].slice(0, 30); await set(K.user, user); if (cache) cache.user = user;
    return { fmt, channel: m, series: ser, videos: (st.list || []).map((v) => ({ ...v, long: isLong(fmt), vsAvg: avg ? v.views / avg : null, bookmarked: !!user.bookmarks[v.id] })), watch: w ? { ...w, growth: { subs: m.subs - w.s, views: m.views - w.v, subsPct: w.s ? (m.subs - w.s) / w.s : null, viewsPct: w.v ? (m.views - w.v) / w.v : null } } : null };
  }

  // 채널 주소·@핸들·채널 ID로 바로 진단 (목록에 없으면 등록)
  async function diagnose(input, fmt) {
    const q = String(input || '').trim(); if (!q) throw new Error('채널 주소나 @핸들을 입력하세요');
    const token = await getToken(); const yt = (path, params) => gfetch(YT + path + '?' + new URLSearchParams(params), token);
    const idM = /(UC[\w-]{22})/.exec(q), hM = /@([^\/\s?]+)/.exec(q);
    const parts = { part: 'snippet,statistics,topicDetails', maxResults: 1 };
    let j;
    if (idM) j = await yt('channels', { ...parts, id: idM[1] });
    else j = await yt('channels', { ...parts, forHandle: '@' + decodeURIComponent(hM ? hM[1] : q.replace(/^.*\//, '')) });
    const c = j.items?.[0]; if (!c) throw new Error('채널을 찾지 못했어요. @핸들이나 채널 주소를 그대로 붙여 넣어 보세요');
    const pool = (await get(K.pool)) || {};
    if (!pool[c.id]) {
      const none = () => ({ count: 0, raw: [], list: [] });
      const [sh, lf] = await Promise.all([listOf(c.id, 's', yt).catch(none), listOf(c.id, 'l', yt).catch(none)]);
      if (sh.count < 3 && lf.count < 3) throw new Error('이 채널은 공개된 영상이 3개 미만이라 분석할 수 없어요');
      const nowIso = new Date().toISOString(), s = c.statistics || {};
      const e = { f: nowIso, t: cut(c.snippet.title, 100), h: c.snippet.customUrl || '', th: c.snippet.thumbnails?.default?.url || '', co: c.snippet.country || '', p: c.snippet.publishedAt, cat: catOf(c.topicDetails?.topicCategories), s: +s.subscriberCount || 0, v: +s.viewCount || 0, n: +s.videoCount || 0, manual: true };
      applyLists(e, sh, lf, nowIso);
      pool[c.id] = e;
      await classifyPending({ [c.id]: e }, { [c.id]: [...sh.list, ...lf.list].slice(0, 8).map((v) => v.title) }, 1).catch(() => {});
      await set(K.pool, pool); invalidate();
    }
    return channel(c.id, fmt);
  }

  /* ================= 내 활동 ================= */
  async function userAction(a) {
    const b = await base(); const u = await getUser(); const now = new Date().toISOString();
    if (a.type === 'watch') {
      if (a.on === false) delete u.watch[a.id];
      else if (!u.watch[a.id]) { const c = b.pool[a.id]; if (!c) throw new Error('목록에 없는 채널입니다'); const cur = b.now[a.id] || [c.s, c.v]; u.watch[a.id] = { at: now, s: cur[0], v: cur[1], tags: [], memo: '' }; }
    } else if (a.type === 'hide') { if (a.on === false) delete u.hidden[a.id]; else u.hidden[a.id] = now; }
    else if (a.type === 'memo') { if (u.watch[a.id]) u.watch[a.id].memo = cut(a.memo, 2000); else throw new Error('메모는 찜한 채널에 남길 수 있어요'); }
    else if (a.type === 'tags') { if (u.watch[a.id]) u.watch[a.id].tags = (a.tags || []).map((t) => cut(String(t).trim(), 20)).filter(Boolean).slice(0, 8); }
    else if (a.type === 'bookmark') { if (a.on === false) delete u.bookmarks[a.video.id]; else u.bookmarks[a.video.id] = { at: now, title: cut(a.video.title, 100), channelId: a.video.channelId, channel: cut(a.video.channel, 60), views: +a.video.views || 0, long: !!a.video.long, note: cut(a.video.note, 300) }; }
    else throw new Error('알 수 없는 동작');
    await set(K.user, u); if (cache) cache.user = u;
    return { ok: true };
  }
  async function activity(fmt) {
    const b = await base(); const u = b.user;
    const m = (id) => { const c = b.pool[id]; return c ? metrics(id, b, has(c, fmt) ? fmt : c.avg != null ? 'short' : 'long') : null; };
    const watch = Object.entries(u.watch).map(([id, w]) => { const x = m(id); return x && { ...x, since: w.at, tags: w.tags || [], memo: w.memo || '', growth: { subs: x.subs - w.s, views: x.views - w.v, subsPct: w.s ? (x.subs - w.s) / w.s : null, viewsPct: w.v ? (x.views - w.v) / w.v : null } }; }).filter(Boolean).sort((x, y) => y.since.localeCompare(x.since));
    return { watch, recent: u.recent.map(m).filter(Boolean), hidden: Object.keys(u.hidden).map(m).filter(Boolean), bookmarks: Object.entries(u.bookmarks).map(([id, v]) => ({ id, ...v })).sort((x, y) => y.at.localeCompare(x.at)), status: status(b) };
  }

  const setConfig = async (c) => { const cur = (await get(K.config)) || {}; const next = { ...cur }; for (const k of ['regions', 'searchesPerRun', 'longSearches', 'maxNewPerRun', 'refreshPerRun', 'keywords']) if (c[k] != null) next[k] = c[k]; await set(K.config, next); return config(); };
  return { nicheHits, niches, setNiche, classifyAll, collect, dashboard, daily, explore, top, channel, diagnose, userAction, activity, config, setConfig, status: async () => status(await base()), isRunning: () => running };
};
