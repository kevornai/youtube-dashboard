// 조회수 분석: "무엇이 조회수를 갈랐나"를 실제 데이터로 계산 (AI 없이 코드로만 집계)
//  - 대상: 노션 대본과 연결된 영상. 대본마다 유형·훅·주제 꼬리표가 붙어 있어야 함 (꼬리표는 AI가 한 번 분류)
//  - 채널이 커지거나 작아진 시기의 영향을 덜기 위해 "상대 성과"(같은 채널에서 비슷한 시기에 올린 영상들의 보통 조회수 대비 배수)를 같이 봄
const db = require('./db');

const median = (a) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
const quant = (a, p) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : null; };
const sum = (a) => a.reduce((x, y) => x + y, 0);
const HIT = 3; // 상대 성과가 이 배수 이상이면 "터진 영상"
const MIN_GROUP = 5; // 이보다 적은 묶음은 결론을 내지 않음

// 채널별 주제 분류표 (대시보드에서 정한 것. 필요하면 여기서 고침)
const THEMES = {
  단축키: ['가성비·저가', '고가·프리미엄', '회사·역사 사건', '특이한 구조·소재', '게이밍 성능', '주변기기(키보드 외)', '기타'],
  스키스킬: ['김연아', '현역 한국 선수', '해외 선수', '규정·채점', '기술·점프 분석', '의상·비하인드', '스키·기타 종목', '기타'],
  스윔스킬: ['자유형', '평영', '접영', '배영', '호흡·체력', '장비·기타'],
};
// 콘텐츠 유형: 단축키·스키스킬은 지식 베이스 문서의 유형표 그대로, 스윔스킬은 문서에 유형표가 없어 대시보드에서 정함
const CONTENT_TYPES = {
  단축키: ['사건형', '모순형', '가격형', '도전자형', '소재형', '제작자형', '사용 난이도형', '기술 설명형', '직촬(협찬)', '기타'],
  스키스킬: ['대회 소식형', '평행이론형', '사연형', '장면 분석형', '이유·규정형', '성장형', '기타'],
  스윔스킬: ['N가지 방법형', '이유·원인형', '실수 교정형', '훈련 계획형', '변화·효과형', '기타'],
};
const HOOK_TYPES = ['모순', '의심·반전', '숫자·가격', '통념 뒤집기', '질문', '최상급·순위', '인물 사연', '경고·실수', '목록(N가지)', '방법 약속', '기타'];

async function channelIdOf(channelName) {
  const t = (await db.getSetting('file:youtube-tokens.json')) || [];
  return t.find((x) => x.title === channelName)?.channelId || null;
}

// 한 대본 묶음(source)의 분석용 행
async function rows(src) {
  const [scripts, tags, chId] = await Promise.all([db.sourceScripts(src.name), db.getSetting('script_tags'), channelIdOf(src.channel)]);
  const curves = (chId && (await db.getSetting(`file:curves-${chId}.json`))) || {};
  const stats = (chId && (await db.getSetting(`file:vstats-${chId}.json`))) || {};
  const out = scripts.filter((s) => s.video && s.video.date).map((s) => {
    const c = curves[s.video.id], st = stats[s.video.id] || {};
    return {
      id: s.id, title: s.title, date: s.video.date, videoId: s.video.id, views: s.video.views, revenue: s.video.revenue,
      v7: c?.views?.length >= 7 ? sum(c.views.slice(0, 7)) : null,
      avgViewPct: st.avgViewPct ?? null, avgViewSec: st.avgViewSec ?? null, likes: st.likes ?? null, comments: st.comments ?? null, shares: st.shares ?? null, subs: st.subs ?? null,
      ctr: s.video.ctr, tags: (tags || {})[s.id] || null, hasBody: !!s.body,
    };
  }).sort((a, b) => a.date.localeCompare(b.date));
  // 상대 성과: 앞뒤로 가까운 시기에 올린 영상 최대 20개의 조회수 중앙값 대비 배수
  out.forEach((r, i) => {
    const near = out.slice(Math.max(0, i - 10), i + 11).filter((x) => x !== r).map((x) => x.views);
    const m = median(near);
    r.rel = m ? r.views / m : null;
  });
  return out;
}

function groupBy(list, keyFn) {
  const g = {};
  for (const r of list) { const k = keyFn(r); if (k) (g[k] ||= []).push(r); }
  return Object.entries(g).map(([name, v]) => ({
    name, n: v.length, enough: v.length >= MIN_GROUP,
    median_views: median(v.map((x) => x.views)), median_v7: median(v.map((x) => x.v7)), n_v7: v.filter((x) => x.v7 != null).length,
    median_rel: median(v.map((x) => x.rel)), hit_rate: v.filter((x) => x.rel >= HIT).length / v.length,
    median_avg_view_pct: median(v.map((x) => x.avgViewPct)),
    best: [...v].sort((a, b) => b.views - a.views).slice(0, 2).map((x) => ({ title: x.title, views: x.views })),
  })).sort((a, b) => (b.median_rel ?? 0) - (a.median_rel ?? 0));
}

// 최근 흐름: 업로드 순서대로 10개씩 묶은 7일 조회수(없으면 누적 조회수)의 중앙값
function trend(list) {
  const out = [];
  for (let i = 0; i + 10 <= list.length; i += 5) {
    const w = list.slice(i, i + 10);
    out.push({ from: w[0].date, to: w[9].date, median_views: median(w.map((x) => x.views)), median_v7: median(w.map((x) => x.v7)), hits: w.filter((x) => x.rel >= HIT).length });
  }
  return out;
}

async function analyze(src) {
  const all = await rows(src);
  const tagged = all.filter((r) => r.tags);
  const byViews = [...all].sort((a, b) => b.views - a.views);
  const total = sum(all.map((r) => r.views)) || 1;
  const top = byViews.slice(0, Math.max(1, Math.ceil(all.length / 10)));
  return {
    source: src.name, videos: all.length, tagged: tagged.length, untagged: all.filter((r) => !r.tags && r.hasBody).length,
    overall: {
      median_views: median(all.map((r) => r.views)), median_v7: median(all.map((r) => r.v7)), median_avg_view_pct: median(all.map((r) => r.avgViewPct)),
      top10_share: sum(top.map((r) => r.views)) / total, best_over_median: byViews[0] ? byViews[0].views / (median(all.map((r) => r.views)) || 1) : null, hit_rule: HIT, min_group: MIN_GROUP,
    },
    by_type: groupBy(tagged, (r) => r.tags.content_type), by_hook: groupBy(tagged, (r) => r.tags.hook_type), by_theme: groupBy(tagged, (r) => r.tags.theme),
    // 유지율과 조회수의 관계: 평균 시청 비율 상위 절반 / 하위 절반의 보통 조회수
    retention: (() => {
      const w = all.filter((r) => r.avgViewPct != null); if (w.length < 10) return null;
      const m = median(w.map((r) => r.avgViewPct)), hi = w.filter((r) => r.avgViewPct >= m), lo = w.filter((r) => r.avgViewPct < m);
      return { n: w.length, split_at_pct: m, high_median_views: median(hi.map((r) => r.views)), low_median_views: median(lo.map((r) => r.views)), high_hit_rate: hi.filter((r) => r.rel >= HIT).length / hi.length, low_hit_rate: lo.filter((r) => r.rel >= HIT).length / (lo.length || 1) };
    })(),
    trend: trend(all),
    top: byViews.slice(0, 8).map((r) => ({ title: r.title, views: r.views, rel: r.rel, avgViewPct: r.avgViewPct, tags: r.tags })),
    bottom: byViews.slice(-5).map((r) => ({ title: r.title, views: r.views, rel: r.rel, avgViewPct: r.avgViewPct, tags: r.tags })),
  };
}

// AI에게 넘기는 요약 (소재 추천·대본 작성·회고가 같은 근거를 보도록)
function insightsFor(a) {
  const slim = (g) => g.filter((x) => x.enough).map((x) => ({ name: x.name, videos: x.n, typical_views: x.median_views, vs_channel_typical: x.median_rel == null ? null : Math.round(x.median_rel * 100) / 100, hit_rate_pct: Math.round(x.hit_rate * 100), typical_avg_view_pct: x.median_avg_view_pct, best_example: x.best[0]?.title }));
  return {
    note: `영상과 연결된 대본 ${a.videos}개 중 꼬리표가 붙은 ${a.tagged}개를 코드로 집계한 값. vs_channel_typical은 비슷한 시기 영상의 보통 조회수 대비 배수(1.0 = 평소). hit는 ${a.overall.hit_rule}배 이상. ${a.overall.min_group}개 미만 묶음은 뺐다. 같이 나타난다는 뜻이지 원인이라는 증명은 아니다.`,
    channel: { typical_views: a.overall.median_views, typical_7day_views: a.overall.median_v7, typical_avg_view_pct: a.overall.median_avg_view_pct, top10pct_videos_share_of_all_views_pct: Math.round(a.overall.top10_share * 100) },
    by_content_type: slim(a.by_type), by_hook_type: slim(a.by_hook), by_theme: slim(a.by_theme), retention_vs_views: a.retention,
    recent_trend: a.trend.slice(-4),
  };
}

// 비슷한 과거 영상으로 보는 예상 범위: 같은 주제 → 같은 유형 → 채널 전체 순으로, 7일 조회수가 있는 영상이 5개 이상인 첫 묶음
async function analogs(src, { theme, content_type, hook_type }) {
  const all = (await rows(src)).filter((r) => r.v7 != null);
  const tries = [
    ['같은 주제 + 같은 유형', (r) => r.tags && r.tags.theme === theme && r.tags.content_type === content_type],
    ['같은 주제', (r) => r.tags && r.tags.theme === theme],
    ['같은 유형', (r) => r.tags && r.tags.content_type === content_type],
    ['같은 훅 방식', (r) => r.tags && r.tags.hook_type === hook_type],
    ['이 채널의 모든 영상', () => true],
  ];
  for (const [basis, f] of tries) {
    const g = all.filter(f);
    if (g.length >= MIN_GROUP) {
      const v = g.map((r) => r.v7);
      return { basis, n: g.length, low: quant(v, 0.25), mid: median(v), high: quant(v, 0.75), best: Math.max(...v), horizon: '게시 후 7일', examples: [...g].sort((a, b) => b.v7 - a.v7).slice(0, 3).map((r) => ({ title: r.title, v7: r.v7 })) };
    }
  }
  return null;
}

// 실험 장부: 대본을 노션에 넣을 때 고정해 둔 가설·예상 범위와, 영상이 올라간 뒤의 실제 결과를 나란히 놓음
// 판정은 코드가 함: 7일 조회수 가설은 비슷한 과거 영상의 상위 25% 선을 넘으면 지지, 하위 25% 선 아래면 반박, 그 사이는 보류.
// 평균 시청 비율 가설은 채널 보통보다 2%p 이상 높으면 지지, 2%p 이상 낮으면 반박. 영상 한 편의 결과라 "1회 결과"로만 취급.
async function experiments(sources) {
  const recs = await db.sb('script_reviews?select=script_id,created_at,review&review->>kind=eq.pre_upload&order=created_at.desc&limit=200');
  if (!recs.length) return [];
  const bySource = {};
  for (const src of sources) for (const r of await rows(src)) bySource[r.id] = { r, src };
  return recs.map(({ script_id, created_at, review: v }) => {
    const hit = bySource[script_id], r = hit?.r, ex = v.experiment || null, pred = v.prediction || null;
    let status = '업로드 대기', outcome = null;
    if (r) {
      const metricIsRetention = ex?.metric === '평균 시청 비율';
      if (metricIsRetention ? r.avgViewPct == null : r.v7 == null) status = '집계 대기 (게시 후 7일 필요)';
      else if (metricIsRetention) {
        const base = v.channel_typical_avg_view_pct;
        outcome = base == null ? null : r.avgViewPct >= base + 2 ? '지지' : r.avgViewPct <= base - 2 ? '반박' : '보류';
        status = '결과 나옴';
      } else {
        outcome = !pred ? null : r.v7 >= pred.high ? '지지' : r.v7 <= pred.low ? '반박' : '보류';
        status = '결과 나옴';
      }
    }
    return { script_id, source: hit?.src.name || null, title: v.title, locked_at: v.locked_at || created_at, tags: v.tags || null, experiment: ex, prediction: pred, rubric_total: v.total ?? null,
      status, outcome, actual: r ? { video_title: r.title, uploaded: r.date, views: r.views, v7: r.v7, avgViewPct: r.avgViewPct, rel: r.rel } : null, channel_typical_avg_view_pct: v.channel_typical_avg_view_pct ?? null };
  });
}
// AI에게 넘기는 과거 실험 요약
const experimentsFor = (list, source) => list.filter((e) => e.source === source && e.experiment).slice(0, 12).map((e) => ({ title: e.title, hypothesis: e.experiment.hypothesis, changed: e.experiment.changed, metric: e.experiment.metric, status: e.status, outcome_single_video: e.outcome, actual_7day_views: e.actual?.v7 ?? null, expected_range: e.prediction ? [e.prediction.low, e.prediction.high] : null, actual_avg_view_pct: e.actual?.avgViewPct ?? null }));

module.exports = { experiments, experimentsFor, rows, analyze, insightsFor, analogs, median, THEMES, CONTENT_TYPES, HOOK_TYPES, HIT, MIN_GROUP };
