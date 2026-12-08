/* 채널 파인더 화면. 숫자는 전부 서버(lib/finder.js)가 유튜브 공개 데이터로 계산한 값 */
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const man = (n) => { if (n == null || isNaN(n)) return '-'; const a = Math.abs(n); if (a >= 1e8) return (n / 1e8).toFixed(a >= 1e9 ? 0 : 1) + '억'; if (a >= 1e4) return (n / 1e4).toFixed(a >= 1e5 ? 0 : 1) + '만'; return Math.round(n).toLocaleString(); };
const won = (n) => (n == null ? '-' : '₩' + man(n));
const pct = (r) => (r == null ? '-' : Math.round(r * 100).toLocaleString() + '%');
const signed = (n) => (n == null ? '-' : (n > 0 ? '+' : '') + man(n));
const ago = (iso) => { if (!iso) return '-'; const h = (Date.now() - new Date(iso)) / 36e5; return h < 1 ? Math.max(1, Math.round(h * 60)) + '분 전' : h < 48 ? Math.round(h) + '시간 전' : Math.round(h / 24) + '일 전'; };
const ageText = (d) => (d < 60 ? `개설 ${d}일` : d < 730 ? `개설 ${Math.round(d / 30)}개월` : `개설 ${Math.round(d / 365)}년`);
const hoursText = (h) => (h == null ? '' : h < 36 ? `${Math.round(h)}시간` : `${Math.round(h / 24)}일`);

async function api(path, body) {
  if (!body && !/^(status|config|niches)/.test(path)) path += (path.includes('?') ? '&' : '?') + 'fmt=' + st.fmt;
  const r = await fetch('/api/finder/' + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
  if (r.status === 401) { location.href = '/login'; throw new Error('로그인이 필요합니다'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || '요청 실패');
  return j;
}

const st = { fmt: 'short', view: 'grid', region: 'KR', radar: 'd1', daily: { date: '', lens: 'views', cut: 0 }, explore: { niche: '', cat: '', filter: new Set(), sort: 'honey', subs: '', age: '', revMin: '', ratioMin: '', q: '', page: 1 }, top: { days: 3 }, compare: new Set() };
try { st.region = localStorage.getItem('finder-region') || 'KR'; st.fmt = localStorage.getItem('finder-fmt') === 'long' ? 'long' : 'short'; st.view = localStorage.getItem('finder-view') === 'list' ? 'list' : 'grid'; } catch {}
const isLong = () => st.fmt === 'long', kind = () => (isLong() ? '롱폼' : '쇼츠');
let status = null;

/* ---------- 조각 ---------- */
function channelCard(c, rank) {
  const d = c[st.radar] || c.d1;
  return `<div class="card ch" data-ch="${c.id}">
    ${rank ? `<span class="rank">${rank}</span>` : ''}
    <img class="av" src="${esc(c.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">
    <div class="body">
      <div class="name">${esc(c.title)}</div>
      <div class="meta">구독 ${man(c.subs)} · ${ageText(c.ageDays)} · ${esc(c.category)}${c.heat && c.heat !== 'STEADY' ? ` <span class="heat ${c.heat}">${c.heat}</span>` : ''}</div>
      <div class="stats">
        <div><b>${pct(c.ratio)}</b><span>조회/구독</span></div>
        <div><b>${man(c.avgViews)}</b><span>평균 조회수</span></div>
        <div><b>${won(c.revenue)}</b><span>월 예상 수익</span></div>
        <div><b class="${d && d.views > 0 ? 'up' : ''}">${d ? '+' + man(d.views) : '기록 전'}</b><span>${d ? '지난 ' + hoursText(d.hours) + ' 조회수' : '조회수 증가'}</span></div>
        <div><b>${c.surge} <small class="sg">${c.surgeGrade} · ${c.surgeLabel}</small></b><span>떡상 점수</span></div>
        <div><b>${c.uploads30 ?? '-'}${c.uploads30 >= 50 ? '+' : ''}개/월</b><span>참여율 ${c.engagement == null ? '-' : (c.engagement * 100).toFixed(1) + '%'}</span></div>
      </div>
    </div>
    <span class="grade ${c.honeyGrade}" title="꿀통 점수 ${c.honey}점 · ${c.honeyLabel}">${c.honeyGrade} ${c.honey}</span>
    <button class="star ${c.watched ? 'on' : ''}" data-star="${c.id}" title="찜">${c.watched ? '⭐' : '☆'}</button>
    <button class="hide" data-hide="${c.id}" title="이 채널 숨기기">🚫</button>
  </div>`;
}
function channelRow(c, rank) {
  return `<tr data-ch="${c.id}" style="cursor:pointer"><td class="r">${rank}</td>
    <td><div class="row" style="flex-wrap:nowrap;gap:8px"><img src="${esc(c.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer" style="width:28px;height:28px;border-radius:50%"><b style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:220px">${esc(c.title)}</b></div></td>
    <td>${esc(c.category)}</td><td class="r">${c.honey} <span class="sg">${c.honeyGrade}</span></td><td class="r">${c.surge} <span class="sg">${c.surgeGrade}</span></td>
    <td class="r">${man(c.subs)}</td><td class="r">${man(c.avgViews)}</td><td class="r">${pct(c.ratio)}</td><td class="r">${c.growth == null ? '-' : '+' + pct(c.growth)}</td><td class="r">${won(c.revenue)}</td><td class="r">${c.uploads30 ?? '-'}</td>
    <td class="r" style="white-space:nowrap"><button class="star ${c.watched ? 'on' : ''}" data-star="${c.id}" style="position:static">${c.watched ? '⭐' : '☆'}</button><button class="hide" data-hide="${c.id}" style="position:static;display:inline">🚫</button></td></tr>`;
}
function videoCard(v, rank) {
  const ch = v.channel || {};
  const wide = v.long ?? isLong();
  return `<div class="v ${wide ? 'wide' : ''}" data-v="${v.id}">
    <div class="thumb" data-play="${v.id}" data-long="${wide ? 1 : ''}">
      <img src="https://i.ytimg.com/vi/${v.id}/${wide ? 'mqdefault' : 'oar2'}.jpg" alt="" loading="lazy" onerror="thumbFallback(this)" onload="if(this.naturalWidth<=120)thumbFallback(this)" data-id="${v.id}">
      <div class="badges"><span class="badge">▶ ${man(v.views)}</span>${v.vsAvg >= 2 ? `<span class="badge x">평소의 ${v.vsAvg >= 10 ? Math.round(v.vsAvg) : v.vsAvg.toFixed(1)}배</span>` : ''}${v.fire ? '<span class="badge hot">🔥 떡상</span>' : ''}</div>
      ${rank ? `<span class="no">${rank}</span>` : ''}
      <button class="bm" data-bm='${esc(JSON.stringify({ id: v.id, title: v.title, channelId: ch.id, channel: ch.title, views: v.views, long: wide }))}' title="벤치마킹 저장">${v.bookmarked ? '🔖' : '📑'}</button>
    </div>
    <div class="info">
      <div class="title">${esc(v.title)}</div>
      ${ch.title ? `<div class="who" data-ch="${ch.id}">${esc(ch.title)}${ch.subs != null ? ' · 구독 ' + man(ch.subs) : ''}</div>` : ''}
      <div class="nums">${v.velocity != null ? `시간당 ${man(v.velocity)}` : ''}${v.vsSubs != null ? ` · 구독의 ${pct(v.vsSubs)}` : ''}${v.publishedAt ? ` <span class="hint" style="margin:0;font-weight:400">${ago(v.publishedAt)}</span>` : ''}</div>
    </div>
  </div>`;
}
function thumbFallback(img) { img.onerror = img.onload = null; img.src = `https://i.ytimg.com/vi/${img.dataset.id}/hqdefault.jpg`; } // 세로 썸네일이 없으면 기본 썸네일로
const empty = (t) => `<div class="empty">${t}</div>`;
const chips = (name, items, cur) => items.map(([k, label]) => `<button class="chip ${(cur instanceof Set ? cur.has(k) : String(cur) === String(k)) ? 'on' : ''}" data-chip="${name}" data-val="${esc(k)}">${label}</button>`).join('');

/* ---------- 탭 ---------- */
const view = $('#view');
const tab = () => (location.hash || '#dash').slice(1).split('?')[0];
async function render() {
  const t = tab();
  document.querySelectorAll('#tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === t));
  view.innerHTML = empty('불러오는 중…');
  try { await ({ dash: page_dash, daily: page_daily, explore: page_explore, top: page_top, mine: page_mine, setup: page_setup }[t] || page_dash)(); } catch (e) { view.innerHTML = empty('불러오지 못했어요: ' + esc(e.message)); }
}
function notice(s) {
  status = s || status; const el = $('#notice'); if (!status) return;
  if (!status.channels) el.innerHTML = `<div class="note">아직 모은 데이터가 없어요. <a href="#setup" style="text-decoration:underline">수집 탭</a>에서 "지금 수집"을 누르면 1분쯤 뒤에 채널이 채워져요.</div>`;
  else if (status.spans.d1 == null) el.innerHTML = `<div class="note">급상승 순위는 내일부터 채워져요. 유튜브가 채널 전체 조회수를 하루에 한 번쯤만 갱신해서, 12시간 이상 떨어진 기록 두 개가 있어야 "얼마나 늘었나"를 계산할 수 있어요. 그 전까지는 평균 조회수·조회/구독 비율과 영상별 시간당 조회수로 볼 수 있어요.</div>`;
  else el.innerHTML = '';
}

async function page_dash() {
  const [d, niches] = await Promise.all([api('dashboard?region=' + st.region), api('niches').catch(() => [])]); notice(d.status);
  const radar = st.radar === 'd3' ? d.radar72 : d.radar24;
  const span = d.status.spans[st.radar];
  view.innerHTML = `
    <div class="card">
      <b>이 채널, 꿀채널일까?</b> <span class="hint">채널 주소나 @핸들을 넣으면 바로 진단하고 목록에 등록해요 (유튜브 한도 3 사용)</span>
      <div class="diag" style="margin-top:10px"><input type="text" id="diag-q" placeholder="https://www.youtube.com/@채널핸들 또는 @핸들"><button class="btn" id="diag-go">진단</button></div>
    </div>
    <div class="kpis">
      <div class="kpi"><span>분석 채널 (${kind()})</span><b>${d.summary.channels.toLocaleString()}개</b></div>
      <div class="kpi"><span>평균 조회/구독 비율</span><b style="color:var(--up)">${pct(d.summary.avgRatio)}</b></div>
      <div class="kpi"><span>꿀통 채널 (60점+)</span><b style="color:var(--acc)">${d.summary.honeyChannels.toLocaleString()}개</b></div>
      <div class="kpi"><span>최고 월 예상 수익</span><b style="color:var(--up)">${won(d.summary.maxRevenue)}</b></div>
    </div>
    ${niches.map((n) => `<h2>내 분야 한 방 · ${esc(n.title)} <small>${n.keywords.length ? `"${n.keywords.map(esc).join(', ')}" 검색으로 모은 채널 ${n.channels}개 중, 최근 2주에 그 채널 평소보다 유독 잘된 영상 · 대본 만들기의 소재 추천에도 쓰여요` : '분야 키워드가 없어요'}</small></h2>
      ${!n.keywords.length ? empty(`<a href="#setup" style="text-decoration:underline">수집 탭</a>에서 ${esc(n.title)} 채널의 분야 키워드를 넣으면, 다음 수집부터 이 분야 영상이 모여요.`) : n.hits.length ? `<div class="vgrid">${n.hits.slice(0, 6).map((v) => videoCard(v)).join('')}</div>` : empty('아직 모인 영상이 없어요. 다음 전체 수집(매일 오후 5시 20분, 아침 6시 20분) 뒤에 채워져요.')}`).join('')}
    <h2>급상승 레이더 <small>실제로 늘어난 채널 전체 조회수 순위${span != null ? ` · 지금은 지난 ${hoursText(span)} 기준` : ''}</small></h2>
    <div class="chips">${chips('radar', [['d1', '24시간'], ['d3', '3일']], st.radar)}</div>
    ${radar.length ? `<div class="grid">${radar.map((c, i) => channelCard(c, i + 1)).join('')}</div>` : empty(st.radar === 'd3' ? '3일 전 기록이 생기면 채워져요.' : '수집 기록이 두 번 이상 쌓이면 채워져요.')}
    <h2>신생 떡상 <small>개설 90일 이내인데 이미 조회수가 나오는 채널</small></h2>
    ${d.newborn.length ? `<div class="grid">${d.newborn.slice(0, 12).map((c) => channelCard(c)).join('')}</div>` : empty('아직 해당하는 채널이 없어요.')}
    <h2>오늘의 한 방 <small>그 채널의 평소 조회수보다 유독 크게 터진 최근 영상 (어제·오늘 올라온 것)</small></h2>
    ${d.hits.length ? `<div class="vgrid ${isLong() ? 'wide' : ''}">${d.hits.map((v) => videoCard(v)).join('')}</div>` : empty('아직 없어요.')}
    <h2>꿀통 점수 TOP 3</h2>
    <div class="grid">${d.honeyTop.map((c, i) => channelCard(c, i + 1)).join('')}</div>
    <h2>오늘의 발견 <small>구독 5만 이하 · 조회/구독 200% 이상인 채널 중 매일 다른 6곳</small></h2>
    ${d.discover.length ? `<div class="grid">${d.discover.map((c) => channelCard(c)).join('')}</div>` : empty('아직 해당하는 채널이 없어요.')}`;
  $('#diag-go').onclick = async () => {
    const b = $('#diag-go'); b.disabled = true; b.textContent = '진단 중…';
    try { openDetail(null, await api('diagnose', { q: $('#diag-q').value })); } catch (e) { alert(e.message); }
    b.disabled = false; b.textContent = '진단';
  };
  $('#diag-q').onkeydown = (e) => { if (e.key === 'Enter') $('#diag-go').click(); };
}

async function page_daily() {
  const s = st.daily;
  const d = await api(`daily?region=${st.region}&lens=${s.lens}&cut=${s.cut}${s.date ? '&date=' + s.date : ''}`);
  s.date = d.date;
  const shift = (n) => { const t = new Date(s.date + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  view.innerHTML = `
    <h2>데일리 떡상 <small>그날 올라온 ${kind()} 모음 · 날짜를 넘기며 무엇이 먹혔는지 확인</small></h2>
    <div class="row"><button class="btn line" data-day="${shift(-1)}">← 전날</button><input type="date" id="day" value="${d.date}"><button class="btn line" data-day="${shift(1)}">다음날 →</button><span class="hint">${d.total}개</span></div>
    <div class="chips">${chips('lens', [['views', '조회수순'], ['velocity', '지금 뜨는 중 (시간당)'], ['ratio', '구독 대비 폭발'], ['new', '신생 채널']], s.lens)} <span class="hint">|</span> ${chips('cut', [[0, '전체'], [100000, '10만+'], [500000, '50만+']], s.cut)}</div>
    ${d.videos.length ? `<div class="vgrid ${isLong() ? 'wide' : ''}">${d.videos.map((v, i) => videoCard(v, i + 1)).join('')}</div>` : empty('이 날짜에 모아 둔 영상이 없어요. 수집을 시작한 날 이후의 영상만 쌓여요.')}`;
  $('#day').onchange = (e) => { s.date = e.target.value; render(); };
}

async function page_explore() {
  const s = st.explore;
  const q = new URLSearchParams({ region: st.region, sort: s.sort, page: s.page, filter: [...s.filter].join(',') });
  if (s.niche) q.set('niche', s.niche);
  if (s.cat) q.set('cat', s.cat); if (s.subs) { const [lo, hi] = s.subs.split('-'); if (+lo) q.set('subsMin', lo); if (hi) q.set('subsMax', hi); } if (s.age) q.set('ageMax', s.age); if (s.ratioMin) q.set('ratioMin', s.ratioMin); if (s.revMin) q.set('revMin', s.revMin); if (s.q) q.set('q', s.q);
  const [d, niches] = await Promise.all([api('explore?' + q), api('niches').catch(() => [])]);
  view.innerHTML = `
    <h2>채널 탐색 <small>모아 둔 채널 전체에서 조건으로 찾기</small></h2>
    ${niches.length ? `<div class="chips"><span class="hint" style="margin:0">내 분야</span>${chips('niche', [['', '전체 (국가 기준)'], ...niches.map((n) => [n.channelId, `${esc(n.title)} 분야 · ${n.channels}개 채널`])], s.niche)}</div>` : ''}
    <div class="chips">${chips('cat', [['', '전체 분류'], ...d.categories.map((c) => [c, c])], s.cat)}</div>
    <div class="chips">${chips('filter', [['fav', '⭐ 즐겨찾기'], ['gem', '💎 히든 젬 (구독 5만↓ · 조회/구독 200%↑)'], ['rising', '급상승'], ['new', '신생 90일'], ['active', '활동 중 (주 3개↑)']], s.filter)}</div>
    <div class="row">
      <select id="ex-sort">${[['honey', '꿀통 점수순'], ['surge', '떡상 점수순'], ['ratio', '조회/구독 비율순'], ['revenue', '월 예상 수익순'], ['growth', '성장률순'], ['d1', '24시간 증가순'], ['avg', '평균 조회수순'], ['newest', '최근 개설순'], ['subs', '구독자순']].map(([k, l]) => `<option value="${k}" ${s.sort === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <input type="text" id="ex-q" placeholder="채널 이름 검색" value="${esc(s.q)}">
      <span class="hint">${d.total.toLocaleString()}개</span>
      <span style="margin-left:auto" class="chips">${chips('view', [['grid', '▦ 카드'], ['list', '☰ 리스트']], st.view)}</span>
    </div>
    <div class="chips"><span class="hint" style="margin:0">구독자</span>${chips('subs', [['', '전체'], ['0-10000', '0~1만'], ['10000-50000', '1만~5만'], ['50000-100000', '5만~10만'], ['100000-', '10만 이상']], s.subs)}</div>
    <div class="chips"><span class="hint" style="margin:0">채널 나이</span>${chips('age', [['', '전체'], [30, '1개월'], [90, '3개월'], [180, '6개월'], [365, '1년']], s.age)}</div>
    <div class="chips"><span class="hint" style="margin:0">월 예상 수익</span>${chips('rev', [['', '전체'], [500000, '50만+'], [1500000, '150만+'], [3000000, '300만+'], [10000000, '1000만+']], s.revMin)}
      <span class="hint">조회/구독</span>${chips('ratio', [['', '전체'], [2, '200%+'], [5, '500%+'], [10, '1000%+']], s.ratioMin)}</div>
    ${!d.channels.length ? empty('조건에 맞는 채널이 없어요.') : st.view === 'list' ? `<div class="card" style="padding:4px 6px;overflow-x:auto"><table><thead><tr><th class="r">#</th><th>채널</th><th>분류</th><th class="r">꿀통</th><th class="r">떡상</th><th class="r">구독자</th><th class="r">평균 조회</th><th class="r">비율</th><th class="r">성장률</th><th class="r">월 예상 수익</th><th class="r">월 업로드</th><th></th></tr></thead><tbody>${d.channels.map((c, i) => channelRow(c, (d.page - 1) * 60 + i + 1)).join('')}</tbody></table></div>` : `<div class="grid">${d.channels.map((c, i) => channelCard(c, (d.page - 1) * 60 + i + 1)).join('')}</div>`}
    ${d.pages > 1 ? `<div class="pager"><button class="btn line" data-page="${d.page - 1}" ${d.page <= 1 ? 'disabled' : ''}>이전</button><span>${d.page} / ${d.pages}</span><button class="btn line" data-page="${d.page + 1}" ${d.page >= d.pages ? 'disabled' : ''}>다음</button></div>` : ''}`;
  $('#ex-sort').onchange = (e) => { s.sort = e.target.value; s.page = 1; render(); };
  $('#ex-q').onchange = (e) => { s.q = e.target.value.trim(); s.page = 1; render(); };
}

async function page_top() {
  const d = await api(`top?region=${st.region}&days=${st.top.days}`);
  view.innerHTML = `
    <h2>Top 300 <small>최근 ${d.days}일 동안 올라온 ${kind()}의 조회수 순위 · 채널당 1개</small></h2>
    <div class="chips">${chips('days', [[1, '오늘'], [2, '2일'], [3, '3일'], [7, '7일'], [14, '14일']], st.top.days)} <span class="hint">${d.videos.length}개</span></div>
    ${d.videos.length ? `<div class="vgrid ${isLong() ? 'wide' : ''}">${d.videos.map((v, i) => videoCard(v, i + 1)).join('')}</div>` : empty('아직 모아 둔 영상이 없어요.')}`;
}

async function page_mine() {
  const d = await api('activity');
  const tags = [...new Set(d.watch.flatMap((c) => c.tags))];
  const cmp = d.watch.filter((c) => st.compare.has(c.id));
  view.innerHTML = `
    <h2>워치리스트 <small>찜한 시점과 비교한 성장 · 비교할 채널은 체크</small></h2>
    ${tags.length ? `<div class="chips">${chips('wtag', [['', '전체'], ...tags.map((t) => [t, '#' + esc(t)])], st.wtag || '')}</div>` : ''}
    ${d.watch.length ? `<div class="card" style="padding:4px 6px;overflow-x:auto"><table><thead><tr><th></th><th>채널</th><th class="r">구독</th><th class="r">찜 이후 구독</th><th class="r">찜 이후 조회수</th><th class="r">조회/구독</th><th class="r">꿀통</th><th>찜한 날</th><th>메모</th></tr></thead><tbody>
      ${d.watch.filter((c) => !st.wtag || c.tags.includes(st.wtag)).map((c) => `<tr>
        <td><input type="checkbox" data-cmp="${c.id}" ${st.compare.has(c.id) ? 'checked' : ''}></td>
        <td><a data-ch="${c.id}" style="cursor:pointer;font-weight:700">${esc(c.title)}</a><br>${c.tags.map((t) => `<span class="tag">#${esc(t)}</span>`).join('')}</td>
        <td class="r">${man(c.subs)}</td>
        <td class="r ${c.growth.subs > 0 ? 'up' : ''}">${signed(c.growth.subs)}${c.growth.subsPct ? ` (${pct(c.growth.subsPct)})` : ''}</td>
        <td class="r ${c.growth.views > 0 ? 'up' : ''}">${signed(c.growth.views)}</td>
        <td class="r">${pct(c.ratio)}</td><td class="r">${c.honeyGrade} ${c.honey}</td><td>${c.since.slice(0, 10)}</td><td style="max-width:220px;color:var(--muted)">${esc(c.memo).slice(0, 80)}</td></tr>`).join('')}
      </tbody></table></div>` : empty('찜한 채널이 없어요. 채널 카드의 ☆를 누르면 그 시점의 구독자·조회수가 기록되고, 이후 성장이 여기에 쌓여요.')}
    ${cmp.length >= 2 ? `<h2>채널 비교</h2><div class="card" style="overflow-x:auto"><table><thead><tr><th>항목</th>${cmp.map((c) => `<th class="r">${esc(c.title)}</th>`).join('')}</tr></thead><tbody>
      ${[['구독자', (c) => man(c.subs)], ['평균 조회수', (c) => man(c.avgViews)], ['조회/구독 비율', (c) => pct(c.ratio)], ['월 예상 수익', (c) => won(c.revenue)], ['최근 30일 업로드', (c) => (c.uploads30 ?? '-') + '개'], ['꿀통 점수', (c) => c.honey], ['떡상 점수', (c) => c.surge], ['개설', (c) => ageText(c.ageDays).replace('개설 ', '')], ['분류', (c) => esc(c.category)]].map(([l, f]) => `<tr><td>${l}</td>${cmp.map((c) => `<td class="r">${f(c)}</td>`).join('')}</tr>`).join('')}
      </tbody></table></div>` : ''}
    <h2>벤치마킹 영상 <small>저장해 둔 참고 영상</small></h2>
    ${d.bookmarks.length ? `<div class="vgrid">${d.bookmarks.map((v) => videoCard({ ...v, long: !!v.long, bookmarked: true, channel: { id: v.channelId, title: v.channel } })).join('')}</div>` : empty('영상 썸네일의 📑 버튼으로 저장하면 여기에 모여요.')}
    ${d.hidden.length ? `<h2>숨긴 채널 <small>목록·순위에서 빠져 있어요</small></h2><div class="chips">${d.hidden.map((c) => `<button class="chip" data-hide="${c.id}" data-on="0">${esc(c.title)} · 다시 보이기</button>`).join('')}</div>` : ''}
    <h2>최근 본 채널</h2>
    ${d.recent.length ? `<div class="grid">${d.recent.slice(0, 12).map((c) => channelCard(c)).join('')}</div>` : empty('아직 없어요.')}`;
}

async function page_setup() {
  const [s, cfg, niches] = await Promise.all([api('status'), api('config'), api('niches').catch(() => [])]); notice(s);
  const r = s.lastRun;
  view.innerHTML = `
    <h2>수집 <small>유튜브 공개 데이터를 모아 기록을 쌓는 곳</small></h2>
    <div class="kpis">
      <div class="kpi"><span>모아 둔 채널</span><b>${s.channels.toLocaleString()}개</b><small>롱폼 있는 채널 ${s.longChannels}개${s.unchecked ? ` · 롱폼 확인 전 ${s.unchecked}개` : ''}</small></div>
      <div class="kpi"><span>기록 횟수</span><b>${s.snapshots}번</b><small>마지막 ${ago(s.latest)}</small></div>
      <div class="kpi"><span>오늘 쓴 유튜브 한도</span><b>${s.quotaUsed.toLocaleString()} / ${s.quotaDay.toLocaleString()}</b><small>매일 오후 4~5시(한국 시간)에 초기화 · 무료</small></div>
      <div class="kpi"><span>마지막 수집</span><b>${r ? (r.mode === 'full' ? '전체' : '숫자만') : '-'}</b><small>${r ? `새 채널 ${r.added}개 · ${r.sec}초 · 한도 ${r.units}` : '아직 없음'}</small></div>
    </div>
    <div class="row"><button class="btn" id="run-full">지금 전체 수집 (한도 약 4,500 · 1분 안팎)</button><button class="btn line" id="run-light">숫자만 갱신 (한도 약 100)</button><span class="hint" id="run-msg"></span></div>
    ${s.unclassified ? `<div class="row" style="margin-top:10px"><button class="btn line" id="run-cls" ${s.ai ? '' : 'disabled'}>분류 안 된 채널 ${s.unclassified}개 분류하기 (AI · 300개에 약 ₩20~40)</button><span class="hint" id="cls-msg">${s.ai ? '' : 'AI 키가 없어 임시 분류를 쓰고 있어요'}</span></div>` : ''}
    <p class="sub" style="margin-top:14px">자동 수집: 매일 오후 5시 20분에 전체 수집(유튜브 한도가 오후 5시에 초기화돼요), 아침 6시 20분에 절반 규모 수집, 낮 12시에 숫자만 갱신해요. 새 채널은 하루 최대 1,000개까지 늘어요. "전체 수집"은 새 채널을 찾고, "숫자만 갱신"은 이미 아는 채널의 구독자·조회수만 다시 기록해요. 급상승 순위는 두 기록의 차이로 계산하므로, 기록 간격이 촘촘할수록 최신이에요.</p>
    ${r?.errors?.length ? `<div class="note">마지막 수집 중 일부 실패: ${r.errors.map(esc).join(' / ')}</div>` : ''}
    <h2>내 분야 키워드 <small>연결된 내 채널마다, 같은 분야의 남의 영상을 찾을 검색어 · 전체 수집 때 ${cfg.nicheSearches}회를 채널끼리 나눠 검색해요</small></h2>
    ${niches.length ? niches.map((n) => `<div class="row" style="margin-bottom:8px"><b style="min-width:90px">${esc(n.title)}</b><input type="text" data-niche="${n.channelId}" value="${esc(n.keywords.join(', '))}" placeholder="예: 키보드, 기계식 키보드 (쉼표로 구분)" style="flex:1;min-width:200px"><button class="btn line" data-niche-save="${n.channelId}">저장</button><span class="hint">모인 채널 ${n.channels}개</span></div>`).join('') : empty('대시보드에 연결된 유튜브 채널이 없어요.')}
    <p class="sub">채널 연결을 해제하면 그 채널의 분야 검색도 멈추고, 새 채널을 연결하면 여기에 줄이 생겨요. 여기서 모인 영상은 콘텐츠 관리의 "소재 추천"에 외부 참고로 넘어가요.</p>
    <h2>검색 키워드 <small>전체 수집 때마다 이 중 ${cfg.searchesPerRun}개씩 돌아가며 "최근 48시간 · 조회수순 쇼츠"를 검색해요</small></h2>
    <textarea id="kw">${esc((cfg.keywords[st.region] || []).join(', '))}</textarea>
    <div class="row" style="margin-top:8px"><label>한 번에 검색할 수 <input type="number" id="spr" min="1" max="60" value="${cfg.searchesPerRun}" style="width:80px"></label>
      <label>수집할 국가 ${[['KR', '한국'], ['JP', '일본'], ['US', '미국']].map(([k, l]) => `<label style="margin-left:8px"><input type="checkbox" data-reg="${k}" ${cfg.regions.includes(k) ? 'checked' : ''}> ${l}</label>`).join('')}</label>
      <button class="btn line" id="save-cfg">설정 저장</button></div>
    <p class="sub" style="margin-top:8px">위 키워드 칸은 지금 고른 국가(${$('#region').selectedOptions[0].textContent})용이에요. 검색 1번은 한도 100을 써요. 국가를 늘리면 검색 횟수를 국가끼리 나눠 써요.</p>
    <h2>지표 읽는 법</h2>
    <div class="card sub" style="margin:0;line-height:1.8">
      <b style="color:var(--text)">조회/구독 비율</b> = 최근 쇼츠 평균 조회수 ÷ 구독자. 200%를 넘으면 구독자 밖에서 조회수가 들어온다는 뜻이에요.<br>
      <b style="color:var(--text)">월 예상 수익</b> = 한 달 조회수 × 0.175원(어림값). 한 달 조회수는, 기록이 하루 이상 쌓인 채널은 채널 전체 조회수가 실제로 늘어난 속도로 재고(옛 영상이 다시 도는 조회수 포함), 그 전에는 최근 30일에 올린 영상들의 조회수 합으로 추정해요. 추정 단계에서는 옛 영상 조회수가 빠져서 실제보다 낮게 나올 수 있어요.<br>
      <b style="color:var(--text)">꿀통 점수 (0~100)</b> = 월 예상 수익 50점(500만원이면 만점) + 조회/구독 비율 25점(500%면 만점) + 업로드 25점(월 30개면 만점). 지금 돈이 되는 채널인지. SSS 80+ · SS 60+ · S 40+ · A 20+ · B.<br>
      <b style="color:var(--text)">떡상 점수 (0~100)</b> = 조회/구독 비율 50점(40%면 만점) + 성장률 30점(500%면 만점) + 최근 활동 20점. 앞으로 커질 채널인지. S 80+ 떡상 임박 · A 60+ 고성장 · B 40+ 성장 중 · C 보통.<br>
      <b style="color:var(--text)">성장률</b> = 최근 30일에 늘어난 조회수 ÷ 그 전까지의 누적 조회수. 기록이 6일 미만인 채널은 조회/구독 비율을 대신 써요.<br>
      <b style="color:var(--text)">참여율</b> = (좋아요 + 댓글) ÷ 조회수. <b style="color:var(--text)">하루 예상 수익</b>은 하루 조회수 × 0.175원의 0.6~1.4배 범위로 보여줘요.<br>
      <b style="color:var(--text)">비율 꼬리표</b>: 조회/구독 1000% 이상 EXPLOSIVE · 500% 이상 HOT · 200% 이상 RISING.<br>
      <b style="color:var(--text)">롱폼</b>: 오른쪽 위 "롱폼"을 누르면 롱폼 기준으로 바뀌어요. 롱폼 수익은 조회수 1회당 2원(어림값), 업로드 만점은 월 8개로 계산해요. 역량 그래프는 조회/구독 40% · 성장률 500% · 참여율 7% · 평균 조회수 10만이면 각 100점이에요.<br>
      <b style="color:var(--text)">분류</b>: 채널명과 영상 제목을 AI가 읽고 14가지 중 하나로 나눠요. 일부 틀릴 수 있어요.<br>
      <b style="color:var(--text)">쇼츠 판정</b>: 유튜브가 채널마다 따로 두는 쇼츠 전용 목록과 롱폼 전용 목록을 읽어서 구분해요. 둘 중 하나에 영상이 3개 이상 있어야 등록해요.
    </div>`;
  const run = (mode) => async () => {
    $('#run-full').disabled = $('#run-light').disabled = true; $('#run-msg').textContent = '수집 중… 창을 닫지 마세요';
    try { const o = await api('collect', { mode }); $('#run-msg').textContent = `완료: 새 채널 ${o.added}개, 총 ${o.channels}개, 한도 ${o.units} 사용${o.classified ? `, 분류 ${o.classified}개(₩${o.ai_krw})` : ''}`; setTimeout(render, 1200); }
    catch (e) { $('#run-msg').textContent = '실패: ' + e.message; $('#run-full').disabled = $('#run-light').disabled = false; }
  };
  document.querySelectorAll('[data-niche-save]').forEach((b) => (b.onclick = async () => {
    const id = b.dataset.nicheSave, inp = document.querySelector(`[data-niche="${id}"]`);
    b.disabled = true; try { await api('niches', { channelId: id, keywords: inp.value.split(/[,\n]/) }); b.textContent = '저장됨'; } catch (e) { alert(e.message); } b.disabled = false;
  }));
  const cls = $('#run-cls');
  if (cls) cls.onclick = async () => { cls.disabled = true; $('#cls-msg').textContent = '분류 중…'; try { const o = await api('classify', {}); $('#cls-msg').textContent = `${o.done}개 분류 완료 (₩${o.krw})`; setTimeout(render, 1200); } catch (e) { $('#cls-msg').textContent = '실패: ' + e.message; cls.disabled = false; } };
  $('#run-full').onclick = run('full'); $('#run-light').onclick = run('light');
  $('#save-cfg').onclick = async () => {
    const regions = [...document.querySelectorAll('[data-reg]')].filter((x) => x.checked).map((x) => x.dataset.reg);
    if (!regions.length) return alert('국가를 하나 이상 고르세요');
    const kws = $('#kw').value.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
    const patch = { regions, searchesPerRun: Math.max(1, Math.min(60, +$('#spr').value || 20)) };
    if (cfg.keywords[st.region]) patch.keywords = { ...cfg.keywords, [st.region]: kws };
    await api('config', patch); alert('저장했어요'); render();
  };
}

/* ---------- 채널 상세 ---------- */
let charts = [], radarChart = null;
async function openDetail(id, preload) {
  const modal = $('#modal'), sheet = $('#sheet');
  modal.hidden = false; document.body.style.overflow = 'hidden';
  if (!preload) sheet.innerHTML = '<button class="close" data-close>×</button>' + empty('채널을 분석하는 중…');
  let d;
  try { d = preload || await api('channel?id=' + encodeURIComponent(id)); } catch (e) { sheet.innerHTML = '<button class="close" data-close>×</button>' + empty(esc(e.message)); return; }
  const c = d.channel, w = d.watch, ser = d.series;
  const days = {}; ser.forEach((p) => { days[new Date(new Date(p.at).getTime() + 9 * 36e5).toISOString().slice(0, 10)] = p; }); // 하루에 마지막 기록 하나
  const pts = Object.entries(days).map(([date, p]) => ({ date, ...p }));
  const deltas = pts.slice(1).map((p, i) => ({ date: p.date, views: p.views - pts[i].views, subs: p.subs - pts[i].subs }));
  sheet.innerHTML = `<button class="close" data-close>×</button>
    <div class="dh"><img src="${esc(c.thumb)}" alt="" referrerpolicy="no-referrer"><div style="min-width:0;flex:1">
      <h3>${esc(c.title)} <span class="grade ${c.honeyGrade}" style="position:static">${c.honeyGrade}</span></h3>
      <div class="sub" style="margin:4px 0 0">${esc(c.handle)} · ${ageText(c.ageDays)} (${c.publishedAt.slice(0, 10)}) · ${esc(c.category)} · ${c.country || '국가 미표시'}</div></div>
      <div class="row"><a class="btn line" target="_blank" rel="noopener" href="https://www.youtube.com/channel/${c.id}/shorts">유튜브에서 보기</a><button class="btn" data-star="${c.id}" data-detail="1">${w ? '⭐ 찜 해제' : '☆ 찜하기'}</button></div></div>
    <div class="kpis">
      <div class="kpi"><span>꿀통 점수 · ${c.honeyLabel}</span><b>${c.honey}</b><div class="bar"><i style="width:${c.honey}%"></i></div></div>
      <div class="kpi"><span>떡상 점수 · ${c.surgeGrade} ${c.surgeLabel}</span><b>${c.surge}</b><div class="bar"><i style="width:${c.surge}%"></i></div></div>
      <div class="kpi"><span>월 예상 수익</span><b>${won(c.revenue)}</b><small>${c.revenueMeasured ? '채널 조회수 실제 증가분 기준' : '최근 30일에 올린 영상 조회수 합으로 추정 (기록이 쌓이기 전이라 낮게 나올 수 있음)'} · 하루 ${won(c.dayRevenue[0])}~${won(c.dayRevenue[1])}</small></div>
      <div class="kpi"><span>조회/구독 비율</span><b>${pct(c.ratio)}</b><small>평균 ${man(c.avgViews)} ÷ 구독 ${man(c.subs)}${c.heat ? ' · ' + c.heat : ''}</small></div>
      <div class="kpi"><span>성장률 · 참여율</span><b>${c.growth == null ? '-' : '+' + pct(c.growth)}</b><small>${c.growthMeasured ? '최근 30일 조회수 증가 기준' : '기록이 짧아 조회/구독 비율로 대신함'} · 참여율 ${c.engagement == null ? '-' : (c.engagement * 100).toFixed(1) + '%'}</small></div>
      <div class="kpi"><span>구독자</span><b>${man(c.subs)}</b><small>${c.d1 ? `지난 ${hoursText(c.d1.hours)} ${signed(c.d1.subs)}` : '유튜브가 대략값만 공개'}</small></div>
      <div class="kpi"><span>전체 조회수</span><b>${man(c.views)}</b><small>${c.d1 ? `지난 ${hoursText(c.d1.hours)} +${man(c.d1.views)}` : '증가 기록 전'}</small></div>
      <div class="kpi"><span>업로드</span><b>${c.uploads30 ?? '-'}${c.uploads30 >= 50 ? '+' : ''}개 / 30일</b><small>최근 7일 ${c.uploads7 ?? '-'}개 · 마지막 ${ago(c.lastUpload)}</small></div>
    </div>
    ${w ? `<div class="card" style="margin-bottom:12px"><b>⭐ ${w.at.slice(0, 10)}에 찜</b> <span class="hint">그 뒤로 구독 ${signed(w.growth.subs)}${w.growth.subsPct ? ` (${pct(w.growth.subsPct)})` : ''} · 조회수 ${signed(w.growth.views)}</span>
      <div class="row" style="margin-top:10px"><input type="text" id="w-tags" placeholder="태그 (쉼표로 구분)" value="${esc((w.tags || []).join(', '))}" style="flex:1"></div>
      <textarea id="w-memo" placeholder="메모: 이 채널에서 참고할 점" style="margin-top:8px">${esc(w.memo || '')}</textarea>
      <div class="row" style="margin-top:8px"><button class="btn line" id="w-save">메모·태그 저장</button><span class="hint" id="w-msg"></span></div></div>` : ''}
    <div class="two">
      <div class="card"><b>채널 역량 분석</b> <span class="hint">${d.fmt === 'long' ? '롱폼' : '쇼츠'} 기준 · 각 항목 0~100</span><div style="max-width:340px;margin:6px auto 0"><canvas id="radar" height="260"></canvas></div></div>
      <div class="card sub" style="margin:0;line-height:2">
        <b style="color:var(--text)">항목별 점수</b><br>
        조회/구독 <b style="color:var(--text)">${c.radar.ratio}</b> · 성장률 <b style="color:var(--text)">${c.radar.growth}</b> · 활동량 <b style="color:var(--text)">${c.radar.activity}</b> · 참여율 <b style="color:var(--text)">${c.radar.engagement}</b> · 평균조회 <b style="color:var(--text)">${c.radar.avg}</b><br>
        분류 <b style="color:var(--text)">${esc(c.category)}</b> · 채널 전체 영상 ${c.videos.toLocaleString()}개<br>
        ${c.hasShorts && c.hasLong ? `<button class="btn line" data-fmt-detail="${d.fmt === 'long' ? 'short' : 'long'}">${d.fmt === 'long' ? '쇼츠' : '롱폼'} 기준으로 보기</button>` : `이 채널은 ${c.hasLong ? '롱폼' : '쇼츠'}만 확인됐어요`}
      </div>
    </div>
    <h2 style="margin-top:14px">${d.fmt === 'long' ? '롱폼' : '쇼츠'} 조회수 추이 <small>최근 영상 기준 (과거 → 최신)</small></h2>
    ${d.videos.length >= 2 ? `<div class="card"><canvas id="vtrend" height="90"></canvas><p class="sub" style="margin:8px 0 0">조회수는 각 영상이 지금까지 받은 누적 조회수예요. 최근 영상인데 조회수가 높다면 지금 알고리즘을 타고 있다는 뜻이에요.</p></div>` : empty('영상이 2개 이상 있어야 그려져요.')}
    <h2>구독자 성장 곡선 <small>매일 수집한 실제 기록 · ${pts.length}일치</small></h2>
    ${pts.length >= 2 ? '<div class="card"><canvas id="subs" height="90"></canvas></div>' : empty(`아직 ${pts.length}일치 기록뿐이에요. 이 채널을 모으기 시작한 날부터만 기록이 쌓여서, 내일부터 선이 그려져요. 과거 기록은 유튜브가 제공하지 않아 거슬러 채울 수 없어요.`)}
    <h2>일일 조회수 증가량 <small>전날 대비 채널 전체 조회수 증가</small></h2>
    ${pts.length >= 2 ? `<div class="card"><canvas id="pulse" height="90"></canvas></div>
      <div class="card" style="margin-top:10px;overflow-x:auto"><table><thead><tr><th>날짜</th><th class="r">조회수 증가</th><th class="r">구독자 증가</th><th class="r">그날 예상 수익</th></tr></thead><tbody>${deltas.slice(-7).reverse().map((x) => `<tr><td>${x.date}</td><td class="r up">+${man(x.views)}</td><td class="r">${signed(x.subs)}</td><td class="r">${won(x.views * 0.175)}</td></tr>`).join('')}</tbody></table></div>`
    : empty('기록이 이틀치 이상 쌓이면 막대가 그려져요. 구독자 곡선과 같은 이유로 내일부터 보여요.')}
    <h2>최근 ${d.fmt === 'long' ? '롱폼' : '쇼츠'} <small>썸네일에 마우스를 올리면 그 자리에서 재생 · "평소의 N배"는 이 채널 평균 대비</small></h2>
    ${d.videos.length ? `<div class="vgrid ${d.fmt === 'long' ? 'wide' : ''}">${d.videos.map((v) => videoCard({ ...v, velocity: null, channel: { id: c.id }, publishedAt: v.publishedAt })).join('')}</div>` : empty('영상 목록을 불러오지 못했어요.')}`;
  sheet.dataset.id = c.id;
  if (window.Chart) {
    radarChart?.destroy();
    radarChart = new Chart($('#radar'), { type: 'radar', data: { labels: ['조회/구독', '성장률', '활동량', '참여율', '평균조회'], datasets: [{ data: [c.radar.ratio, c.radar.growth, c.radar.activity, c.radar.engagement, c.radar.avg], backgroundColor: 'rgba(255,176,32,.25)', borderColor: '#ffb020', pointBackgroundColor: '#ffb020' }] },
      options: { plugins: { legend: { display: false } }, scales: { r: { min: 0, max: 100, ticks: { display: false, stepSize: 25 }, grid: { color: '#272c3a' }, angleLines: { color: '#272c3a' }, pointLabels: { color: '#8e95a5', font: { size: 12 } } } } } });
  }
  const sw = $('[data-fmt-detail]', sheet);
  if (sw) sw.onclick = async () => { const keep = st.fmt; st.fmt = sw.dataset.fmtDetail; try { await openDetail(c.id); } finally { st.fmt = keep; } };
  charts.forEach((x) => x.destroy()); charts = [];
  if (window.Chart) {
    const ax = { ticks: { color: '#8e95a5', callback: (v) => man(v) }, grid: { color: '#272c3a' } }, xx = { ticks: { color: '#8e95a5', maxTicksLimit: 10 }, grid: { display: false } }, noLegend = { legend: { display: false } };
    const vs = [...d.videos].sort((p, q) => p.publishedAt.localeCompare(q.publishedAt)).slice(-30);
    if (vs.length >= 2) charts.push(new Chart($('#vtrend'), { type: 'line', data: { labels: vs.map((v) => v.publishedAt.slice(5, 10).replace('-', '.')), datasets: [{ data: vs.map((v) => v.views), borderColor: '#ffb020', backgroundColor: 'rgba(255,176,32,.15)', fill: true, tension: .3, pointRadius: 2 }] }, options: { plugins: { ...noLegend, tooltip: { callbacks: { title: (i) => vs[i[0].dataIndex].title.slice(0, 40), label: (i) => man(i.raw) + '회' } } }, scales: { x: xx, y: ax } } }));
    if (pts.length >= 2) {
      charts.push(new Chart($('#subs'), { type: 'line', data: { labels: pts.map((p) => p.date.slice(5).replace('-', '/')), datasets: [{ data: pts.map((p) => p.subs), borderColor: '#3ddc97', tension: .3, pointRadius: 2 }] }, options: { plugins: noLegend, scales: { x: xx, y: ax } } }));
      charts.push(new Chart($('#pulse'), { type: 'bar', data: { labels: deltas.map((x) => x.date.slice(5).replace('-', '/')), datasets: [{ data: deltas.map((x) => x.views), backgroundColor: '#ffb020' }] }, options: { plugins: noLegend, scales: { x: xx, y: ax } } }));
    }
  }
  const save = $('#w-save');
  if (save) save.onclick = async () => {
    try { await api('user', { type: 'memo', id: c.id, memo: $('#w-memo').value }); await api('user', { type: 'tags', id: c.id, tags: $('#w-tags').value.split(',') }); $('#w-msg').textContent = '저장했어요'; } catch (e) { $('#w-msg').textContent = e.message; }
  };
}
function closeDetail() { $('#modal').hidden = true; document.body.style.overflow = ''; $('#sheet').innerHTML = ''; charts.forEach((x) => x.destroy()); charts = []; if (tab() === 'mine') render(); }

/* ---------- 공통 동작 ---------- */
document.addEventListener('click', async (e) => {
  const t = e.target;
  if (t.closest('[data-close]') || t.id === 'modal') return closeDetail();
  const star = t.closest('[data-star]');
  if (star) {
    e.stopPropagation(); const on = !(star.classList.contains('on') || star.textContent.includes('해제'));
    try { await api('user', { type: 'watch', id: star.dataset.star, on }); } catch (err) { return alert(err.message); }
    document.querySelectorAll(`.star[data-star="${star.dataset.star}"]`).forEach((b) => { b.classList.toggle('on', on); b.textContent = on ? '⭐' : '☆'; });
    if (star.dataset.detail) openDetail(star.dataset.star);
    return;
  }
  const hide = t.closest('[data-hide]');
  if (hide) {
    e.stopPropagation(); const on = hide.dataset.on !== '0';
    try { await api('user', { type: 'hide', id: hide.dataset.hide, on }); } catch (err) { return alert(err.message); }
    return render();
  }
  const bm = t.closest('[data-bm]');
  if (bm) {
    e.stopPropagation(); const v = JSON.parse(bm.dataset.bm), on = bm.textContent !== '🔖';
    try { await api('user', { type: 'bookmark', on, video: v }); bm.textContent = on ? '🔖' : '📑'; } catch (err) { alert(err.message); }
    return;
  }
  const play = t.closest('[data-play]');
  if (play) return window.open((play.dataset.long ? 'https://www.youtube.com/watch?v=' : 'https://www.youtube.com/shorts/') + play.dataset.play, '_blank', 'noopener');
  const ch = t.closest('[data-ch]');
  if (ch && ch.dataset.ch && ch.dataset.ch !== 'undefined') return openDetail(ch.dataset.ch);
  const chip = t.closest('[data-chip]');
  if (chip) {
    const { chip: name, val } = chip.dataset;
    if (name === 'view') { st.view = val; try { localStorage.setItem('finder-view', val); } catch {} }
    if (name === 'radar') st.radar = val;
    if (name === 'lens') st.daily.lens = val;
    if (name === 'cut') st.daily.cut = +val;
    if (name === 'niche') { st.explore.niche = val; st.explore.page = 1; }
    if (name === 'cat') { st.explore.cat = val; st.explore.page = 1; }
    if (name === 'filter') { st.explore.filter.has(val) ? st.explore.filter.delete(val) : st.explore.filter.add(val); st.explore.page = 1; }
    if (name === 'subs') { st.explore.subs = val; st.explore.page = 1; }
    if (name === 'age') { st.explore.age = val; st.explore.page = 1; }
    if (name === 'rev') { st.explore.revMin = val; st.explore.page = 1; }
    if (name === 'ratio') { st.explore.ratioMin = val; st.explore.page = 1; }
    if (name === 'days') st.top.days = +val;
    if (name === 'wtag') st.wtag = val;
    return render();
  }
  const day = t.closest('[data-day]'); if (day) { st.daily.date = day.dataset.day; return render(); }
  const pg = t.closest('[data-page]'); if (pg && !pg.disabled) { st.explore.page = +pg.dataset.page; window.scrollTo(0, 0); return render(); }
});
document.addEventListener('change', (e) => { const c = e.target.closest('[data-cmp]'); if (c) { c.checked ? st.compare.add(c.dataset.cmp) : st.compare.delete(c.dataset.cmp); render(); } });
// 썸네일에 마우스를 올리면 그 자리에서 재생 (소리 끔)
let hoverTimer = null;
document.addEventListener('mouseover', (e) => {
  const th = e.target.closest?.('[data-play]'); if (!th || th.querySelector('iframe')) return;
  clearTimeout(hoverTimer);
  hoverTimer = setTimeout(() => {
    if (!th.matches(':hover')) return;
    const f = document.createElement('iframe');
    f.src = `https://www.youtube.com/embed/${th.dataset.play}?autoplay=1&mute=1&controls=0&playsinline=1&loop=1&playlist=${th.dataset.play}&modestbranding=1`;
    f.allow = 'autoplay; encrypted-media'; f.style.pointerEvents = 'none';
    th.appendChild(f);
    th.addEventListener('mouseleave', () => f.remove(), { once: true });
  }, 350);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#modal').hidden) closeDetail(); });
document.querySelectorAll('[data-fmt]').forEach((b) => { b.classList.toggle('on', b.dataset.fmt === st.fmt); b.onclick = () => { st.fmt = b.dataset.fmt; try { localStorage.setItem('finder-fmt', st.fmt); } catch {} document.querySelectorAll('[data-fmt]').forEach((x) => x.classList.toggle('on', x.dataset.fmt === st.fmt)); st.explore.page = 1; render(); }; });
$('#region').value = st.region;
$('#region').onchange = (e) => { st.region = e.target.value; try { localStorage.setItem('finder-region', st.region); } catch {} st.explore.page = 1; st.daily.date = st.daily.date; render(); };
window.addEventListener('hashchange', render);
render();
