/* ===== 분석: 무엇이 조회수를 갈랐나 + 실험 장부 =====
 * app.js 의 $, esc, num, api, serverStatus / content.js 의 man 사용. 숫자는 전부 서버가 코드로 집계한 값(AI 아님)
 */
let anData = null, anBusy = false;
const pct = (v) => (v == null ? '-' : Math.round(v * 100) + '%');
const times = (v) => (v == null ? '-' : v.toFixed(2) + '배');

function groupTable(title, hint, groups, minGroup) {
  if (!groups.length) return '';
  const max = Math.max(...groups.map((g) => g.median_rel || 0), 1.5);
  return `<div class="card"><div class="card-head"><div><h2>${title}</h2><span class="muted" style="font-size:12px">${hint}</span></div></div>
    <div class="table-wrap"><table><thead><tr><th>묶음</th><th class="r">영상</th><th class="r">보통 조회수</th><th>평소 대비</th><th class="r">터진 비율</th><th class="r">평균 시청 비율</th><th>가장 잘된 영상</th></tr></thead><tbody>
    ${groups.map((g) => `<tr class="${g.enough ? '' : 'thin'}">
      <td><b>${esc(g.name)}</b>${g.enough ? '' : ` <span class="status-tag">${minGroup}개 미만 · 판단 보류</span>`}</td>
      <td class="r">${g.n}</td><td class="r">${num(g.median_views)}</td>
      <td><div class="relbar"><i class="${g.median_rel >= 1 ? 'up' : 'down'}" style="width:${Math.min(100, ((g.median_rel || 0) / max) * 100)}%"></i><span>${times(g.median_rel)}</span></div></td>
      <td class="r">${pct(g.hit_rate)}</td><td class="r">${g.median_avg_view_pct == null ? '-' : g.median_avg_view_pct + '%'}</td>
      <td class="title" style="font-weight:400;min-width:160px">${g.best[0] ? `${esc(g.best[0].title)} <span class="muted">(${man(g.best[0].views)})</span>` : '-'}</td></tr>`).join('')}
    </tbody></table></div></div>`;
}

function experimentsHTML(list, source) {
  const mine = list.filter((e) => !e.source || e.source === source);
  if (!mine.length) return `<div class="card"><div class="card-head"><h2>실험 장부</h2></div><p class="muted" style="margin:0">아직 기록된 실험이 없어요. "새 대본 만들기"로 대본을 만들어 노션에 추가하면, 그 대본에서 시험하는 가설과 예상 범위가 여기에 고정돼요. 영상이 올라가고 7일이 지나면 결과가 자동으로 채워져요.</p></div>`;
  const tag = (o) => (o === '지지' ? 'done' : '');
  return `<div class="card"><div class="card-head"><div><h2>실험 장부</h2><span class="muted" style="font-size:12px">대본마다 시험한 가설 하나와 그 결과. 영상 한 편의 결과는 약한 증거라, 같은 가설이 여러 번 지지될 때 믿어요.</span></div></div>
    ${mine.map((e) => `<div class="exp">
      <div class="exp-head"><b>${esc(e.title)}</b> <span class="status-tag ${tag(e.outcome)}">${esc(e.outcome ? `${e.outcome} (1회 결과)` : e.status)}</span></div>
      ${e.experiment ? `<div><span class="lbl">가설</span>${esc(e.experiment.hypothesis)}</div><div><span class="lbl">바꾼 것</span>${esc(e.experiment.changed)}</div><div><span class="lbl">재는 것</span>${esc(e.experiment.metric)}</div>` : '<div class="muted">기록된 가설 없음</div>'}
      <div><span class="lbl">예상</span>${e.prediction ? `${man(e.prediction.low)} ~ ${man(e.prediction.high)} (7일 조회수, ${esc(e.prediction.basis)} ${e.prediction.n}개 기준)` : '-'}
        <span class="lbl" style="margin-left:14px">실제</span>${e.actual ? `7일 ${e.actual.v7 == null ? '집계 전' : num(e.actual.v7)} · 평균 시청 ${e.actual.avgViewPct == null ? '-' : e.actual.avgViewPct + '%'}` : '아직 영상과 연결되지 않음'}</div>
    </div>`).join('')}</div>`;
}

function renderAnalysis() {
  const el = $('#analysis-body');
  if (!serverStatus?.supabase?.configured) { el.innerHTML = `<div class="card"><span class="warn">분석은 Supabase 연결이 필요합니다.</span></div>`; return; }
  if (!anData) { el.innerHTML = `<div class="card muted">불러오는 중…</div>`; return; }
  const a = anData, o = a.overall, r = a.retention;
  const tmax = Math.max(...a.trend.map((t) => t.median_views), 1);
  el.innerHTML = `
    ${a.untagged ? `<div class="connect-bar"><span>꼬리표가 아직 없는 대본이 <b>${a.untagged}개</b> 있어요. 붙여야 아래 표에 들어가요.</span><button class="btn sm" id="an-tag" ${anBusy ? 'disabled' : ''}>${anBusy ? '분류 중…' : '꼬리표 붙이기 (전체 약 ₩50 이하)'}</button></div>` : ''}
    <div class="kpis">
      <div class="kpi"><div class="kpi-label">영상 1개의 보통 조회수</div><div class="kpi-value">${num(o.median_views)}</div><div class="kpi-sub">게시 후 7일 기준 ${o.median_v7 == null ? '-' : num(o.median_v7)}</div></div>
      <div class="kpi"><div class="kpi-label">상위 10% 영상의 조회수 비중</div><div class="kpi-value">${pct(o.top10_share)}</div><div class="kpi-sub">최고 영상은 보통의 ${o.best_over_median ? Math.round(o.best_over_median) : '-'}배</div></div>
      <div class="kpi"><div class="kpi-label">평균 시청 비율 (보통)</div><div class="kpi-value">${o.median_avg_view_pct == null ? '-' : o.median_avg_view_pct + '%'}</div><div class="kpi-sub">영상을 끝까지 얼마나 봤는지</div></div>
      <div class="kpi"><div class="kpi-label">분석 대상</div><div class="kpi-value">${a.tagged}개</div><div class="kpi-sub">노션 대본과 연결된 영상 ${a.videos}개 중</div></div>
    </div>
    ${r ? `<div class="card"><div class="card-head"><h2>시청 유지와 조회수</h2></div>
      <p style="margin:0;line-height:1.7">평균 시청 비율이 <b>${r.split_at_pct}% 이상</b>인 영상은 보통 <b>${num(r.high_median_views)}</b>, 터진 비율 <b>${pct(r.high_hit_rate)}</b>.
      그 미만인 영상은 보통 <b>${num(r.low_median_views)}</b>, 터진 비율 <b>${pct(r.low_hit_rate)}</b>. <span class="muted">(${r.n}개 영상을 반으로 나눈 비교)</span></p></div>` : ''}
    ${groupTable('주제별', '무엇을 다뤘나', a.by_theme, o.min_group)}
    ${groupTable('콘텐츠 유형별', '어떤 틀로 풀었나', a.by_type, o.min_group)}
    ${groupTable('첫 문장(훅) 방식별', '어떻게 붙잡았나', a.by_hook, o.min_group)}
    <div class="card"><div class="card-head"><div><h2>최근 흐름</h2><span class="muted" style="font-size:12px">업로드 순서대로 10개씩 묶은 보통 조회수. 오른쪽으로 갈수록 최근이고, 이 선이 올라가는지가 목표예요.</span></div></div>
      <div class="trend">${a.trend.map((t) => `<div title="${t.from} ~ ${t.to}"><i style="height:${Math.max(3, (t.median_views / tmax) * 100)}%"></i><span>${man(t.median_views)}</span><small>${t.to.slice(2, 7).replace('-', '.')}</small></div>`).join('') || '<span class="muted">영상이 10개 이상 필요해요</span>'}</div></div>
    ${experimentsHTML(a.experiments || [], a.source)}
    <p class="muted" style="font-size:12px;line-height:1.7">읽는 법: "평소 대비"는 비슷한 시기에 올린 영상들의 보통 조회수에 견준 배수예요(1.00배 = 평소). 채널이 잘되던 시기와 아닌 시기의 차이를 덜어내려고 써요.
      "터진 비율"은 평소의 ${o.hit_rule}배 이상 나온 영상의 비율이에요. 이 표는 같이 나타난 것을 보여줄 뿐 원인을 증명하지는 않아요. 꼬리표는 AI가 제목과 대본 앞부분으로 분류한 것이라 일부 틀릴 수 있어요.</p>`;
  const b = document.getElementById('an-tag');
  if (b) b.onclick = async () => {
    anBusy = true; renderAnalysis();
    try { for (;;) { const st = await api('/api/analysis/tag', { method: 'POST' }); if (st.remaining <= 0 || st.tagged === 0) break; } } catch (e) { alert('분류 실패: ' + e.message); }
    anBusy = false; loadAnalysis();
  };
}

async function loadAnalysis() {
  if (!serverStatus?.supabase?.configured) { renderAnalysis(); return; }
  const sel = $('#an-source'), cur = sel.value;
  anData = null; renderAnalysis();
  try {
    anData = await api('/api/analysis' + (cur ? '?source=' + encodeURIComponent(cur) : ''));
    sel.innerHTML = anData.sources.map((s) => `<option ${s === anData.source ? 'selected' : ''}>${esc(s)}</option>`).join('');
  } catch (e) { $('#analysis-body').innerHTML = `<div class="card"><span class="warn">불러오기 실패: ${esc(e.message)}</span></div>`; return; }
  renderAnalysis();
}

$('#an-source').addEventListener('change', loadAnalysis);
$('#an-reload').onclick = loadAnalysis;
function maybeLoadAnalysis() { if ((location.hash || '#revenue') === '#analysis' && serverStatus) loadAnalysis(); }
window.addEventListener('server-ready', maybeLoadAnalysis);
window.addEventListener('hashchange', maybeLoadAnalysis);
