/* ===== 유튜브 대시보드 - 수익 파트 =====
 * 데이터는 브라우저 localStorage에 저장됨 (나중에 YouTube Analytics API로 교체 예정)
 * state = {
 *   channels: [{id, name, color}],
 *   daily:    [{date:'YYYY-MM-DD', channelId, revenue}],   // 채널별 일 수익
 *   videos:   [{id, channelId, title, date, views, revenue}],
 *   goals:    {revenue, videos}                           // 월 목표
 * }
 */

const STORE_KEY = 'yt-dashboard-v1';
const $ = (s) => document.querySelector(s);
const won = (n) => '₩' + Math.round(n || 0).toLocaleString('ko-KR');
const num = (n) => Math.round(n || 0).toLocaleString('ko-KR');
const uid = () => Math.random().toString(36).slice(2, 10);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function ymd(d) {
  const z = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}
function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
const TODAY = new Date(); TODAY.setHours(0, 0, 0, 0);
const MONTH_PREFIX = ymd(TODAY).slice(0, 7);
const DAYS_IN_MONTH = new Date(TODAY.getFullYear(), TODAY.getMonth() + 1, 0).getDate();

/* ---------- 샘플 데이터 ---------- */
function sampleData() {
  const channels = [
    { id: 'c1', name: '메인 채널', color: '#ff3b3b' },
    { id: 'c2', name: '쇼츠 채널', color: '#3b82f6' },
    { id: 'c3', name: '서브 채널', color: '#f59e0b' },
  ];
  const base = { c1: 85000, c2: 32000, c3: 18000 };
  const daily = [];
  for (let i = 90; i >= 1; i--) {
    const d = addDays(TODAY, -i);
    const weekend = [0, 6].includes(d.getDay()) ? 1.15 : 1;
    const growth = 1 + (90 - i) / 300;
    channels.forEach((c) => {
      daily.push({ date: ymd(d), channelId: c.id, revenue: Math.round(base[c.id] * weekend * growth * (0.75 + Math.random() * 0.5)) });
    });
  }
  const topics = ['월급 300 직장인 재테크 루틴', 'AI로 대본 10분 만에 쓰는 법', '자취 1년차 현실 가계부', '편의점 신상 솔직 리뷰', '퇴근 후 2시간 부업 브이로그', '쇼츠 조회수 100만 찍은 공식', '아이폰 숨은 기능 7가지', '30대 이직 현실 후기', '하루 만원 식비 챌린지', '구독자 1만 달성 회고'];
  const videos = [];
  for (let i = 0; i < 36; i++) {
    const ch = channels[i % 3];
    const views = Math.round((ch.id === 'c2' ? 150000 : 40000) * (0.2 + Math.random() * 1.8));
    const rpm = ch.id === 'c2' ? 80 + Math.random() * 60 : 1800 + Math.random() * 2200;
    videos.push({
      id: uid(), channelId: ch.id,
      title: topics[i % topics.length] + (i >= topics.length ? ` #${Math.floor(i / topics.length) + 1}` : ''),
      date: ymd(addDays(TODAY, -Math.floor(Math.random() * 85) - 1)),
      views, revenue: Math.round((views / 1000) * rpm),
    });
  }
  return { channels, daily, videos, goals: { revenue: 5000000, videos: 20 } };
}

/* ---------- 저장 ---------- */
let state;
function load() {
  try { state = JSON.parse(localStorage.getItem(STORE_KEY)); } catch { state = null; }
  if (!state || !state.channels) { state = sampleData(); save(); }
}
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { console.warn(e); }
}

/* ---------- 계산 ---------- */
const chById = (id) => state.channels.find((c) => c.id === id) || { name: '(삭제된 채널)', color: '#999' };

function revenueOn(date, channelId) {
  return state.daily
    .filter((r) => r.date === date && (!channelId || r.channelId === channelId))
    .reduce((s, r) => s + r.revenue, 0);
}

// 채널의 예상 일 수익 = 오늘 이전 데이터가 있는 최근 7일 평균
function estDaily(channelId) {
  const rows = state.daily
    .filter((r) => r.channelId === channelId && r.date < ymd(TODAY))
    .sort((a, b) => b.date.localeCompare(a.date));
  const dates = [...new Set(rows.map((r) => r.date))].slice(0, 7);
  if (!dates.length) return 0;
  return dates.reduce((s, d) => s + revenueOn(d, channelId), 0) / dates.length;
}
// 비교용: 그 이전 7일 평균
function estDailyPrev(channelId) {
  const rows = state.daily.filter((r) => r.channelId === channelId && r.date < ymd(TODAY));
  const dates = [...new Set(rows.map((r) => r.date))].sort().reverse().slice(7, 14);
  if (!dates.length) return 0;
  return dates.reduce((s, d) => s + revenueOn(d, channelId), 0) / dates.length;
}

/* ---------- 렌더 ---------- */
function renderKPIs() {
  const est = state.channels.reduce((s, c) => s + estDaily(c.id), 0);
  const prev = state.channels.reduce((s, c) => s + estDailyPrev(c.id), 0);
  $('#kpi-daily').textContent = won(est);
  if (prev) {
    const pct = ((est - prev) / prev) * 100;
    $('#kpi-daily-sub').innerHTML = `지난주 대비 <span class="${pct >= 0 ? 'up' : 'down'}">${pct >= 0 ? '▲' : '▼'} ${Math.abs(pct).toFixed(1)}%</span> · 채널 ${state.channels.length}개 합산`;
  } else $('#kpi-daily-sub').textContent = `채널 ${state.channels.length}개 합산`;

  const monthRows = state.daily.filter((r) => r.date.startsWith(MONTH_PREFIX));
  const mtd = monthRows.reduce((s, r) => s + r.revenue, 0);
  const daysWithData = new Set(monthRows.map((r) => r.date)).size;
  $('#kpi-month').textContent = won(mtd);
  $('#kpi-month-sub').textContent = `${daysWithData}일치 입력됨`;

  const lastDate = monthRows.length ? monthRows.map((r) => r.date).sort().pop() : null;
  const remaining = lastDate ? DAYS_IN_MONTH - Number(lastDate.slice(8)) : DAYS_IN_MONTH;
  const forecast = mtd + est * remaining;
  $('#kpi-forecast').textContent = won(forecast);
  $('#kpi-forecast-sub').textContent = `남은 ${remaining}일 × 예상 일 수익`;

  const vids = state.videos.filter((v) => v.date.startsWith(MONTH_PREFIX)).length;
  $('#kpi-videos').textContent = `${vids}개`;
  $('#kpi-videos-sub').textContent = `목표 ${state.goals.videos}개`;

  $('#month-label').textContent = `${TODAY.getFullYear()}년 ${TODAY.getMonth() + 1}월 · 오늘 ${ymd(TODAY)}`;
  return { mtd, forecast, vids };
}

function donutSVG(pct, color, center, sub, size = 150) {
  const r = 58, c = 2 * Math.PI * r, p = Math.min(pct, 1);
  return `<svg width="${size}" height="${size}" viewBox="0 0 150 150">
    <circle cx="75" cy="75" r="${r}" fill="none" stroke="var(--track)" stroke-width="14"/>
    ${p > 0 ? `<circle cx="75" cy="75" r="${r}" fill="none" stroke="${color}" stroke-width="14" stroke-linecap="round"
      stroke-dasharray="${c * p} ${c}" transform="rotate(-90 75 75)" style="transition:stroke-dasharray .6s"/>` : ''}
    <text x="75" y="74" text-anchor="middle" font-size="24" font-weight="700" fill="var(--text)">${center}</text>
    <text x="75" y="95" text-anchor="middle" font-size="12" fill="var(--muted)">${sub}</text>
  </svg>`;
}

let goalDonuts = [];
function renderGoals({ mtd, forecast, vids }) {
  const g = state.goals, pctText = (p) => `${Math.round(p * 100)}%`;
  const rp = g.revenue ? mtd / g.revenue : 0, vp = g.videos ? vids / g.videos : 0, left = Math.max(g.videos - vids, 0);
  goalDonuts = [
    { pct: rp, color: 'var(--accent)', center: pctText(rp), sub: '월 수익', cap: `<b>${won(mtd)}</b> / ${won(g.revenue)}<br>월말 예상 ${Math.round((forecast / (g.revenue || 1)) * 100)}% 달성` },
    { pct: vp, color: '#3b82f6', center: pctText(vp), sub: '월 영상 개수', cap: `<b>${vids}개</b> / ${g.videos}개<br>${left ? `${left}개 남음` : '목표 달성 🎉'}` },
  ];
  // 일 수익 목표 = 월 수익 목표 ÷ 그 달 일수. 수익 데이터가 들어온 가장 최근 날짜(보통 2~3일 전) 기준
  const d = latestFullDay();
  if (!g.revenue) goalDonuts.push({ pct: 0, color: '#10b981', center: '-', sub: '일 수익', cap: `월 수익 목표 미설정<br><button class="link" onclick="goalsModal()">목표 설정하기</button>` });
  else if (!d) goalDonuts.push({ pct: 0, color: '#10b981', center: '-', sub: '일 수익', cap: '수익 데이터 없음' });
  else {
    const rev = revenueOn(d), goal = dailyGoal(d), dp = rev / goal, gap = goal - rev;
    goalDonuts.push({ pct: dp, color: '#10b981', center: pctText(dp), sub: `${Number(d.slice(5, 7))}/${Number(d.slice(8))} 일 수익`, cap: `<b>${won(rev)}</b> / ${won(goal)}<br>${gap > 0 ? `${won(gap)} 부족` : `${won(-gap)} 초과 달성 🎉`}` });
  }
  renderCoach();
}

// 해당 날짜가 속한 달의 일 수익 목표 (월 목표 ÷ 그 달 일수)
function dailyGoal(date = ymd(TODAY)) {
  const [y, m] = date.split('-').map(Number);
  return (state.goals.revenue || 0) / new Date(y, m, 0).getDate();
}

// 모든 채널의 수익이 들어온 가장 최근 날짜 (채널마다 집계 지연이 달라서 일부만 들어온 날은 제외)
function latestFullDay() {
  const chs = state.channels.map((c) => c.id).filter((id) => state.daily.some((r) => r.channelId === id));
  if (!chs.length) return null;
  const dates = [...new Set(state.daily.map((r) => r.date))].sort().reverse();
  return dates.find((dt) => chs.every((id) => state.daily.some((r) => r.date === dt && r.channelId === id))) || null;
}

function renderChannels() {
  const rows = state.channels.map((c) => ({ c, v: estDaily(c.id) }));
  const total = rows.reduce((s, r) => s + r.v, 0) || 1;
  $('#channel-list').innerHTML = rows.map(({ c, v }) => `
    <div class="ch-row">
      <div class="ch-name"><span class="dot" style="background:${c.color}"></span>${esc(c.name)}</div>
      <div class="ch-val">${won(v)}</div>
      <div class="ch-bar"><div style="width:${(v / total) * 100}%;background:${c.color}"></div></div>
    </div>`).join('') +
    `<div class="ch-total"><span>합계 (하루 예상)</span><span>${won(total === 1 ? 0 : total)}</span></div>`;
}

let chart, cumChart, chartRange = 30;
// 그래프에서 켜고 끌 수 있는 것들 (선택은 이 브라우저에 기억)
const BAND_COLOR = { max: '#10b981', pace: '#3b82f6', slow: '#f59e0b' };
const LAYERS = {
  cum: [['actual', '실제 누적', 'var(--text)'], ['max', '하루 쇼츠 4개씩 올리면', BAND_COLOR.max], ['pace', '지금 속도로 올리면', BAND_COLOR.pace], ['slow', '느슨할 때 속도로 올리면', BAND_COLOR.slow], ['goal', '월 목표', 'var(--accent)'], ['goalPace', '목표 페이스', '#9aa0a6']],
  daily: [['bars', '실제 수익', '#9aa0a6'], ['range', '앞으로 예상 (느슨할 때 ~ 하루 4개)', BAND_COLOR.pace], ['avg', '최근 7일 평균', BAND_COLOR.slow], ['goal', '일 목표선', BAND_COLOR.max]],
};
let chartShow = { cum: {}, daily: {} };
try { const saved = JSON.parse(localStorage.getItem('yt-chart-show-v2') || '{}'); chartShow = { cum: saved.cum || {}, daily: saved.daily || {} }; } catch {}
const layerOn = (g, k) => chartShow[g][k] !== false;
function renderToggles(g, el, hide = []) {
  if (!el) return;
  el.innerHTML = LAYERS[g].filter(([k]) => !hide.includes(k)).map(([k, label, color]) => `<label class="chk"><input type="checkbox" data-layer="${k}" ${layerOn(g, k) ? 'checked' : ''}><i style="background:${color}"></i>${label}</label>`).join('');
  el.onchange = (e) => { const k = e.target.dataset.layer; if (!k) return; chartShow[g][k] = e.target.checked; try { localStorage.setItem('yt-chart-show-v2', JSON.stringify(chartShow)); } catch {} renderCharts(); };
}
const chartTheme = () => { const dark = matchMedia('(prefers-color-scheme: dark)').matches; return { grid: dark ? '#262a33' : '#eef0f3', tick: dark ? '#9aa0a6' : '#6b7280', text: dark ? '#e8eaed' : '#16181d' }; };
const manWon = (v) => (v >= 10000 ? '₩' + (v / 10000).toFixed(v >= 1e6 ? 0 : 1).replace(/\.0$/, '') + '만' : won(v));
const theBand = () => (typeof bandCache !== 'undefined' && bandCache && bandCache.futureDates?.length ? bandCache : null);
function renderCharts() { renderCumChart(); renderChart(); }

/* ----- 이번 달 누적 수익: 지금까지는 실제 값, 그 뒤는 올리는 속도에 따라 세 갈래로 벌어짐 ----- */
function renderCumChart() {
  const box = $('#chart-cum'); if (!box) return;
  const band = theBand(), th = chartTheme();
  renderToggles('cum', $('#cum-toggles'), band ? [] : ['max', 'pace', 'slow']);
  if (cumChart) cumChart.destroy();
  if (!window.Chart) return;
  const dates = Array.from({ length: DAYS_IN_MONTH }, (_, i) => `${MONTH_PREFIX}-${String(i + 1).padStart(2, '0')}`);
  const totalOn = (d) => state.channels.reduce((s, c) => s + revenueOn(d, c.id), 0);
  const through = band ? band.through : latestFullDay() || '';
  let run = 0; const actual = dates.map((d) => (d <= through ? (run += totalOn(d)) : null));
  const goal = state.goals.revenue || 0;
  const line = (key, label, color, data, extra = {}) => ({ label, data, borderColor: color, backgroundColor: color, borderWidth: 2, pointRadius: 0, pointHoverRadius: 3, tension: 0.25, key, ...extra });
  const datasets = [];
  const ends = []; // 오른쪽 끝에 적을 월말 금액
  if (band) {
    const r = Object.fromEntries(band.results.map((x) => [x.key, x]));
    // 앞날 선은 마지막 실제 누적에서 출발. 달이 막 바뀌어 이번 달 실제 값이 아직 없으면 1일부터 그림
    const fut = (arr) => dates.map((d) => { if (d === through) return band.mtd; const i = band.futureDates.indexOf(d); return i >= 0 ? arr[i] : null; });
    const up = fut(r.max.cum.mid), mid = fut(r.pace.cum.mid), lo = fut(r.slow.cum.mid);
    if (layerOn('cum', 'max') && layerOn('cum', 'slow')) { // 상단과 하단 사이를 띠로 칠함
      datasets.push(line('fillTop', '', 'rgba(0,0,0,0)', up, { borderWidth: 0, fill: '+1', backgroundColor: 'rgba(59,130,246,.12)', noTip: true }));
      datasets.push(line('fillBottom', '', 'rgba(0,0,0,0)', lo, { borderWidth: 0, noTip: true }));
    }
    if (layerOn('cum', 'max')) { datasets.push(line('max', '하루 쇼츠 4개씩 올리면', BAND_COLOR.max, up)); ends.push([r.max.cum.mid.at(-1), BAND_COLOR.max]); }
    if (layerOn('cum', 'pace')) { datasets.push(line('pace', '지금 속도로 올리면', BAND_COLOR.pace, mid)); ends.push([r.pace.cum.mid.at(-1), BAND_COLOR.pace]); }
    if (layerOn('cum', 'slow')) { datasets.push(line('slow', '느슨할 때 속도로 올리면', BAND_COLOR.slow, lo, { borderDash: [5, 4] })); ends.push([r.slow.cum.mid.at(-1), BAND_COLOR.slow]); }
  }
  if (layerOn('cum', 'actual')) datasets.push(line('actual', '실제 누적', th.text, actual, { borderWidth: 3 }));
  if (goal && layerOn('cum', 'goalPace')) datasets.push(line('goalPace', '목표 페이스', '#9aa0a6', dates.map((_, i) => Math.round((goal * (i + 1)) / DAYS_IN_MONTH)), { borderWidth: 1, borderDash: [3, 3], tension: 0 }));
  const overlay = {
    id: 'cumOverlay',
    afterDatasetsDraw(c) {
      const { ctx, chartArea: a, scales: { x, y } } = c;
      ctx.save();
      if (goal && layerOn('cum', 'goal')) { // 월 목표 가로선
        const py = y.getPixelForValue(goal);
        if (py >= a.top - 1) {
          ctx.strokeStyle = '#ff5a5a'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]); ctx.beginPath(); ctx.moveTo(a.left, py); ctx.lineTo(a.right, py); ctx.stroke();
          ctx.setLineDash([]); ctx.fillStyle = '#ff5a5a'; ctx.font = '600 11px sans-serif'; ctx.textAlign = 'left'; ctx.fillText(`월 목표 ${won(goal)}`, a.left + 6, py - 6);
        }
      }
      const ti = dates.indexOf(through);
      if (band && ti >= 0) { // 여기부터 오른쪽은 예상
        const px = x.getPixelForValue(ti);
        ctx.strokeStyle = th.tick; ctx.lineWidth = 1; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(px, a.top); ctx.lineTo(px, a.bottom); ctx.stroke();
        ctx.setLineDash([]); ctx.fillStyle = th.tick; ctx.font = '11px sans-serif'; ctx.textAlign = 'left'; ctx.fillText('예상 →', px + 4, a.bottom - 6);
      }
      // 월말 금액을 오른쪽 여백에 적음 (서로 겹치지 않게 간격을 벌림)
      ctx.font = '700 12px sans-serif'; ctx.textAlign = 'left';
      let prev = -99;
      [...ends].sort((p, q) => q[0] - p[0]).forEach(([v, color]) => { let py = y.getPixelForValue(v) + 4; if (py - prev < 15) py = prev + 15; prev = py; ctx.fillStyle = color; ctx.fillText(manWon(v), a.right + 8, py); });
      ctx.restore();
    },
  };
  const top = Math.max(goal && layerOn('cum', 'goal') ? goal : 0, ...ends.map((e) => e[0]), run);
  cumChart = new Chart(box, {
    type: 'line', data: { labels: dates.map((d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`), datasets }, plugins: [overlay],
    options: {
      maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, layout: { padding: { right: ends.length ? 62 : 8 } },
      scales: {
        x: { grid: { display: false }, ticks: { color: th.tick, maxRotation: 0, autoSkip: true, maxTicksLimit: 10 } },
        y: { beginAtZero: true, suggestedMax: top * 1.08, grid: { color: th.grid }, ticks: { color: th.tick, callback: (v) => (v >= 10000 ? v / 10000 + '만' : v) } },
      },
      plugins: { legend: { display: false }, tooltip: { filter: (i) => i.raw != null && !i.dataset.noTip, callbacks: { label: (c) => ` ${c.dataset.label}: ${won(c.raw)}` } } },
    },
  });
  const note = $('#cum-note');
  if (note) {
    if (!band) note.innerHTML = '영상별 날짜별 수익이 쌓이면(유튜브 동기화 후) 월말까지의 예상 띠가 함께 그려져요.';
    else {
      const r = Object.fromEntries(band.results.map((x) => [x.key, x])), wk = (n) => `주 ${n >= 10 ? Math.round(n) : n.toFixed(1)}개`;
      note.innerHTML = `월말 예상: 느슨할 때 속도(${wk(r.slow.perWeek)})면 <b>${won(r.slow.mid)}</b>, 지금 속도(${wk(r.pace.perWeek)})면 <b>${won(r.pace.mid)}</b>, 하루 4개(주 28개)면 <b>${won(r.max.mid)}</b>.
        ${band.slow ? (band.slow.usedPace ? '최근 180일 중 지금이 가장 덜 올리는 시기라, 느슨할 때 속도를 지금 속도와 같게 봤어요.' : `"느슨할 때"는 최근 180일을 7일씩 묶어 봤을 때 업로드가 적었던 하위 25% 주간의 평균이에요.`) : '업로드 기록이 8주가 안 돼서, 느슨할 때 속도는 지금 속도의 절반으로 봤어요.'}
        ${band.perVideo.length ? `오늘 쇼츠 1개를 올리면 월말까지 보통 ${band.perVideo.map((p) => `<b>${esc(p.name)} ${won(p.mid)}</b>`).join(' · ')}.` : ''}
        선은 3,000번 계산한 결과의 가운데 값이라 실제는 위아래로 벗어날 수 있어요.`;
    }
  }
}

/* ----- 일별 수익 추이: 지난 날은 채널별 막대, 앞으로의 날은 반투명 막대(진한 부분 = 느슨할 때, 옅은 부분 = 하루 4개까지) ----- */
function renderChart() {
  const band = theBand(), th = chartTheme();
  renderToggles('daily', $('#chart-toggles'), band ? [] : ['range']);
  const showRange = band && layerOn('daily', 'range');
  const labels = [], dates = [];
  const push = (d) => { dates.push(ymd(d)); labels.push(`${d.getMonth() + 1}/${d.getDate()}`); };
  for (let i = chartRange; i >= 1; i--) push(addDays(TODAY, -i));
  if (showRange) for (let d = new Date(TODAY); ymd(d) <= band.futureDates[band.futureDates.length - 1]; d = addDays(d, 1)) push(d);
  const totalOn = (d) => state.channels.reduce((s, c) => s + revenueOn(d, c.id), 0);
  const through = band ? band.through : latestFullDay() || dates[dates.length - 1];
  const datasets = layerOn('daily', 'bars') ? state.channels.map((c) => ({
    label: c.name, backgroundColor: c.color, borderRadius: 2, order: 10, stack: 'bar',
    data: dates.map((d) => (d <= through ? revenueOn(d, c.id) : null)),
  })) : [];
  if (showRange) {
    const r = Object.fromEntries(band.results.map((x) => [x.key, x]));
    const at = (arr, d) => { const i = band.futureDates.indexOf(d); return i >= 0 ? arr[i] : null; };
    const lo = dates.map((d) => at(r.slow.days.mid, d)), hi = dates.map((d) => at(r.max.days.mid, d));
    datasets.push({ label: '느슨할 때 속도면', backgroundColor: 'rgba(59,130,246,.5)', borderRadius: 2, order: 10, stack: 'bar', isRange: true, real: lo, data: lo });
    datasets.push({ label: '하루 4개씩 올리면', backgroundColor: 'rgba(59,130,246,.2)', borderRadius: 2, order: 10, stack: 'bar', isRange: true, real: hi, data: hi.map((v, i) => (v == null ? null : Math.max(0, v - lo[i]))) });
  }
  if (layerOn('daily', 'avg')) datasets.push({ type: 'line', label: '최근 7일 평균', borderColor: BAND_COLOR.slow, backgroundColor: BAND_COLOR.slow, borderWidth: 2, pointRadius: 0, pointHoverRadius: 3, tension: 0.3, stack: 'avg', order: 1, isLine: true,
    data: dates.map((d) => { if (d > through) return null; let s = 0; for (let k = 0; k < 7; k++) s += totalOn(ymd(addDays(new Date(d + 'T00:00:00'), -k))); return Math.round(s / 7); }) });
  if (chart) chart.destroy();
  if (!window.Chart) { $('.chart-box').innerHTML = '<p class="muted">차트 라이브러리를 불러오지 못했습니다 (인터넷 연결 확인).</p>'; return; }
  // 일 수익 목표 가로선 (날짜마다 그 달 기준 목표 → 월이 바뀌면 높이가 살짝 달라짐)
  const goals = dates.map((d) => dailyGoal(d));
  const goalLine = {
    id: 'goalLine',
    afterDatasetsDraw(c) {
      const { ctx, chartArea: a, scales: { x, y } } = c;
      const half = (x.getPixelForValue(1) - x.getPixelForValue(0)) / 2 || 0;
      ctx.save();
      if (showRange && dates.includes(through)) { // 여기부터 오른쪽은 예상
        const px = x.getPixelForValue(dates.indexOf(through)) + half;
        ctx.strokeStyle = th.tick; ctx.lineWidth = 1; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(px, a.top); ctx.lineTo(px, a.bottom); ctx.stroke();
        ctx.setLineDash([]); ctx.fillStyle = th.tick; ctx.font = '11px sans-serif'; ctx.textAlign = 'left'; ctx.fillText('예상 →', px + 4, a.top + 11);
      }
      if (state.goals.revenue && layerOn('daily', 'goal')) {
        ctx.strokeStyle = BAND_COLOR.max; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
        ctx.beginPath();
        goals.forEach((g, i) => {
          const px = x.getPixelForValue(i), py = y.getPixelForValue(g);
          if (i === 0) ctx.moveTo(Math.max(a.left, px - half), py); else ctx.lineTo(px - half, py);
          ctx.lineTo(Math.min(a.right, px + half), py);
        });
        ctx.stroke();
        ctx.setLineDash([]); ctx.fillStyle = BAND_COLOR.max; ctx.font = '600 11px sans-serif'; ctx.textAlign = 'left';
        ctx.fillText(`일 목표 ${won(goals[goals.length - 1])}`, a.left + 6, y.getPixelForValue(goals[0]) - 6);
      }
      ctx.restore();
    },
  };
  chart = new Chart($('#chart-daily'), {
    type: 'bar',
    data: { labels, datasets },
    plugins: [goalLine],
    options: {
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: { stacked: true, grid: { display: false }, ticks: { color: th.tick, maxRotation: 0, autoSkip: true, maxTicksLimit: 12 } },
        y: { stacked: true, grid: { color: th.grid }, suggestedMax: layerOn('daily', 'goal') ? Math.max(...goals) * 1.15 : undefined, ticks: { color: th.tick, callback: (v) => (v >= 10000 ? v / 10000 + '만' : v) } },
      },
      plugins: {
        legend: { position: 'bottom', labels: { color: th.tick, boxWidth: 10, boxHeight: 10, filter: (item, data) => { const d = data.datasets[item.datasetIndex]; return !d.isLine && !d.isRange; } } },
        tooltip: {
          filter: (item) => item.raw != null,
          callbacks: { label: (c) => ` ${c.dataset.label}: ${won(c.dataset.real ? c.dataset.real[c.dataIndex] : c.raw)}`, footer: (items) => { const bars = items.filter((i) => !i.dataset.isLine && !i.dataset.isRange); return bars.length ? '합계: ' + won(bars.reduce((s, i) => s + i.raw, 0)) : ''; } },
        },
      },
    },
  });
}

/* ----- 업로드 리듬: 얼마나 많이가 아니라 얼마나 꾸준히 올리는지 (월요일 시작 8주) -----
 * 지금 연결된 채널 목록(state.channels)으로만 계산하므로, 채널을 추가·해제하면 그대로 따라감
 */
function weeklyGoals() {
  const saved = state.goals.weekly || {}, out = {};
  const since = ymd(addDays(TODAY, -56)), today = ymd(TODAY);
  const recent = Object.fromEntries(state.channels.map((c) => [c.id, state.videos.filter((v) => v.channelId === c.id && v.date >= since && v.date <= today).length]));
  const total = Object.values(recent).reduce((s, n) => s + n, 0), perWeek = (state.goals.videos || 0) / (DAYS_IN_MONTH / 7);
  state.channels.forEach((c) => {
    if (saved[c.id] != null) out[c.id] = { n: saved[c.id], auto: false };
    else if (perWeek > 0) out[c.id] = { n: Math.max(1, Math.round(perWeek * (total ? recent[c.id] / total : 1 / state.channels.length))), auto: true };
    else out[c.id] = { n: null, auto: true };
  });
  return out;
}
// 주간 목표를 직접 정한 채널이 있으면, 월 영상 목표는 주간 목표의 합 × 이번 달 주 수로 자동 계산
const monthVideoGoalFromWeekly = (weekly) => Math.round(Object.values(weekly).reduce((s, n) => s + (Number(n) || 0), 0) * (DAYS_IN_MONTH / 7));

function computeRhythm() {
  const wg = weeklyGoals();
  const WEEKS = 8, today = ymd(TODAY);
  const monday = (d) => { const x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
  const thisMon = monday(TODAY), starts = Array.from({ length: WEEKS }, (_, i) => ymd(addDays(thisMon, -7 * (WEEKS - 1 - i))));
  const dayOfWeek = ((TODAY.getDay() + 6) % 7) + 1; // 이번 주가 며칠째인지 (월=1)
  return state.channels.map((c) => {
    const dates = state.videos.filter((v) => v.channelId === c.id && v.date && v.date <= today).map((v) => v.date).sort();
    const weeks = starts.map((s, i) => { const e = i + 1 < WEEKS ? starts[i + 1] : '9999'; return dates.filter((d) => d >= s && d < e).length; });
    const inWindow = dates.filter((d) => d >= starts[0]);
    // 가장 길게 쉰 기간: 8주 안의 업로드 사이 간격과 마지막 업로드 이후 지금까지 중 최대
    const pts = [...inWindow, today]; let gap = inWindow.length ? 0 : null;
    for (let i = 1; i < pts.length; i++) gap = Math.max(gap, Math.round((new Date(pts[i]) - new Date(pts[i - 1])) / 864e5));
    const last = dates[dates.length - 1] || null, goal = wg[c.id]?.n ?? null, done = weeks.slice(0, WEEKS - 1);
    let streak = 0; if (goal) for (let i = done.length - 1; i >= 0 && done[i] >= goal; i--) streak++; // 목표를 연속으로 채운 주 수 (이번 주 제외)
    return { id: c.id, name: c.name, color: c.color, weeks, starts, thisWeek: weeks[WEEKS - 1], goal, goalAuto: !!wg[c.id]?.auto, streak, missedLastWeek: goal ? done[done.length - 1] < goal : null, dayOfWeek,
      activeWeeks: done.filter((n) => n > 0).length, doneWeeks: done.length, avgPerWeek: done.reduce((s, n) => s + n, 0) / done.length,
      goalMetWeeks: goal ? done.filter((n) => n >= goal).length : null, longestGapDays: gap, daysSinceLast: last ? Math.round((new Date(today) - new Date(last)) / 864e5) : null };
  });
}
function renderRhythm() {
  const el = $('#rhythm'); if (!el) return;
  const rows = computeRhythm();
  if (!rows.length) { el.innerHTML = '<p class="muted" style="margin:0">연결된 채널이 없어요.</p>'; return; }
  const max = Math.max(1, ...rows.flatMap((r) => [...r.weeks, r.goal || 0]));
  const wk = (s) => `${Number(s.slice(5, 7))}/${Number(s.slice(8))}`;
  el.innerHTML = rows.map((r) => {
    const left = r.goal != null ? Math.max(0, r.goal - r.thisWeek) : null;
    const verdict = r.goal == null ? '<button class="link" onclick="goalsModal()">주간 목표 정하기</button>'
      : left === 0 ? `<span class="up">이번 주 목표 달성</span>` : `이번 주 <b>${left}개</b> 더 · 남은 ${7 - r.dayOfWeek + 1}일`;
    return `<div class="rh-row">
      <div class="rh-name"><span class="dot" style="background:${r.color}"></span><b>${esc(r.name)}</b><small>${r.goal != null ? `주 ${r.goal}개 목표${r.goalAuto ? ' (자동)' : ''}` : '목표 미설정'}</small></div>
      <div class="rh-bars">${r.weeks.map((n, i) => `<div class="rh-col ${i === r.weeks.length - 1 ? 'now' : ''}" title="${wk(r.starts[i])} 주: ${n}개"><span>${n || ''}</span><i style="height:${Math.max(n ? 8 : 2, (n / max) * 100)}%;background:${n ? r.color : 'var(--track)'};opacity:${r.goal && n >= r.goal ? 1 : n ? 0.55 : 1}"></i><small>${i === r.weeks.length - 1 ? '이번 주' : wk(r.starts[i])}</small></div>`).join('')}
        ${r.goal ? `<div class="rh-goal" style="bottom:calc(16px + (100% - 34px) * ${r.goal / max})"></div>` : ''}</div>
      <div class="rh-stats">
        <div><b>${r.thisWeek}${r.goal != null ? ` / ${r.goal}` : ''}개</b><small>${verdict}</small></div>
        <div><b>${r.activeWeeks} / ${r.doneWeeks}주</b><small>올린 주${r.goalMetWeeks != null ? ` · 목표 채운 주 ${r.goalMetWeeks}주` : ''}</small></div>
        <div><b>${r.longestGapDays == null ? '-' : r.longestGapDays + '일'}</b><small>가장 길게 쉰 기간</small></div>
        <div><b class="${r.daysSinceLast > 7 ? 'down' : ''}">${r.daysSinceLast == null ? '-' : r.daysSinceLast === 0 ? '오늘' : r.daysSinceLast + '일 전'}</b><small>마지막 업로드</small></div>
      </div></div>`;
  }).join('');
}

function renderPerf() {
  const fc = $('#f-channel');
  const cur = fc.value || 'all';
  fc.innerHTML = `<option value="all">전체 채널</option>` + state.channels.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  fc.value = state.channels.some((c) => c.id === cur) ? cur : 'all';

  const period = $('#f-period').value, sort = $('#f-sort').value, q = $('#f-search').value.trim().toLowerCase();
  const type = $('#f-type').value;
  const since = period === 'all' ? '' : ymd(addDays(TODAY, -Number(period)));
  let list = state.videos
    .filter((v) => fc.value === 'all' || v.channelId === fc.value)
    .filter((v) => type === 'all' || v.type === type)
    // 클릭률순일 때는 노출 1,000회 미만 영상 제외 (표본이 작아 클릭률이 튐)
    .filter((v) => sort !== 'ctr' || (v.impressions || 0) >= 1000)
    .filter((v) => !since || v.date >= since)
    .filter((v) => !q || v.title.toLowerCase().includes(q))
    .map((v) => ({ ...v, rpm: v.views ? (v.revenue / v.views) * 1000 : 0 }));
  const key = { revenue: (v) => v.revenue, views: (v) => v.views, rpm: (v) => v.rpm, date: (v) => v.date, ctr: (v) => v.ctr ?? -1 };
  list.sort((a, b) => (key[sort](b) > key[sort](a) ? 1 : -1));

  const tv = list.reduce((s, v) => s + v.views, 0), tr = list.reduce((s, v) => s + v.revenue, 0);
  $('#perf-summary').innerHTML = `
    <span>영상 <b>${list.length}개</b></span>
    <span>총 조회수 <b>${num(tv)}</b></span>
    <span>총 수익 <b>${won(tr)}</b></span>
    <span>평균 RPM <b>${won(tv ? (tr / tv) * 1000 : 0)}</b></span>
    <span>영상당 평균 수익 <b>${won(list.length ? tr / list.length : 0)}</b></span>`;

  $('#perf-body').innerHTML = list.length ? list.map((v) => {
    const c = chById(v.channelId);
    return `<tr>
      <td class="title">${esc(v.title)}</td>
      <td><span class="dot" style="background:${c.color}"></span> ${esc(c.name)}</td>
      <td>${v.date}</td>
      <td class="r">${num(v.views)}</td>
      <td class="r"><b>${won(v.revenue)}</b></td>
      <td class="r">${won(v.rpm)}</td>
      <td class="r">${v.impressions != null ? num(v.impressions) : '<span class="muted">-</span>'}</td>
      <td class="r">${v.ctr != null ? `<b>${v.ctr.toFixed(1)}%</b>` : '<span class="muted">-</span>'}</td>
      <td class="row-actions"><button class="link" data-edit="${v.id}">수정</button><button class="link" data-del="${v.id}">삭제</button></td>
    </tr>`;
  }).join('') : `<tr><td colspan="9" class="muted" style="text-align:center;padding:30px">조건에 맞는 영상이 없습니다</td></tr>`;

  // 클릭률 데이터 상태 안내
  const reach = state.reach || [];
  $('#reach-note').innerHTML = reach.map((r) => r.error
    ? `<span class="warn">${esc(r.name)} 클릭률: ${esc(r.error)}</span>`
    : r.days
      ? `${esc(r.name)} 클릭률: ${r.from} ~ ${r.to} (${r.days}일치) 기준`
      : `${esc(r.name)} 클릭률: 유튜브가 보고서 준비 중 (첫 데이터까지 1~2일)`).join(' · ')
    + (sort === 'ctr' ? ' · 클릭률순은 노출 1,000회 이상 영상만 표시' : '');
}

function renderAll() {
  const k = renderKPIs();
  renderGoals(k);
  renderChannels();
  renderRhythm();
  if (typeof bandCache === 'undefined') renderCharts(); // 밴드 계산(band.js)이 붙어 있으면 그쪽에서 계산 뒤에 그림
  renderPerf();
}

/* ---------- 모달 ---------- */
function openModal(title, html, onSubmit) {
  $('#modal-title').textContent = title;
  const form = $('#modal-form');
  form.innerHTML = html + `<div class="modal-actions"><button type="button" class="btn ghost" id="m-cancel">취소</button><button class="btn">저장</button></div>`;
  form.onsubmit = (e) => { e.preventDefault(); if (onSubmit(new FormData(form), form) !== false) { closeModal(); save(); renderAll(); } };
  $('#m-cancel').onclick = closeModal;
  $('#modal-bg').classList.remove('hidden');
  form.querySelector('input, select')?.focus();
}
function closeModal() { $('#modal-bg').classList.add('hidden'); }
$('#modal-bg').addEventListener('click', (e) => { if (e.target.id === 'modal-bg') closeModal(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

function revenueModal() {
  const date = ymd(addDays(TODAY, -1));
  const html = `<div class="field"><label>날짜</label><input type="date" name="date" value="${date}" required></div>` +
    state.channels.map((c) => `<div class="field"><label><span class="dot" style="background:${c.color}"></span> ${esc(c.name)} 수익 (원)</label>
      <input type="number" min="0" name="ch_${c.id}" value="${revenueOn(date, c.id) || ''}" placeholder="0"></div>`).join('');
  openModal('일 수익 입력', html, (fd) => {
    const d = fd.get('date');
    state.channels.forEach((c) => {
      const raw = fd.get('ch_' + c.id);
      if (raw === '' || raw == null) return;
      state.daily = state.daily.filter((r) => !(r.date === d && r.channelId === c.id));
      state.daily.push({ date: d, channelId: c.id, revenue: Number(raw) });
    });
  });
  // 날짜 바꾸면 기존 값 불러오기
  $('#modal-form [name=date]').addEventListener('change', (e) => {
    state.channels.forEach((c) => { $(`#modal-form [name=ch_${c.id}]`).value = revenueOn(e.target.value, c.id) || ''; });
  });
}

function videoModal(id) {
  const v = state.videos.find((x) => x.id === id) || { title: '', channelId: state.channels[0]?.id, date: ymd(TODAY), views: '', revenue: '' };
  const html = `
    <div class="field"><label>제목</label><input name="title" value="${esc(v.title)}" required></div>
    <div class="field-grid">
      <div class="field"><label>채널</label><select name="channelId">${state.channels.map((c) => `<option value="${c.id}" ${c.id === v.channelId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
      <div class="field"><label>업로드일</label><input type="date" name="date" value="${v.date}" required></div>
      <div class="field"><label>조회수</label><input type="number" min="0" name="views" value="${v.views}"></div>
      <div class="field"><label>수익 (원)</label><input type="number" min="0" name="revenue" value="${v.revenue}"></div>
    </div>`;
  openModal(id ? '영상 수정' : '영상 추가', html, (fd) => {
    const data = { title: fd.get('title'), channelId: fd.get('channelId'), date: fd.get('date'), views: Number(fd.get('views') || 0), revenue: Number(fd.get('revenue') || 0) };
    if (id) Object.assign(v, data); else state.videos.push({ id: uid(), ...data });
  });
}

function channelsModal() {
  const row = (c) => `<div class="ch-edit" data-id="${c.id}"><input type="color" value="${c.color}"><input value="${esc(c.name)}" placeholder="채널 이름" required><button type="button" class="link" data-rm>삭제</button></div>`;
  openModal('채널 관리', `<div id="ch-rows">${state.channels.map(row).join('')}</div><button type="button" class="btn ghost sm" id="ch-add">+ 채널 추가</button>
    <p class="muted" style="font-size:12px">채널을 삭제해도 기존 수익 기록은 남아있습니다.</p>`, () => {
    state.channels = [...document.querySelectorAll('#ch-rows .ch-edit')].map((el) => ({
      id: el.dataset.id, color: el.querySelector('[type=color]').value, name: el.querySelector('input:not([type])').value.trim() || '이름 없음',
    }));
    const ids = new Set(state.channels.map((c) => c.id));
    state.daily = state.daily.filter((r) => ids.has(r.channelId));
  });
  const palette = ['#10b981', '#8b5cf6', '#ec4899', '#14b8a6', '#6366f1'];
  $('#ch-add').onclick = () => $('#ch-rows').insertAdjacentHTML('beforeend', row({ id: uid(), name: '', color: palette[$('#ch-rows').children.length % palette.length] }));
  $('#ch-rows').addEventListener('click', (e) => { if (e.target.dataset.rm !== undefined) e.target.closest('.ch-edit').remove(); });
}

function goalsModal() {
  openModal(`${TODAY.getMonth() + 1}월 목표 설정`, `
    <div class="field"><label>월 수익 목표 (원)</label><input type="number" min="0" name="revenue" value="${state.goals.revenue}" required></div>
    <div class="field"><label>월 영상 개수 목표 <span class="muted" style="font-weight:400">· 아래 주간 목표를 넣으면 그 합으로 자동 계산돼요</span></label><input type="number" min="0" name="videos" value="${state.goals.videos}" required></div>
    <p class="muted" id="daily-hint" style="font-size:12px"></p>
    <div class="field"><label>채널별 주간 업로드 목표 <span class="muted" style="font-weight:400">· 비워 두면 월 목표를 최근 업로드 비중대로 나눈 값을 써요</span></label>
      ${state.channels.map((c) => `<div class="row-in"><span><span class="dot" style="background:${c.color}"></span>${esc(c.name)}</span><input type="number" min="0" max="70" step="1" name="weekly:${c.id}" value="${state.goals.weekly?.[c.id] ?? ''}" placeholder="자동 ${weeklyGoals()[c.id]?.n ?? '-'}"> <span class="muted">개 / 주</span></div>`).join('') || '<p class="muted" style="font-size:12px">연결된 채널이 없어요.</p>'}
    </div>`, (fd) => {
    const weekly = { ...(state.goals.weekly || {}) }; // 지금 없는 채널의 값은 그대로 보관 (다시 연결하면 되살아남)
    state.channels.forEach((c) => { const v = fd.get('weekly:' + c.id); if (v === '' || v == null) delete weekly[c.id]; else weekly[c.id] = Number(v); });
    const mine = state.channels.filter((c) => weekly[c.id] != null);
    // 모든 채널의 주간 목표를 직접 정했으면 월 목표는 그 합에서 계산. 일부만 정했으면 입력한 월 목표를 그대로 둠
    const videos = mine.length && mine.length === state.channels.length ? monthVideoGoalFromWeekly(Object.fromEntries(mine.map((c) => [c.id, weekly[c.id]]))) : Number(fd.get('videos'));
    state.goals = { revenue: Number(fd.get('revenue')), videos, weekly };
    if (serverStatus) api('/api/goals', { method: 'POST', body: JSON.stringify(state.goals) }).catch((e) => console.warn(e));
  });
}

// 목표 설정 창: 월 수익 목표를 입력하면 일 목표를 바로 보여줌
const _goalsModal = goalsModal;
goalsModal = function () {
  _goalsModal();
  const inp = $('#modal-form [name=revenue]');
  const hint = () => ($('#daily-hint').textContent = `→ 일 수익 목표: ${won(Number(inp.value || 0) / DAYS_IN_MONTH)} (월 목표 ÷ ${DAYS_IN_MONTH}일, 자동 계산)`);
  inp.addEventListener('input', hint); hint();
};

/* ---------- 이벤트 ---------- */
$('#btn-add-revenue').onclick = revenueModal;
$('#btn-add-video').onclick = () => videoModal();
$('#btn-channels').onclick = channelsModal;
$('#btn-goals').onclick = goalsModal;
$('#btn-goals-3').onclick = () => goalsModal();

$('#perf-body').addEventListener('click', (e) => {
  if (e.target.dataset.edit) videoModal(e.target.dataset.edit);
  if (e.target.dataset.del && confirm('이 영상을 삭제할까요?')) {
    state.videos = state.videos.filter((v) => v.id !== e.target.dataset.del);
    save(); renderAll();
  }
});
['#f-channel', '#f-type', '#f-period', '#f-sort'].forEach((s) => $(s).addEventListener('change', renderPerf));
$('#f-search').addEventListener('input', renderPerf);

$('#range-seg').addEventListener('click', (e) => {
  if (!e.target.dataset.range) return;
  chartRange = Number(e.target.dataset.range);
  document.querySelectorAll('#range-seg button').forEach((b) => b.classList.toggle('on', b === e.target));
  renderChart();
});

$('#btn-export').onclick = () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `yt-dashboard-${ymd(TODAY)}.json` });
  a.click(); URL.revokeObjectURL(a.href);
};
$('#file-import').onchange = async (e) => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (!data.channels || !data.daily || !data.videos) throw new Error('형식이 맞지 않습니다');
    state = data; save(); renderAll();
  } catch (err) { alert('가져오기 실패: ' + err.message); }
  e.target.value = '';
};
$('#btn-logout').onclick = async () => { await fetch('/api/logout', { method: 'POST' }); location.href = '/login'; };
$('#btn-reset').onclick = () => { if (confirm('모든 데이터를 지우고 샘플 데이터로 되돌릴까요?')) { state = sampleData(); save(); renderAll(); } };

// 사이드바 페이지 전환
function route() {
  const page = (location.hash || '#revenue').slice(1);
  document.querySelectorAll('.page').forEach((p) => p.classList.toggle('hidden', p.id !== 'page-' + page));
  document.querySelectorAll('.nav-item').forEach((a) => a.classList.toggle('active', a.dataset.page === page));
}
window.addEventListener('hashchange', route);

/* ---------- YouTube 연동 (server.js 필요) ---------- */
const SAMPLE_IDS = ['c1', 'c2', 'c3'];
const PALETTE = ['#ff3b3b', '#3b82f6', '#f59e0b', '#10b981', '#8b5cf6', '#ec4899'];
let serverStatus = null, syncing = false;

async function api(path, opts) {
  const r = await fetch(path, opts);
  if (r.status === 401) { location.href = '/login'; throw new Error('로그인이 필요합니다'); }
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}

function applySync(data) {
  const ytIds = new Set(data.channels.map((c) => c.id));
  if (ytIds.size) {
    // 실제 채널이 연결되면 샘플 데이터 제거
    state.channels = state.channels.filter((c) => !SAMPLE_IDS.includes(c.id));
    state.daily = state.daily.filter((r) => !SAMPLE_IDS.includes(r.channelId));
    state.videos = state.videos.filter((v) => !SAMPLE_IDS.includes(v.channelId));
  }
  data.channels.forEach((c) => {
    const ex = state.channels.find((x) => x.id === c.id);
    if (ex) ex.name = c.name;
    else state.channels.push({ id: c.id, name: c.name, color: PALETTE[state.channels.length % PALETTE.length], youtube: true });
  });
  state.daily = state.daily.filter((r) => !ytIds.has(r.channelId)).concat(data.daily);
  state.videos = state.videos.filter((v) => !(v.youtubeId && ytIds.has(v.channelId))).concat(data.videos);
  state.reach = data.reach || [];
  state.lastSync = data.lastSync || new Date().toISOString();
  save();
  renderAll();
}

// 연결을 해제한 유튜브 채널을 화면에서 뺌 (이 브라우저에 남아 있던 수익·영상 기록 포함). 유튜브 채널 ID는 UC로 시작함
function pruneDisconnected() {
  if (!serverStatus?.google) return;
  const on = new Set(serverStatus.google.channels.map((c) => c.channelId));
  const gone = new Set(state.channels.filter((c) => /^UC[\w-]{22}$/.test(c.id) && !on.has(c.id)).map((c) => c.id));
  if (!gone.size) return;
  state.channels = state.channels.filter((c) => !gone.has(c.id));
  state.daily = state.daily.filter((r) => !gone.has(r.channelId));
  state.videos = state.videos.filter((v) => !gone.has(v.channelId));
  save(); renderAll();
}

async function syncYouTube() {
  if (syncing) return;
  syncing = true; renderYtBar();
  try {
    const data = await api('/api/youtube/sync?days=120');
    applySync(data);
    if (data.errors.length) alert('일부 채널 동기화 실패:\n' + data.errors.join('\n'));
  } catch (e) { alert('동기화 실패: ' + e.message); }
  syncing = false; renderYtBar();
}

// 아침 자동 최신화 결과 한 줄 (자세한 내용은 마우스를 올리면 보임)
function autoSummary(full) {
  const a = serverStatus?.auto || {}, names = { sync: '수익·영상', notion: '노션 대본', comments: '댓글', finder: '채널 파인더' };
  const rows = Object.keys(names).filter((k) => a[k]).map((k) => ({ k, name: names[k], ...a[k], fresh: Date.now() - new Date(a[k].at) < 26 * 3600e3 }));
  if (!rows.length) return '';
  if (full) return rows.map((r) => `${r.name}: ${new Date(r.at).toLocaleString('ko-KR')} ${r.ok ? '완료' : '실패 ' + (r.error || (r.detail?.errors || []).join(', '))}`).join('\n');
  const bad = rows.filter((r) => !r.ok || !r.fresh);
  return bad.length ? `<span class="warn" style="font-size:12px">자동 최신화 확인 필요: ${bad.map((r) => r.name).join(', ')}</span>` : '매일 아침 6시 자동 최신화 정상';
}
function renderYtBar() {
  const bar = $('#yt-bar');
  if (!serverStatus) {
    bar.innerHTML = `<span class="warn">⚠ 지금은 파일로 열려 있어서 YouTube 연결이 안 됩니다. 터미널에서 <code>node server.js</code> 실행 후 <b>http://localhost:3000</b> 으로 접속하세요.</span>`;
    return;
  }
  const g = serverStatus.google;
  if (!g.configured) {
    bar.innerHTML = `<span class="warn">⚠ YouTube API 키가 없습니다. README의 "1. YouTube 연결" 순서대로 .env 를 채우고 서버를 재시작하세요.</span>`;
    return;
  }
  const last = state.lastSync ? new Date(state.lastSync).toLocaleString('ko-KR') : '없음';
  bar.innerHTML = `
    <div class="chips"><b style="font-size:13px">YouTube</b>
      ${g.channels.map((c) => `<span class="chip">${esc(c.title)} <button title="연결 해제" data-disc="${c.channelId}">✕</button></span>`).join('') || '<span class="muted" style="margin:0">연결된 채널 없음</span>'}
      <a class="btn ghost sm" href="/auth/google">+ 채널 연결</a>
    </div>
    <div class="chips">
      <span class="muted" style="margin:0;font-size:12px" title="${esc(autoSummary(true))}">마지막 동기화: ${last}${autoSummary() ? ' · ' + autoSummary() : ''}</span>
      ${g.channels.length ? `<button class="btn sm" id="btn-sync" ${syncing ? 'disabled' : ''}>${syncing ? '동기화 중…' : '지금 동기화'}</button>` : ''}
    </div>`;
  $('#btn-sync') && ($('#btn-sync').onclick = syncYouTube);
  bar.querySelectorAll('[data-disc]').forEach((b) => (b.onclick = async () => {
    if (!confirm('이 채널 연결을 해제할까요?\n수익·영상이 대시보드와 합계에서 빠집니다. 저장된 기록은 지우지 않아서, 다시 연결하면 그대로 돌아옵니다.')) return;
    await api('/api/youtube/disconnect', { method: 'POST', body: JSON.stringify({ channelId: b.dataset.disc }) });
    await initServer();
  }));
}

/* ---------- 오늘 브리핑: 화면을 열 때마다 코드로 계산 (AI 비용 없음) ----------
 * 주간 코칭이 정한 방향을 매일 추적하는 층. 주간 목표 대비 진행, 오늘 할 일, 걸려 있는 돈, 연속 기록, 지난 코칭의 고칠 것
 */
function computeBriefing() {
  const rows = computeRhythm().filter((r) => r.goal);
  if (!rows.length) return null;
  const band = typeof bandCache !== 'undefined' ? bandCache : null;
  const daysLeft = 7 - rows[0].dayOfWeek + 1; // 오늘 포함 이번 주 남은 날
  const per = (name) => band?.perVideo?.find((p) => p.name === name) || null;
  const items = rows.map((r) => {
    const left = Math.max(0, r.goal - r.thisWeek);
    return { ...r, left, mustToday: left > 0 && left >= daysLeft, earn: per(r.name) };
  });
  const behind = items.filter((x) => x.left > 0), must = behind.filter((x) => x.mustToday);
  const allDone = !behind.length, lastMissed = items.filter((x) => x.missedLastWeek).length, bestStreak = Math.max(...items.map((x) => x.streak));
  // 말투: 다 채웠거나 연속 기록 중이면 당근, 오늘 안 하면 목표가 깨지거나 지난주도 놓쳤으면 채찍
  const tone = allDone ? 'carrot' : must.length || (lastMissed && daysLeft <= 3) ? 'stick' : bestStreak >= 2 ? 'carrot' : 'plain';
  let line;
  if (allDone) line = `이번 주 목표를 다 채웠어요.${bestStreak ? ` ${bestStreak + 1}주 연속이에요.` : ''} 남은 ${daysLeft}일에 하나 더 올리면 전부 덤이에요.`;
  else if (must.length) line = `오늘 ${must.map((x) => `${x.name} ${Math.ceil(x.left / daysLeft)}개`).join(', ')}를 올려야 이번 주 목표를 지켜요.${must.some((x) => x.streak) ? ` 놓치면 ${Math.max(...must.map((x) => x.streak))}주 연속 기록이 끊겨요.` : lastMissed ? ' 지난주에 이어 두 주 연속으로 놓치게 돼요.' : ''}`;
  else line = `이번 주에 ${behind.map((x) => `${x.name} ${x.left}개`).join(', ')} 남았어요. 남은 날은 오늘 포함 ${daysLeft}일이에요.`;
  const r = band ? Object.fromEntries(band.results.map((x) => [x.key, x])) : null;
  const stake = r && r.pace.mid - r.slow.mid > 1000 ? { gap: Math.round(r.pace.mid - r.slow.mid), up: Math.round(r.max.mid - r.pace.mid) } : null;
  return { items, tone, line, daysLeft, stake };
}
function briefingHTML() {
  const b = computeBriefing();
  if (!b && !goalDonuts.length) return '';
  const a = coach?.advice, since = coach?.at ? coach.at.slice(0, 10) : null;
  const done = since ? state.videos.filter((v) => v.date >= since && v.date <= ymd(TODAY)).length : 0;
  const weekly = (b?.items || []).map((x) => ({ pct: x.thisWeek / x.goal, color: x.color, center: `${x.thisWeek}/${x.goal}`, sub: `${x.name} 이번 주`,
    cap: `<b>${x.left ? (x.mustToday ? '오늘 올려야 해요' : `${x.left}개 남음`) : '달성 🎉'}</b>${x.streak ? ` · ${x.streak}주 연속` : ''}${x.earn ? `<br>오늘 1개 = 월말까지 보통 ${won(x.earn.mid)}` : ''}` }));
  const all = [...weekly, ...goalDonuts], size = all.length <= 3 ? 150 : all.length <= 5 ? 124 : 104;
  return `<div class="brief ${b?.tone || 'plain'}">
    <div class="brief-top"><span class="coach-tag">오늘 브리핑</span>${b ? `<b>${esc(b.line)}</b>` : ''}<button class="link" style="margin-left:auto" onclick="goalsModal()">목표 수정</button></div>
    <div class="donuts brief-donuts">${all.map((x) => `<div class="donut-wrap">${donutSVG(x.pct, x.color, x.center, x.sub, size)}<div class="donut-cap">${x.cap}</div></div>`).join('')}</div>
    ${b?.stake ? `<div class="brief-foot">지금 속도를 유지하면 느슨할 때보다 이번 달 <b>${won(b.stake.gap)}</b> 더 벌고, 하루 4개까지 올리면 <b>${won(b.stake.up)}</b> 더 벌어요.</div>` : ''}
    ${a?.one_fix ? `<div class="brief-foot">이번 주 고칠 것: <b>${esc(a.one_fix)}</b> · 코칭 이후 올린 영상 ${done}개</div>` : ''}
  </div>`;
}

/* ---------- AI 코치: 데이터를 Claude가 검토하고 뭘 만들지 추천 ---------- */
let coach = null, coachBusy = false;

// Claude에게 보낼 데이터 요약. 영상은 최근 90일 업로드 전부 + 채널별 누적 수익 상위 15개만 보냄
function buildSnapshot() {
  const today = ymd(TODAY);
  const mtd = state.daily.filter((r) => r.date.startsWith(MONTH_PREFIX)).reduce((s, r) => s + r.revenue, 0);
  const est = state.channels.reduce((s, c) => s + estDaily(c.id), 0);
  const lastDate = latestFullDay();
  const daysLeft = DAYS_IN_MONTH - TODAY.getDate() + 1;
  const stat = (arr) => {
    if (!arr.length) return null;
    const s = [...arr].sort((a, b) => a - b);
    return { median: s[Math.floor(s.length / 2)], mean: Math.round(s.reduce((a, b) => a + b, 0) / s.length), top10pct: s[Math.floor(s.length * 0.9)] };
  };
  const ago = (n) => ymd(addDays(TODAY, -n));
  const slim = (v) => ({ title: v.title, channel: chById(v.channelId).name, format: v.type || null, uploaded: v.date, views: v.views, revenue_krw: v.revenue, impressions: v.impressions ?? null, ctr_pct: v.ctr != null ? Math.round(v.ctr * 10) / 10 : null });
  const picked = new Map();
  state.videos.filter((v) => v.date >= ago(90)).forEach((v) => picked.set(v.id, v));
  state.channels.forEach((c) => state.videos.filter((v) => v.channelId === c.id && v.revenue > 0).sort((a, b) => b.revenue - a.revenue).slice(0, 15).forEach((v) => picked.set(v.id, v)));

  return {
    today, days_in_month: DAYS_IN_MONTH, days_left_including_today: daysLeft,
    goal: { month_revenue_krw: state.goals.revenue, month_videos: state.goals.videos, daily_revenue_krw: Math.round(dailyGoal()) },
    this_month: {
      revenue_so_far_krw: mtd, revenue_data_through: lastDate,
      forecast_if_nothing_changes_krw: Math.round(mtd + est * Math.max(0, DAYS_IN_MONTH - Number((lastDate || today).slice(8)))),
      uploads_so_far: state.videos.filter((v) => v.date.startsWith(MONTH_PREFIX)).length,
    },
    channels: state.channels.map((c) => ({
      name: c.name,
      recent_7day_avg_daily_krw: Math.round(estDaily(c.id)),
      this_month_revenue_krw: state.daily.filter((r) => r.channelId === c.id && r.date.startsWith(MONTH_PREFIX)).reduce((s, r) => s + r.revenue, 0),
      daily_revenue_last_30_days: state.daily.filter((r) => r.channelId === c.id && r.date >= ago(30)).sort((a, b) => a.date.localeCompare(b.date)).map((r) => [r.date.slice(5), r.revenue]),
      by_format: ['short', 'long'].map((t) => {
        const vs = state.videos.filter((v) => v.channelId === c.id && (v.type || 'short') === t && v.date);
        return {
          format: t, total_videos: vs.length,
          uploads_this_month: vs.filter((v) => v.date.startsWith(MONTH_PREFIX)).length,
          uploads_last_30_days: vs.filter((v) => v.date >= ago(30)).length,
          lifetime_revenue_per_video_krw_for_videos_older_than_30_days: stat(vs.filter((v) => v.date < ago(30)).map((v) => v.revenue)),
        };
      }).filter((f) => f.total_videos),
    })),
    month_end_revenue_bands_krw: (typeof bandCache !== 'undefined' && bandCache) ? {
      note: '코드로 계산한 월말 수익 범위(하위10%/가운데/상위10%). 목표 점검과 금액은 이 숫자와 어긋나지 않게 쓸 것',
      scenarios: bandCache.results.map((r) => ({ scenario: r.label, extra_uploads: r.uploads, low: Math.round(r.low), mid: Math.round(r.mid), high: Math.round(r.high) })),
      one_short_uploaded_today_earns_by_month_end: bandCache.perVideo.map((p) => ({ channel: p.name, typical: Math.round(p.mid), top10pct: Math.round(p.high) })),
    } : null,
    next_month_bands_krw: (typeof bandCache !== 'undefined' && bandCache?.next) ? {
      note: '다음 달 한 달 수익 범위. pace = 하루 쇼츠 업로드 개수(전 채널 합). 채널 비중은 지금 그대로라고 가정',
      scenarios: bandCache.next.results.map((r) => ({ shorts_per_day: r.pace, is_current_pace: r.isCurrent, low: Math.round(r.low), mid: Math.round(r.mid), high: Math.round(r.high) })),
      shorts_per_day_needed_for_goal: bandCache.next.need,
      one_short_30day_revenue_by_channel: bandCache.next.perShort.map((p) => ({ channel: p.name, current_share: Math.round(p.share * 100) / 100, typical: Math.round(p.mid), mean: Math.round(p.mean), sample: p.n })),
    } : null,
    levers: (typeof bandCache !== 'undefined' && bandCache?.next) ? {
      note: '양과 질을 비교하기 위해 코드로 계산한 값. 쇼츠 기준, 한 달(30일) 수익. plus_one_per_week = 지금보다 주 1개 더 올릴 때 늘어나는 월 수익(보통의 경우 / 평균의 경우). per_video_up_20pct = 올리는 개수는 그대로 두고 편당 수익만 20% 오를 때 늘어나는 월 수익. same_gain_needs_per_video_up_pct = 주 1개 추가(평균의 경우)와 같은 금액을 벌려면 편당 수익이 몇 % 올라야 하는지',
      by_channel: bandCache.next.perShort.map((p) => {
        const c = state.channels.find((x) => x.name === p.name), n = c ? state.videos.filter((v) => v.channelId === c.id && (v.type || 'short') === 'short' && v.date >= ago(30) && v.date <= today).length : 0;
        return { channel: p.name, shorts_uploaded_last_30_days: n, one_short_30day_revenue_typical: Math.round(p.mid), one_short_30day_revenue_mean: Math.round(p.mean),
          plus_one_per_week_monthly_gain_typical: Math.round(p.mid * 4.3), plus_one_per_week_monthly_gain_mean: Math.round(p.mean * 4.3),
          per_video_up_20pct_monthly_gain: Math.round(n * p.mean * 0.2), same_gain_needs_per_video_up_pct: n ? Math.round((4.3 / n) * 100) : null };
      }),
      upload_pace_per_week: Object.fromEntries(bandCache.results.map((r) => [r.label, Math.round(r.perWeek * 10) / 10])),
    } : null,
    previous_coaching: coach?.advice?.one_fix ? { date: coach.at.slice(0, 10), days_ago: Math.floor((Date.now() - new Date(coach.at)) / 864e5), headline: coach.advice.headline, one_fix: coach.advice.one_fix, plan: (coach.advice.volume?.actions || []).map((x) => ({ channel: x.channel, format: x.format, count: x.count, topic: x.topic })), experiment: coach.advice.experiment || null, not_yet: coach.advice.not_yet || null } : null,
    since_previous_coaching: coach?.advice?.one_fix ? { note: '지난 코칭 날짜 이후 실제로 올린 영상. 조회수·수익은 지금까지 누적', uploads: state.videos.filter((v) => v.date >= coach.at.slice(0, 10) && v.date <= today).sort((a, b) => a.date.localeCompare(b.date)).map(slim) } : null,
    upload_rhythm: {
      note: '채널별 업로드 리듬(월요일 시작, 지난 7주 + 이번 주). weekly_goal은 사용자가 정한 주간 업로드 목표(없으면 null). 많이 올리는 것보다 꾸준히 올리는지를 본다',
      by_channel: computeRhythm().map((r) => ({ channel: r.name, weekly_goal: r.goal, weekly_goal_is_auto_from_monthly: r.goalAuto, consecutive_weeks_goal_met: r.streak, uploads_by_week_oldest_first: r.weeks, this_week_so_far: r.thisWeek, day_of_this_week: r.dayOfWeek, weeks_with_upload_of_last_7: r.activeWeeks, weeks_goal_met_of_last_7: r.goalMetWeeks, avg_per_week_last_7: Math.round(r.avgPerWeek * 10) / 10, longest_gap_days_in_8_weeks: r.longestGapDays, days_since_last_upload: r.daysSinceLast })),
    },
    videos_note: '최근 90일 업로드 전부 + 채널별 누적 수익 상위 15개. revenue_krw는 업로드 이후 누적',
    videos: [...picked.values()].sort((a, b) => b.date.localeCompare(a.date)).map(slim),
  };
}

function renderCoach() {
  const el = $('#coach');
  if (!serverStatus) { el.innerHTML = briefingHTML(); return; }
  const brief = briefingHTML();
  const btn = (label) => `<button class="btn ghost sm" id="btn-coach" ${coachBusy ? 'disabled' : ''}>${coachBusy ? '코칭 준비 중… (1분 안팎)' : label}</button>`;
  if (!serverStatus.ai?.configured) {
    el.innerHTML = brief + `<div class="coach-empty"><div><div class="coach-tag">AI 코치</div>
      <span class="warn">Claude API 키가 없습니다. README의 "3. AI 코치" 순서대로 .env 에 ANTHROPIC_API_KEY 를 넣고 서버를 재시작하세요.</span></div></div>`;
    return;
  }
  const a = coach?.advice;
  if (!a) {
    el.innerHTML = brief + `<div class="coach-empty"><div><div class="coach-tag">주간 코칭</div>
      <div style="margin-top:4px">수익·영상·대본 분석·시청 지속 데이터를 AI가 한꺼번에 보고, <b>더 올리는 것과 편당 성과를 올리는 것 중 무엇을 할지</b> 결론을 내려요.</div>
      <div class="coach-foot">누를 때만 실행 · 1회 약 ₩100~300 예상 (실제 비용은 실행 후 표시)</div></div>${btn('AI 분석 받기')}</div>`;
  } else {
    const fmt = { short: '쇼츠', long: '롱폼' };
    const old = coach.at.slice(0, 10) !== ymd(new Date());
    const goalChanged = coach.basis?.goal_krw != null && coach.basis.goal_krw !== state.goals.revenue;
    const legacy = !a.volume; // 예전 형식(개수 추천만 있던 때)의 분석
    const acts = legacy ? a.actions || [] : a.volume.actions, finds = a.quality?.findings || [];
    const ev = coach.basis?.evidence;
    const toneCls = { 당근: 'carrot', 채찍: 'stick', 담백: 'plain' }[a.message?.tone] || 'plain';
    el.innerHTML = brief + `
      <div class="coach-top"><div><div class="coach-tag">주간 코칭 · 매주 월요일 자동</div><div class="coach-head">${esc(a.headline)}</div></div>${btn('다시 분석')}</div>
      ${a.message ? `<div class="coach-msg ${toneCls}"><span>${esc(a.message.tone)}</span>${esc(a.message.text)}</div>` : ''}
      ${goalChanged ? `<div class="warn" style="margin-top:8px">⚠ 이 분석은 월 목표 ${won(coach.basis.goal_krw)} 기준이에요. 지금 목표는 ${won(state.goals.revenue)}이라 "다시 분석"을 눌러야 맞는 추천이 나와요.</div>` : ''}
      ${legacy ? '<div class="warn" style="margin-top:8px">이 분석은 예전 방식(개수 위주)이에요. "다시 분석"을 누르면 양과 질을 함께 비교한 결과로 바뀌어요.</div>' : ''}
      ${!legacy && !a.last_week ? '<div class="warn" style="margin-top:8px">이 분석은 주간 코칭으로 바뀌기 전 것이에요. 다음 실행부터 지난주 점검과 이번 주 계획이 함께 나와요.</div>' : ''}
      ${a.one_fix ? `<div class="coach-fix"><span>이번 주 고칠 것 하나</span>${esc(a.one_fix)}</div>` : ''}
      <div class="coach-levers">
        <div class="coach-lever">
          <div class="lever-head"><b>양 · 이번 주 계획</b>${a.volume?.summary ? `<span>${esc(a.volume.summary)}</span>` : ''}</div>
          ${acts.map((x) => `
            <div class="coach-act">
              <div class="what"><span>${esc(x.channel)} ${fmt[x.format] || ''} <span class="n">${x.count}개</span></span><span class="money" title="올린 뒤 30일 동안: 보통 ~ 평균">+${won(x.expected_krw)}${x.upside_krw > x.expected_krw ? ` <span class="up2">~ ${won(x.upside_krw)}</span>` : ''}</span></div>
              <div class="topic">💡 ${esc(x.topic)}</div>
              <div class="why">${esc(x.reason)}</div>
            </div>`).join('') || '<div class="coach-act muted">추천할 추가 업로드가 없어요.</div>'}
        </div>
        ${legacy ? '' : `<div class="coach-lever">
          <div class="lever-head"><b>질 · 편당 성과 올리기</b><span>${esc(a.quality.summary)}</span></div>
          ${finds.map((x) => `
            <div class="coach-act">
              <div class="what"><span>${esc(x.channel)}</span><span class="conf c-${x.confidence === '높음' ? 'hi' : x.confidence === '보통' ? 'mid' : 'lo'}">근거 ${esc(x.confidence)}</span></div>
              <div class="topic">🎯 ${esc(x.change)}</div>
              <div class="why">${esc(x.evidence)}</div>
            </div>`).join('') || '<div class="coach-act muted">아직 데이터가 가리키는 뚜렷한 방향이 없어요.</div>'}
        </div>`}
      </div>
      <div class="coach-notes">
        ${a.last_week ? `<div><span>지난주 점검</span><div><b class="fw ${a.last_week.followed === '지켰어요' ? 'up' : a.last_week.followed === '못 지켰어요' ? 'down' : ''}">${esc(a.last_week.followed)}</b> ${esc(a.last_week.review)}</div></div>` : ''}
        ${a.rhythm ? `<div><span>업로드 리듬</span>${esc(a.rhythm)}</div>` : ''}
        ${a.verdict ? `<div><span>양 vs 질</span>${esc(a.verdict)}</div>` : ''}
        <div><span>목표 점검</span>${esc(a.diagnosis || a.reality_check || '')}</div>
        ${a.keep?.length ? `<div><span>유지할 것</span>${a.keep.map(esc).join(' · ')}</div>` : ''}
        ${a.not_yet ? `<div><span>아직 하지 말 것</span>${esc(a.not_yet)}</div>` : ''}
        ${a.experiment ? `<div><span>다음 실험</span>${esc(a.experiment.hypothesis)} → ${esc(a.experiment.how)} (판정: ${esc(a.experiment.metric)})</div>` : ''}
        ${legacy && a.count_basis ? `<div><span>개수 기준</span>${esc(a.count_basis)}</div>` : ''}
        ${legacy && a.insight ? `<div><span>발견</span>${esc(a.insight)}</div>` : ''}
        ${a.next_month_plan ? `<div><span>다음 달</span>${esc(a.next_month_plan)}</div>` : ''}
      </div>
      <div class="coach-foot">${new Date(coach.at).toLocaleString('ko-KR')} 분석${old ? ' · <span class="warn" style="font-size:11px">오늘 데이터 기준이 아님</span>' : ''}
        ${ev ? ` · 근거: 수익·영상 데이터, 대본 분석 ${ev.quality_groups.length ? ev.quality_groups.map(esc).join('·') : '없음'}, 시청 지속 ${ev.retention_videos}개 영상${ev.outside_hits != null ? `, 분야 참고 영상 ${ev.outside_hits}개, 이전 코칭 ${ev.past_coachings}회` : ''}${ev.comment_channels ? `, 댓글 반응 ${ev.comment_channels}개 채널` : ''}${ev.notes?.length ? ` (${ev.notes.map(esc).join(' / ')})` : ''}` : ''}
        · 이번 분석 비용 ${coach.cost ? `약 ₩${num(coach.cost.krw)} ($${coach.cost.usd})` : '계산 불가'} · 토큰 입력 ${num(coach.usage.input)} / 출력 ${num(coach.usage.output)}
        · 금액은 그래프와 같은 계산값 기준${coach.month ? ` · <b>이번 달 AI 비용 ₩${num(coach.month.krw)} / 예산 ₩${num(coach.month.budget_krw)}</b> (${coach.month.runs}회)` : ''}</div>`;
  }
  $('#btn-coach').onclick = runCoach;
}

// "지금대로면 → 추천대로 하면 → 목표" 한 줄 요약 (분석 시점의 값으로 계산)
function coachSummary() {
  const b = coach.basis, acts = coach.advice.actions;
  if (!b || b.forecast_krw == null) return '';
  const add = acts.reduce((s, x) => s + x.expected_krw, 0);
  const up = acts.reduce((s, x) => s + Math.max(x.upside_krw || 0, x.expected_krw), 0);
  const plan = b.forecast_krw + add, best = b.forecast_krw + up;
  const pct = (v) => (b.goal_krw ? ` <small>목표의 ${Math.round((v / b.goal_krw) * 100)}%</small>` : '');
  return `<div class="coach-sum">
      <div><label>지금대로면 월말</label><b>${won(b.forecast_krw)}</b>${pct(b.forecast_krw)}</div>
      <div class="arrow">→</div>
      <div class="hl"><label>추천대로 하면</label><b>${won(plan)}</b> <small class="up">+${won(add)}</small>${pct(plan)}</div>
      ${best > plan ? `<div class="arrow">~</div><div><label>하나가 터지면 최대</label><b>${won(best)}</b>${pct(best)}</div>` : ''}
      <div class="goal"><label>월 목표</label><b>${won(b.goal_krw)}</b></div>
    </div>
    <div class="coach-foot" style="margin:6px 0 0">기준: 수익 ${b.data_through}까지 반영(누적 ${won(b.so_far_krw)}) · 남은 ${b.days_left}일 · "지금대로면"은 최근 7일 평균 일 수익이 월말까지 이어진다고 본 값 · 이번 달 업로드 ${b.uploads_so_far}개 · 영상 ${b.videos_reviewed}개 검토</div>`;
}

// 주간 코칭 자동 실행: 이번 주 월요일 이후의 코칭이 없으면, 대시보드를 처음 열 때 한 번 돌림 (서버도 같은 주에 두 번은 돌리지 않음)
function weekStart() { const d = new Date(TODAY); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; }
async function maybeAutoCoach() {
  if (!serverStatus?.ai?.configured || !serverStatus?.supabase?.configured || !state.channels.length) return;
  if (coach?.at && new Date(coach.at) >= weekStart() && coach.advice?.last_week) return;
  for (let i = 0; i < 60 && syncing; i++) await new Promise((r) => setTimeout(r, 2000)); // 동기화 중이면 끝난 뒤의 최신 숫자로
  if (typeof bandCache === 'undefined' || !bandCache) return; // 예상 계산이 안 되는 상태면 건너뜀
  runCoach(true);
}

async function runCoach(auto) {
  auto = auto === true;
  if (coachBusy) return;
  const m = coach?.month, last = coach?.cost?.krw || 150;
  if (!auto && m && m.krw + last > m.budget_krw && !confirm(`이번 달 AI 비용이 ₩${num(m.krw)}이고, 한 번 더 돌리면 예산 ₩${num(m.budget_krw)}을 넘어요 (1회 약 ₩${num(last)}). 그래도 분석할까요?`)) return;
  coachBusy = true; renderCoach();
  try { coach = await api('/api/ai/coach', { method: 'POST', body: JSON.stringify({ snapshot: buildSnapshot(), auto }) }); }
  catch (e) { if (auto) console.warn('주간 코칭 자동 실행 실패', e); else alert('AI 분석 실패: ' + e.message); }
  coachBusy = false; renderCoach();
}

async function initServer() {
  try { serverStatus = await api('/api/status'); } catch { serverStatus = null; }
  if (serverStatus) {
    pruneDisconnected();
    // 목표는 서버에 저장된 값이 기준. 서버에 아직 없으면 이 브라우저의 값을 올려둠
    const g = await api('/api/goals').catch(() => null);
    if (g && Object.keys(g).length) { state.goals = { ...state.goals, ...g }; save(); renderAll(); }
    else if (g) api('/api/goals', { method: 'POST', body: JSON.stringify(state.goals) }).catch(() => {});
    coach = await api('/api/ai/coach').catch(() => null);
    // 저장소(Supabase)에 쌓인 데이터를 먼저 불러옴 → 어느 기기에서 열어도 같은 화면
    if (serverStatus.supabase?.configured) {
      const d = await api('/api/data').catch((e) => (console.warn(e), null));
      if (d?.channels?.length) {
        d.channels.forEach((c) => { const ex = state.channels.find((x) => x.id === c.id); if (ex && c.color) ex.color = c.color; });
        applySync(d);
      }
    }
  }
  renderCoach();
  $('#btn-logout').hidden = !serverStatus?.auth?.enabled;
  renderYtBar();
  window.dispatchEvent(new Event('server-ready'));
  const params = new URLSearchParams(location.search);
  const justConnected = params.has('connected');
  if (params.has('yt_error')) setTimeout(() => alert('YouTube 채널 연결 실패:\n' + params.get('yt_error')), 100);
  if (justConnected || params.has('yt_error')) history.replaceState(null, '', '/' + location.hash);
  // 매일 아침 6시에 서버가 알아서 최신화함. 화면을 열 때는 기다리지 않고, 그 자동 실행이 하루 넘게 빠졌을 때만 여기서 받음
  const stale = !state.lastSync || Date.now() - new Date(state.lastSync) > 26 * 3600e3;
  if (serverStatus?.google.channels.length && (justConnected || stale)) syncYouTube();
  setTimeout(maybeAutoCoach, 3000);
}

load();
route();
renderAll();
initServer();
