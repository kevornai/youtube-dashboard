/* ===== 수익 밴드: 업로드 양에 따라 이번 달 수익이 어디쯤에서 끝날지 =====
 * app.js 의 state, TODAY, ymd, addDays, won, num, esc, chById, MONTH_PREFIX, DAYS_IN_MONTH, latestFullDay 사용
 *
 * 계산 방식 (AI 사용 안 함, 비용 0원)
 *   월말 수익 = ① 이미 번 돈
 *             + ② 오래된 영상들이 매일 벌어주는 돈 × 남은 날
 *             + ③ 최근 30일 안에 올린 영상이 앞으로 더 벌 돈
 *             + ④ 앞으로 올릴 영상이 월말까지 벌 돈
 *   ③④는 영상마다 편차가 커서, 같은 채널·형식의 과거 영상 성적에서 무작위로 뽑아
 *   3,000번 계산한 뒤 하위 10% ~ 상위 10% 구간을 밴드로 보여줌.
 */
const MAX_SHORTS_PER_DAY = 4; // "최대로 하면" 시나리오: 전 채널 합쳐 하루 쇼츠 4개
const BAND_RUNS = 3000;

function mulberry32(a) { // 새로고침해도 숫자가 흔들리지 않게 고정된 난수
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const daysBetween = (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 864e5);
const cumOf = (curve, n) => { let s = 0; for (let i = 0; i < Math.min(n, curve.length); i++) s += curve[i]; return s; };
const pctl = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];

function computeBand() {
  const through = latestFullDay();
  const withCurve = state.videos.filter((v) => v.curve && v.curve.length && v.date);
  if (!through || withCurve.length < 5) return null;

  const today = ymd(TODAY);
  const monthEnd = `${MONTH_PREFIX}-${String(DAYS_IN_MONTH).padStart(2, '0')}`;
  const D = daysBetween(through, monthEnd);            // 수익이 아직 안 들어온 날 수 (집계 지연 포함)
  const gkey = (v) => v.channelId + '|' + (v.type || 'short');
  const pools = {};
  withCurve.forEach((v) => (pools[gkey(v)] ||= []).push(v.curve));
  // n일치 이상 데이터가 있는 과거 영상 중 하나를 뽑음. 없으면 가장 긴 것들로 대신함
  const pick = (g, n, rnd) => {
    const all = pools[g]; if (!all) return null;
    let ok = all.filter((c) => c.length >= n);
    if (!ok.length) { const mx = Math.max(...all.map((c) => c.length)); ok = all.filter((c) => c.length === mx); }
    return ok[Math.floor(rnd() * ok.length)];
  };

  // ① 이미 번 돈
  const mtd = state.daily.filter((r) => r.date.startsWith(MONTH_PREFIX) && r.date <= through).reduce((s, r) => s + r.revenue, 0);

  // ② 오래된 영상의 하루 수익 = 최근 7일 채널 수익 − 최근 30일 안에 올린 영상의 수익
  const youngSince = ymd(addDays(new Date(through + 'T00:00:00'), -30));
  const young = withCurve.filter((v) => v.date > youngSince);
  let catalogDaily = 0;
  state.channels.forEach((c) => {
    let sum = 0, n = 0;
    for (let k = 0; k < 7; k++) {
      const d = ymd(addDays(new Date(through + 'T00:00:00'), -k));
      const ch = state.daily.filter((r) => r.channelId === c.id && r.date === d).reduce((s, r) => s + r.revenue, 0);
      const yg = young.filter((v) => v.channelId === c.id).reduce((s, v) => { const a = daysBetween(v.date, d); return s + (a >= 0 && a < v.curve.length ? v.curve[a] : 0); }, 0);
      sum += Math.max(0, ch - yg); n++;
    }
    catalogDaily += sum / n;
  });
  const catalog = catalogDaily * D;

  // 최근 30일 업로드 속도 (채널·형식별, 하루당)
  const since30 = ymd(addDays(TODAY, -30));
  const rate = {};
  state.videos.filter((v) => v.date > since30 && v.date <= today).forEach((v) => (rate[gkey(v)] = (rate[gkey(v)] || 0) + 1 / 30));
  const shortGroups = Object.keys(rate).filter((g) => g.endsWith('|short') && pools[g]);
  const shortTotal = shortGroups.reduce((s, g) => s + rate[g], 0);
  const uploadedToday = state.videos.filter((v) => v.date === today).length;
  const uploadDays = []; // 오늘부터 월말까지
  for (let d = today; d <= monthEnd; d = ymd(addDays(new Date(d + 'T00:00:00'), 1))) uploadDays.push(d);

  // 느슨할 때 속도: 최근 180일을 7일씩 묶어 하루씩 밀어 가며 훑고, 업로드가 적었던 하위 25% 주간의 평균 속도(채널·형식별, 하루당)
  const slow = (() => {
    const dated = state.videos.filter((v) => v.date && v.date <= today);
    if (!dated.length) return null;
    const first = dated.reduce((m, v) => (v.date < m ? v.date : m), today);
    const span = Math.min(180, daysBetween(first, today));
    if (span < 56) return null; // 8주가 안 되면 통계로 보기 어려움
    const byDay = {}; // 날짜 -> {그룹: 개수}
    dated.forEach((v) => { const d = (byDay[v.date] ||= {}); d[gkey(v)] = (d[gkey(v)] || 0) + 1; });
    const weeks = [];
    for (let e = 0; e + 7 <= span; e++) {
      const w = {}; let total = 0;
      for (let k = 0; k < 7; k++) { const d = byDay[ymd(addDays(TODAY, -(e + k)))]; if (d) for (const g in d) { w[g] = (w[g] || 0) + d[g]; total += d[g]; } }
      weeks.push({ w, total });
    }
    weeks.sort((a, b) => a.total - b.total);
    const low = weeks.slice(0, Math.max(1, Math.ceil(weeks.length * 0.25)));
    const r = {}; low.forEach(({ w }) => { for (const g in w) r[g] = (r[g] || 0) + w[g] / 7 / low.length; });
    return { rate: r, perWeek: low.reduce((s, x) => s + x.total, 0) / low.length, weeks: weeks.length };
  })();
  const paceWeek = Object.values(rate).reduce((s, x) => s + x, 0) * 7;
  // 느슨할 때가 지금 속도보다 빠르게 나오면(지금이 가장 느슨한 시기) 지금 속도를 그대로 씀
  const slowRate = slow && slow.perWeek < paceWeek ? slow.rate : slow ? rate : Object.fromEntries(Object.entries(rate).map(([g, x]) => [g, x / 2]));
  const slowWeek = Object.values(slowRate).reduce((s, x) => s + x, 0) * 7;
  const byRate = (rt) => (rnd) => {
    const out = [];
    uploadDays.forEach((d) => { if (d === today && uploadedToday) return;
      Object.keys(rt).forEach((g) => { if (!pools[g]) return; let n = Math.floor(rt[g]); if (rnd() < rt[g] - n) n++; for (let i = 0; i < n; i++) out.push([g, d]); }); });
    return out;
  };

  const scenarios = [
    { key: 'slow', label: '느슨할 때 속도로 올리면', perWeek: slowWeek, plan: byRate(slowRate) },
    { key: 'pace', label: '지금 속도로 올리면', perWeek: paceWeek, plan: (rnd) => {
      const out = [];
      uploadDays.forEach((d) => { if (d === today && uploadedToday) return;
        Object.keys(rate).forEach((g) => { if (!pools[g]) return; let n = Math.floor(rate[g]); if (rnd() < rate[g] - n) n++; for (let i = 0; i < n; i++) out.push([g, d]); }); });
      return out;
    } },
    { key: 'max', label: `하루 쇼츠 ${MAX_SHORTS_PER_DAY}개씩 올리면`, perWeek: MAX_SHORTS_PER_DAY * 7, plan: (rnd) => {
      const out = [];
      if (!shortGroups.length) return out;
      uploadDays.forEach((d) => { const n = d === today ? Math.max(0, MAX_SHORTS_PER_DAY - uploadedToday) : MAX_SHORTS_PER_DAY;
        for (let i = 0; i < n; i++) { let r = rnd() * shortTotal, g = shortGroups[0]; for (const x of shortGroups) { r -= rate[x]; if (r <= 0) { g = x; break; } } out.push([g, d]); } });
      return out;
    } },
  ];

  const futureDates = Array.from({ length: Math.max(0, D) }, (_, k) => ymd(addDays(new Date(through + 'T00:00:00'), k + 1)));
  const results = scenarios.map((sc, si) => {
    const rnd = mulberry32(20261126 + si);
    const totals = new Float64Array(BAND_RUNS);
    const daily = new Float32Array(BAND_RUNS * D); // 실행마다 날짜별(수익 집계 다음 날 ~ 말일) 하루 수익
    let uploads = 0;
    for (let run = 0; run < BAND_RUNS; run++) {
      let t = mtd + catalog;
      const row = run * D;
      for (let k = 0; k < D; k++) daily[row + k] = catalogDaily;
      // 영상 하나의 날짜별 수익을 더함: vd에 올린 영상이 참고 곡선 ref대로 번다고 보고, from일차부터
      const addDaily = (vd, ref, from, scale) => { const a0 = daysBetween(vd, through) + 1; for (let k = Math.max(0, from - a0); k < D; k++) { const a = a0 + k; if (a >= ref.length) break; if (a >= 0) daily[row + k] += ref[a] * scale; } };
      // ③ 이미 올린 최근 영상의 남은 수익
      for (const v of young) {
        const have = Math.min(v.curve.length, daysBetween(v.date, through) + 1);
        const need = daysBetween(v.date, monthEnd) + 1;
        if (need <= have) continue;
        const mine = cumOf(v.curve, have), ref = pick(gkey(v), need, rnd);
        if (!ref) continue;
        const refHave = cumOf(ref, have), refNeed = cumOf(ref, need);
        t += mine > 0 && refHave > 0 ? mine * (refNeed / refHave - 1) : refNeed - refHave; // 잘되고 있는 영상은 계속 잘된다고 봄
        addDaily(v.date, ref, have, mine > 0 && refHave > 0 ? mine / refHave : 1);
      }
      // 수익 집계가 아직 안 된 날짜에 이미 올린 영상
      for (const v of state.videos) {
        if (!(v.date > through && v.date <= today) || !pools[gkey(v)]) continue;
        const ref = pick(gkey(v), daysBetween(v.date, monthEnd) + 1, rnd);
        if (ref) { t += cumOf(ref, daysBetween(v.date, monthEnd) + 1); addDaily(v.date, ref, 0, 1); }
      }
      // ④ 앞으로 올릴 영상
      const plan = sc.plan(rnd);
      uploads += plan.length;
      for (const [g, d] of plan) { const n = daysBetween(d, monthEnd) + 1, ref = pick(g, n, rnd); if (ref) { t += cumOf(ref, n); addDaily(d, ref, 0, 1); } }
      totals[run] = t;
    }
    const s = Array.from(totals).sort((a, b) => a - b);
    // 날짜별로 3000번 실행의 낮은 값(10%)·가운데 값·높은 값(90%)
    const days = { low: [], mid: [], high: [] }, col = new Float32Array(BAND_RUNS);
    for (let k = 0; k < D; k++) { for (let run = 0; run < BAND_RUNS; run++) col[run] = daily[run * D + k]; const c = Array.from(col).sort((a, b) => a - b); days.low.push(Math.round(pctl(c, 0.1))); days.mid.push(Math.round(pctl(c, 0.5))); days.high.push(Math.round(pctl(c, 0.9))); }
    // 누적: 실행마다 이번 달 날짜만 차례로 더한 뒤, 날짜별로 낮은 값·가운데 값·높은 값을 뽑음 (지난달에 속한 미집계 날짜는 제외)
    const cum = { low: [], mid: [], high: [] }, run2 = new Float64Array(BAND_RUNS).fill(mtd);
    for (let k = 0; k < D; k++) {
      const inMonth = futureDates[k].startsWith(MONTH_PREFIX);
      if (inMonth) for (let run = 0; run < BAND_RUNS; run++) run2[run] += daily[run * D + k];
      const c = Array.from(run2).sort((a, b) => a - b);
      cum.low.push(Math.round(pctl(c, 0.1))); cum.mid.push(Math.round(pctl(c, 0.5))); cum.high.push(Math.round(pctl(c, 0.9)));
    }
    const last = D - 1;
    return { key: sc.key, label: sc.label, perWeek: sc.perWeek, uploads: Math.round(uploads / BAND_RUNS), low: D > 0 ? cum.low[last] : pctl(s, 0.1), mid: D > 0 ? cum.mid[last] : pctl(s, 0.5), high: D > 0 ? cum.high[last] : pctl(s, 0.9), days, cum };
  });

  // 오늘 쇼츠 1개를 올리면 월말까지 보통 얼마 (채널 선택 참고용)
  const n = daysBetween(today, monthEnd) + 1;
  const perVideo = shortGroups.map((g) => {
    const vals = pools[g].filter((c) => c.length >= Math.min(n, 5)).map((c) => cumOf(c, n)).sort((a, b) => a - b);
    return vals.length ? { name: chById(g.split('|')[0]).name, mid: pctl(vals, 0.5), high: pctl(vals, 0.9), n: vals.length } : null;
  }).filter(Boolean).sort((a, b) => b.mid - a.mid);

  const ctx = { pools, pick, gkey, young, rate, shortGroups, shortTotal, catalogDaily, through, today, monthEnd, uploadDays, uploadedToday };
  return { slow: slow ? { perWeek: slowWeek, weeks: slow.weeks, usedPace: !(slow.perWeek < paceWeek) } : null, futureDates, through, mtd, catalogDaily, daysLeft: uploadDays.length, results, perVideo, videos: withCurve.length, next: computeNextMonth(ctx) };
}

/* ----- 다음 달 계획: 하루에 쇼츠를 몇 개 올리면 다음 달 수익이 어디쯤일지 -----
 * 이번 달 남은 기간은 지금 속도로 올린다고 보고, 다음 달 1일~말일 수익만 계산.
 * 롱폼은 모든 시나리오에서 지금 속도 그대로.
 */
const NEXT_RUNS = 1500;
function computeNextMonth(c) {
  if (!c.shortGroups.length) return null;
  const first = new Date(TODAY.getFullYear(), TODAY.getMonth() + 1, 1);
  const s2 = ymd(first), e2 = ymd(new Date(first.getFullYear(), first.getMonth() + 1, 0));
  const n2 = daysBetween(s2, e2) + 1;
  const days2 = Array.from({ length: n2 }, (_, i) => ymd(addDays(first, i)));
  const longGroups = Object.keys(c.rate).filter((g) => g.endsWith('|long') && c.pools[g]);
  const inMonth = (ref, upload) => cumOf(ref, daysBetween(upload, e2) + 1) - cumOf(ref, Math.max(0, daysBetween(upload, s2)));
  const countFor = (r, rnd) => { let n = Math.floor(r); if (rnd() < r - n) n++; return n; };
  const pickShortGroup = (rnd) => { let r = rnd() * c.shortTotal; for (const g of c.shortGroups) { r -= c.rate[g]; if (r <= 0) return g; } return c.shortGroups[0]; };

  const paces = [...new Set([Math.round(c.shortTotal * 100) / 100, 1, 2, 3, MAX_SHORTS_PER_DAY])].sort((x, y) => x - y);
  const results = paces.map((pace, si) => {
    const rnd = mulberry32(777 + si);
    const totals = new Float64Array(NEXT_RUNS);
    for (let run = 0; run < NEXT_RUNS; run++) {
      let t = c.catalogDaily * n2;
      // 이미 올린 최근 영상이 다음 달에 벌 돈
      for (const v of c.young) {
        const have = Math.min(v.curve.length, daysBetween(v.date, c.through) + 1);
        const ref = c.pick(c.gkey(v), 35, rnd); if (!ref) continue;
        const mine = cumOf(v.curve, have), refHave = cumOf(ref, have);
        t += (mine > 0 && refHave > 0 ? mine / refHave : 1) * inMonth(ref, v.date);
      }
      for (const v of state.videos) {
        if (!(v.date > c.through && v.date <= c.today) || !c.pools[c.gkey(v)]) continue;
        const ref = c.pick(c.gkey(v), 35, rnd); if (ref) t += inMonth(ref, v.date);
      }
      // 이번 달 남은 날: 지금 속도로 올린 영상의 꼬리 수익
      for (const d of c.uploadDays) {
        if (d === c.today && c.uploadedToday) continue;
        for (const g of Object.keys(c.rate)) { if (!c.pools[g]) continue; for (let i = countFor(c.rate[g], rnd); i > 0; i--) { const ref = c.pick(g, 35, rnd); if (ref) t += inMonth(ref, d); } }
      }
      // 다음 달 업로드
      for (const d of days2) {
        for (let i = countFor(pace, rnd); i > 0; i--) { const ref = c.pick(pickShortGroup(rnd), daysBetween(d, e2) + 1, rnd); if (ref) t += inMonth(ref, d); }
        for (const g of longGroups) for (let i = countFor(c.rate[g], rnd); i > 0; i--) { const ref = c.pick(g, daysBetween(d, e2) + 1, rnd); if (ref) t += inMonth(ref, d); }
      }
      totals[run] = t;
    }
    const s = Array.from(totals).sort((x, y) => x - y);
    return { pace, isCurrent: Math.abs(pace - c.shortTotal) < 0.006, uploads: Math.round(pace * n2), low: pctl(s, 0.1), mid: pctl(s, 0.5), high: pctl(s, 0.9) };
  });

  // 목표에 닿는 데 필요한 하루 쇼츠 개수 (가운데 값 기준, 구간 사이는 직선으로 이음)
  const goal = state.goals.revenue || 0;
  let need = null;
  if (goal) {
    if (results[0].mid >= goal) need = results[0].pace;
    for (let i = 1; i < results.length && need == null; i++) {
      const a = results[i - 1], b = results[i];
      if (b.mid >= goal) need = a.pace + ((goal - a.mid) / (b.mid - a.mid)) * (b.pace - a.pace);
    }
  }
  // 쇼츠 1개가 30일 동안 버는 돈 (채널별). 많이 올릴수록 합계는 '보통'이 아니라 '평균'을 따라감
  const perShort = c.shortGroups.map((g) => {
    const v = c.pools[g].filter((x) => x.length >= 30).map((x) => cumOf(x, 30)).sort((x, y) => x - y);
    return v.length ? { name: chById(g.split('|')[0]).name, share: c.rate[g] / c.shortTotal, mid: pctl(v, 0.5), mean: v.reduce((x, y) => x + y, 0) / v.length, n: v.length } : null;
  }).filter(Boolean).sort((x, y) => y.mean - x.mean);
  return { month: first.getMonth() + 1, days: n2, results, need, goal, perShort, currentPace: c.shortTotal };
}

let bandCache = null;
function renderBand() {
  let b = null;
  try { b = computeBand(); } catch (e) { console.warn('band', e); }
  bandCache = b;
  const man = (v) => (v >= 10000 ? (v / 10000).toFixed(v >= 1e6 ? 0 : 1).replace(/\.0$/, '') + '만' : num(v));
  const next = $('#next-month');
  if (next) { next.innerHTML = b?.next ? nextMonthHTML(b.next, man) : ''; next.hidden = !b?.next; }
  if (b) {
    // 상단 "월말 예상 수익" 숫자도 같은 계산으로 맞춤
    const pace = b.results.find((r) => r.key === 'pace');
    $('#kpi-forecast').textContent = won(pace.mid);
    $('#kpi-forecast-sub').textContent = `지금 속도 기준 · ${man(pace.low)} ~ ${man(pace.high)}원`;
  }
  if (typeof renderCharts === 'function') renderCharts();
  if (typeof renderCoach === 'function' && !coachBusy) renderCoach();
}

function nextMonthHTML(nx, man) {
  const max = Math.max(nx.goal, ...nx.results.map((r) => r.high)) * 1.04;
  const x = (v) => (v / max) * 100;
  const top = nx.results[nx.results.length - 1];
  let verdict;
  if (!nx.goal) verdict = '월 수익 목표를 설정하면 필요한 업로드 개수를 계산해요.';
  else if (nx.need != null) verdict = `목표 ${won(nx.goal)}에 닿으려면 <b>하루 쇼츠 약 ${nx.need.toFixed(1)}개</b> (한 달 약 ${Math.round(nx.need * nx.days)}개)가 필요해요. 지금은 하루 ${nx.currentPace.toFixed(1)}개예요.`;
  else verdict = `하루 쇼츠 ${top.pace}개(한 달 ${top.uploads}개)를 올려도 가운데 값이 <b>${won(top.mid)}</b>로 목표 ${won(nx.goal)}의 ${Math.round((top.mid / nx.goal) * 100)}%예요. 잘 풀린 경우(상위 10%)는 ${won(top.high)}예요.`;
  return `
    <div>
      <div class="card-head" style="margin-bottom:10px"><h2>${nx.month}월 계획</h2><span class="muted" style="margin:0;font-size:12px">하루에 쇼츠를 몇 개 올리느냐에 따른 ${nx.month}월 한 달 수익</span></div>
      <div class="band-verdict">${verdict}</div>
      <div class="band-rows">${nx.results.map((r) => `
        <div class="band-row">
          <div class="band-label"><b>하루 ${r.pace}개${r.isCurrent ? ' (지금 속도)' : ''}</b><small>한 달 쇼츠 약 ${r.uploads}개</small></div>
          <div class="band-track">
            ${nx.goal ? `<div class="band-goal" style="left:${x(nx.goal)}%"></div>` : ''}
            <div class="band-bar" style="left:${x(r.low)}%;width:${Math.max(0.6, x(r.high) - x(r.low))}%;background:${r.isCurrent ? '#3b82f6' : '#10b981'}"></div>
            <div class="band-mid" style="left:${x(r.mid)}%"></div>
          </div>
          <div class="band-num"><b>${won(r.mid)}</b><small>${man(r.low)} ~ ${man(r.high)}원</small></div>
        </div>`).join('')}
      </div>
      <p class="muted band-note">쇼츠 1개가 30일 동안 버는 돈: ${nx.perShort.map((p) => `<b>${esc(p.name)}</b> 보통 ${won(p.mid)} · 평균 ${won(p.mean)} (지금 비중 ${Math.round(p.share * 100)}%)`).join(' / ')}.
        채널 비중은 지금 그대로, 롱폼은 지금 속도 그대로라고 봤어요. 더 많이 올려도 영상 하나하나가 지금만큼 성과를 낸다고 가정한 값이라, 양을 늘리면서 품질이 떨어지면 이보다 낮아져요.</p>
    </div>`;
}

const _renderAllBase = renderAll;
renderAll = function () { _renderAllBase(); renderBand(); };
renderBand();
