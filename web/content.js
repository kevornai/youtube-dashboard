/* ===== 콘텐츠 관리: 대본 목록 / 상세(대본 + 성적 + AI 평가) / 새 대본 만들기 =====
 * app.js 의 $, esc, num, won, api, serverStatus 를 그대로 사용
 */
let scripts = null, scriptSources = [], aiMonth = null, scriptsError = null;
let aiCfg = { preset: 'thorough', autoScore: true, presets: [] }; // 대본 만들기 품질 단계 (서버에 저장됨)
const man = (v) => (v >= 10000 ? (v / 10000).toFixed(v >= 1e6 ? 0 : 1).replace(/\.0$/, '') + '만' : num(v));
const costText = (c) => (c ? `약 ₩${num(c.krw)}` : '비용 계산 불가');
// AI를 쓰기 전에 이번 달 예산을 넘는지 확인
function withinBudget(estimate) {
  const m = aiMonth;
  return !m || m.krw + estimate <= m.budget_krw || confirm(`이번 달 AI 비용이 ₩${num(m.krw)}이에요. 이 작업(약 ₩${estimate})을 하면 예산 ₩${num(m.budget_krw)}을 넘어요. 계속할까요?`);
}
const monthLine = () => (aiMonth ? `이번 달 AI 비용 ₩${num(aiMonth.krw)} / 예산 ₩${num(aiMonth.budget_krw)}` : '');

function renderNotionBar() {
  const bar = $('#notion-bar');
  if (!serverStatus) bar.innerHTML = `<span class="warn">⚠ 서버에 연결되지 않았습니다.</span>`;
  else if (!serverStatus.supabase?.configured) bar.innerHTML = `<span class="warn">⚠ 콘텐츠 관리는 Supabase 연결이 필요합니다.</span>`;
  else if (scriptsError) bar.innerHTML = `<span class="warn">⚠ ${esc(scriptsError)}</span>`;
  else bar.innerHTML = '';
  $('#btn-backup').disabled = !serverStatus?.notion.configured;
}

async function loadScripts() {
  if (!serverStatus?.supabase?.configured) { renderNotionBar(); return; }
  $('#scripts-body').innerHTML = `<tr><td colspan="7" class="muted" style="text-align:center;padding:30px">불러오는 중…</td></tr>`;
  try { const d = await api('/api/scripts'); scripts = d.scripts; scriptSources = d.sources; aiMonth = d.month; if (d.ai) aiCfg = d.ai; scriptsError = null; }
  catch (e) { scripts = []; scriptsError = e.message; }
  renderNotionBar();
  const sel = $('#s-source'), cur = sel.value;
  sel.innerHTML = `<option value="all">전체 채널</option>` + scriptSources.map((s) => `<option>${esc(s.name)}</option>`).join('');
  if (scriptSources.some((s) => s.name === cur)) sel.value = cur;
  renderScripts();
  const st = await api('/api/notion/backup/status').catch(() => null);
  const l = st?.last;
  $('#backup-label').textContent = l ? (l.error ? `마지막 백업 실패: ${l.error}` : `대본 ${scripts.length}개 · 마지막 노션 백업 ${new Date(l.at).toLocaleString('ko-KR')}`) : `대본 ${scripts.length}개`;
}

function renderScripts() {
  if (!scripts) return;
  const src = $('#s-source').value, q = $('#s-search').value.trim().toLowerCase(), sort = $('#s-sort').value, only = $('#s-linked').checked;
  const list = scripts
    .filter((s) => src === 'all' || s.source === src)
    .filter((s) => !only || s.video)
    .filter((s) => !q || s.title.toLowerCase().includes(q))
    .sort((a, b) => sort === 'views' ? (b.video?.views ?? -1) - (a.video?.views ?? -1)
      : sort === 'revenue' ? (b.video?.revenue ?? -1) - (a.video?.revenue ?? -1)
      : (b.edited || '').localeCompare(a.edited || ''));
  $('#scripts-count').textContent = `${list.length}개 · 영상 연결 ${list.filter((s) => s.video).length}개`;
  $('#scripts-body').innerHTML = list.length ? list.map((s) => {
    const status = Object.entries(s.status).map(([k, v]) => `<span class="status-tag ${v === '완료' ? 'done' : ''}">${esc(k)} ${esc(v)}</span>`).join(' ');
    const dash = '<span class="muted">-</span>';
    return `<tr class="clickable" data-id="${s.id}">
      <td class="title">${esc(s.title)}</td>
      <td>${esc(s.source)}</td>
      <td>${status || dash}</td>
      <td class="r">${s.video ? num(s.video.views) : dash}</td>
      <td class="r">${s.video ? won(s.video.revenue) : dash}</td>
      <td>${(s.edited || '').slice(0, 10)}</td>
      <td>${s.reviewed ? '✅' : dash}</td>
    </tr>`;
  }).join('') : `<tr><td colspan="7" class="muted" style="text-align:center;padding:30px">조건에 맞는 대본이 없습니다</td></tr>`;
}

/* ---------- 대본 상세 ---------- */
let openId = null;
function reviewHTML(r) {
  const d = r.review;
  const foot = `<p class="coach-foot">${new Date(r.created_at).toLocaleString('ko-KR')} 분석 · 비용 ${costText(d.cost)} · 가설은 AI의 해석이고, 인용한 숫자는 조회수 분석 탭의 집계값이에요</p>`;
  if (!d.drivers) { // 예전 형식(문장 교정 위주)으로 저장된 평가
    return `<div class="rv-verdict">${esc(d.verdict)}</div>
      ${d.improvements?.length ? `<h4>고칠 점</h4>${d.improvements.map((x) => `<div class="rv-fix"><b>${esc(x.point)}</b>${x.before ? `<div class="before">${esc(x.before)}</div>` : ''}<div class="after">${esc(x.after)}</div></div>`).join('')}` : ''}
      <p class="muted" style="font-size:12px;margin-top:8px">예전 방식의 평가예요. "다시 분석"을 누르면 조회수 중심으로 다시 봐요.</p>${foot}`;
  }
  return `
    <div class="rv-verdict">${esc(d.verdict)}</div>
    <h4>왜 이 조회수였나 (가설)</h4>${d.drivers.map((x) => `<div class="rv-driver"><b>${esc(x.claim)}</b> <span class="status-tag">확신 ${esc(x.confidence)}</span><small>${esc(x.evidence)}</small></div>`).join('')}
    ${d.experiment_result ? `<h4>업로드 전에 세운 가설의 결과</h4><p>${esc(d.experiment_result)}</p>` : ''}
    ${d.keep?.length ? `<h4>다음에도 유지할 것</h4><ul>${d.keep.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
    <h4>다음 영상에서 시험할 한 가지</h4><div class="rv-driver"><b>${esc(d.next_experiment.hypothesis)}</b><small>바꿀 것: ${esc(d.next_experiment.change)} · 재는 것: ${esc(d.next_experiment.metric)}</small></div>
    ${d.script_fixes?.length ? `<h4>문장 수정 (부수적)</h4>${d.script_fixes.map((x) => `<div class="rv-fix"><div class="before">${esc(x.before)}</div><div class="after">${esc(x.after)}</div><small class="muted">${esc(x.why)}</small></div>`).join('')}` : ''}
    ${foot}`;
}
function renderReview(s, busy) {
  const btn = `<button class="btn ghost sm" id="btn-review" ${busy ? 'disabled' : ''}>${busy ? '분석 중… (30~60초)' : s.review ? '다시 분석' : '조회수 분석 받기'}</button>`;
  $('#d-review').innerHTML = `
    <div class="card-head" style="margin-bottom:8px"><h3 style="margin:0;font-size:15px">조회수 분석</h3>${btn}</div>
    ${s.review ? reviewHTML(s.review) : `<p class="muted" style="font-size:13px;margin:0">이 영상이 왜 이 조회수였는지를 같은 유형·주제·훅 영상들의 실제 성적과 평균 시청 비율에 견줘서 가설로 정리하고, 다음 영상에서 시험할 한 가지를 제안해요. 1회 약 ₩100~250 예상 · ${monthLine()}</p>`}`;
  $('#btn-review').onclick = async () => {
    if (!withinBudget(200)) return;
    renderReview(s, true);
    try {
      const out = await api(`/api/scripts/${s.id}/review`, { method: 'POST', body: '{}' });
      aiMonth = out.month;
      s.review = { created_at: out.at, review: { ...out.data, cost: out.cost } };
      const row = scripts.find((x) => x.id === s.id); if (row) row.reviewed = true;
      renderScripts();
    } catch (e) { alert('평가 실패: ' + e.message); }
    if (openId === s.id) renderReview(s, false);
  };
}
async function openScript(id) {
  openId = id;
  const row = scripts.find((x) => x.id === id);
  $('#d-title').textContent = row.title;
  $('#d-meta').innerHTML = `${esc(row.source)} · 수정 ${(row.edited || '').slice(0, 10)}${row.url ? ` · <a href="${row.url}" target="_blank" rel="noopener">노션에서 열기 ↗</a>` : ''}`;
  $('#d-stats').innerHTML = ''; $('#d-review').innerHTML = ''; $('#d-body').textContent = '불러오는 중…';
  $('#drawer').classList.remove('hidden');
  let s;
  try { s = await api('/api/scripts/' + id); } catch (e) { $('#d-body').textContent = '불러오기 실패: ' + e.message; return; }
  if (openId !== id) return;
  const v = s.video;
  if (v) {
    const peers = scripts.filter((x) => x.source === s.source && x.video).map((x) => x.video.views).sort((a, b) => a - b);
    const med = peers[Math.floor(peers.length / 2)] || 0;
    const ratio = med ? v.views / med : null;
    $('#d-stats').innerHTML = `
      <div class="kpi"><div class="kpi-label">조회수</div><div class="kpi-value">${num(v.views)}</div>${ratio != null ? `<div class="kpi-sub">채널 보통(${man(med)})의 <b class="${ratio >= 1 ? 'up' : 'down'}">${ratio.toFixed(1)}배</b></div>` : ''}</div>
      <div class="kpi"><div class="kpi-label">수익</div><div class="kpi-value">${won(v.revenue)}</div></div>
      <div class="kpi"><div class="kpi-label">썸네일 클릭률</div><div class="kpi-value">${v.ctr != null ? v.ctr.toFixed(1) + '%' : '-'}</div><div class="kpi-sub">${v.impressions != null ? '노출 ' + man(v.impressions) : '최근 데이터 없음'}</div></div>
      <div class="kpi"><div class="kpi-label">업로드</div><div class="kpi-value" style="font-size:15px">${v.date || '-'}</div><div class="kpi-sub"><a href="https://youtu.be/${v.id}" target="_blank" rel="noopener">영상 보기 ↗</a></div></div>
      <div class="d-link muted">연결된 영상: ${esc(v.title)}${v.matchedBy === 'auto' ? ' (제목으로 자동 연결)' : ''}</div>`;
  } else {
    $('#d-stats').innerHTML = `<span class="muted" style="font-size:12px">연결된 유튜브 영상이 없어요. 아직 안 올렸거나, 영상 제목이 대본 제목과 많이 다른 경우예요.</span>`;
  }
  renderReview(s, false);
  $('#d-body').textContent = s.body || '(본문 없음 — 노션 대본 백업을 눌러주세요)';
}

/* ---------- 노션 백업 ---------- */
// 서버가 한 번에 40초 분량씩만 백업하므로, 남은 게 없을 때까지 이어서 요청
async function startBackup() {
  $('#btn-backup').disabled = true;
  let savedTotal = 0, errors = [];
  try {
    for (;;) {
      $('#backup-label').textContent = `백업 중… ${savedTotal}개 저장됨`;
      const st = await api('/api/notion/backup', { method: 'POST' });
      savedTotal += st.saved; errors = st.errors || [];
      $('#backup-label').textContent = `백업 중… ${savedTotal}개 저장, ${st.remaining}개 남음`;
      if (st.remaining <= 0 || st.saved === 0) break;
    }
  } catch (e) { alert('백업 실패: ' + e.message); }
  $('#btn-backup').disabled = false;
  if (errors.length) alert('일부 대본 백업 실패:\n' + errors.slice(0, 10).join('\n'));
  loadScripts();
}

/* ---------- 새 대본 만들기: ① 소재 → ② 대본(사실 조사 → 작성 → 채점) → ③ 노션에 추가 ---------- */
const WZ_INIT = { prediction: null, typicalAvgViewPct: null, step: 1, source: '', direction: '', topics: null, topic: '', angle: '', contentType: '', notes: '', search: true, research: '', draft: null, references: [], title: '', script: '', feedback: '', score: null, scoreStale: false, withEdit: false, edit: '', busy: '', spent: 0, done: null };
const wz = { ...WZ_INIT };
const srcInfo = (name) => scriptSources.find((s) => s.name === name) || {};
function openWizard() {
  Object.assign(wz, WZ_INIT, { source: $('#s-source').value !== 'all' ? $('#s-source').value : scriptSources[0]?.name || '' });
  $('#wizard').classList.remove('hidden');
  renderWizard();
}
function closeWizard() {
  if (wz.script && !wz.done && !confirm('작성 중인 대본이 사라져요. 닫을까요?')) return;
  $('#wizard').classList.add('hidden');
}
const BUSY_TEXT = { research: '① 웹에서 사실 확인 중… (30~90초)', script: '② 대본 쓰는 중… (40~90초)', score: '③ 점수표로 채점 중… (20~40초)', revise: '수정 중… (40~90초)', topics: '과거 성적 분석 중… (20~40초)', edit: '편집 칸 만드는 중… (20~60초)', notion: '노션에 추가하는 중…' };
function scoreHTML(sc) {
  const p = sc.prediction, failed = sc.gates.filter((g) => !g.pass);
  return `<div class="sc">
    <div class="sc-top">
      <div class="sc-total"><b>${sc.total}</b><span>/100</span><em class="g-${sc.grade}">${sc.grade}</em></div>
      <div class="sc-mean">${esc(sc.grade_meaning)}${sc.status === 'revise' ? `<br><span class="warn">필수 조건 ${failed.length}개 미통과 → 59점으로 제한됨 (항목 합계 ${sc.raw_total}점)</span>` : ''}</div>
      <div class="sc-pred"><label>기준 문서 점검 점수</label><small>규칙을 지켰는지 보는 점수예요.<br>조회수 예측이 아니에요.</small></div>
    </div>
    ${failed.length ? `<div class="sc-gates"><b>통과 못 한 필수 조건</b>${failed.map((g) => `<div>✗ ${esc(g.check)}<small>${esc(g.evidence)}</small></div>`).join('')}</div>` : ''}
    <div class="sc-cats">${sc.categories.map((c) => `<div title="${esc(c.items.map((i) => `${i.id} ${i.score}/${i.max} ${i.question}`).join('\n'))}"><label>${esc(c.name)} ${c.score}/${c.max}</label><div class="bar"><i style="width:${(c.score / c.max) * 100}%"></i></div></div>`).join('')}</div>
    <div class="sc-weak"><b>가장 약한 항목</b>${sc.weakest.map((i) => `<div>${esc(i.question)} <em>${i.score}/${i.max}</em><small>${esc(i.evidence)}</small></div>`).join('')}</div>
    ${sc.fix_suggestions.length ? `<div class="sc-fix"><b>이렇게 고치면 점수가 올라요</b><ul>${sc.fix_suggestions.map((f) => `<li>${esc(f)}</li>`).join('')}</ul></div>` : ''}
    <p class="coach-foot">점수표 v${esc(sc.rubric_version)} · 이 점수가 높다고 조회수가 높다는 근거는 아직 없어요. 규칙 위반과 미확인 사실을 걸러내는 용도로 보세요.</p>
  </div>`;
}
// 왜 이렇게 썼나 / 이번에 시험하는 것 / 비슷한 과거 영상으로 본 예상 범위
function planHTML() {
  const d = wz.draft, p = wz.prediction;
  if (!d?.experiment) return '';
  return `<div class="wz-plan">
    <h4>잘된 영상에서 배워 그대로 쓴 것</h4><ul>${(d.why_this_way || []).map((w) => `<li>${esc(w.choice)}<small>근거: ${esc(w.evidence)}</small></li>`).join('')}</ul>
    <h4>이번 대본에서 시험하는 한 가지</h4>
    <div class="test"><b>${esc(d.experiment.hypothesis)}</b>
      <small>바꾼 것: ${esc(d.experiment.changed)}</small><small>그대로 둔 것: ${esc(d.experiment.kept)}</small><small>재는 것: ${esc(d.experiment.metric)} · 고른 이유: ${esc(d.experiment.why_worth_testing)}</small></div>
    <h4>예상 범위 (비슷한 과거 영상의 실제 7일 조회수)</h4>
    <div class="pred">${p ? `<b>${man(p.low)} ~ ${man(p.high)}</b> <span class="muted">· 가운데 ${man(p.mid)} · ${esc(p.basis)} ${p.n}개 기준 · 그중 최고 ${man(p.best)}</span>
      <small>예: ${p.examples.map((e) => `${esc(e.title)} (${man(e.v7)})`).join(' / ')}</small><small>과거 영상 4개 중 2개가 이 범위 안에 있었다는 뜻이에요. 이 대본이 어디에 떨어질지 맞히는 값은 아니에요.</small>` : '<span class="muted">7일 조회수가 있는 비슷한 영상이 5개 미만이라 범위를 내지 않아요.</span>'}</div>
    <small style="margin-top:8px">유형 ${esc(d.content_type || '-')} · 주제 ${esc(d.theme || '-')} · 훅 ${esc(d.hook_type || '-')}. 노션에 추가하면 이 가설과 예상 범위가 실험 장부에 고정되고, 영상이 올라간 7일 뒤에 결과가 채워져요.</small>
  </div>`;
}
function renderWizard() {
  const steps = ['소재 고르기', '대본 쓰기', '노션에 추가'];
  const head = `<div class="wz-head"><div class="wz-steps">${steps.map((t, i) => `<span class="${wz.step === i + 1 ? 'on' : wz.step > i + 1 ? 'past' : ''}">${i + 1}. ${t}</span>`).join('<i>›</i>')}</div><button class="link" id="wz-close">닫기 ✕</button></div>`;
  const foot = `<p class="coach-foot">${wz.spent ? `이번 작업에 쓴 AI 비용 약 ₩${num(wz.spent)} · ` : ''}${monthLine()}</p>`;
  const busyBar = wz.busy ? `<div class="wz-busy">${BUSY_TEXT[wz.busy] || '처리 중…'}</div>` : '';
  const info = srcInfo(wz.source);
  let body = '';
  if (wz.step === 1) {
    body = `
      <div class="field-grid">
        <div class="field"><label>채널</label><select id="wz-source">${scriptSources.map((s) => `<option ${s.name === wz.source ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></div>
        <div class="field"><label>원하는 방향 (선택)</label><input id="wz-direction" value="${esc(wz.direction)}" placeholder="예: 김연아 소재, 가성비 키보드"></div>
      </div>
      ${info.hasRubric === false ? `<p class="warn" style="font-size:12px">이 채널은 전용 기준 문서와 점수표가 아직 없어서, 공통 원칙과 기존 대본 말투만으로 써요.</p>` : ''}
      <button class="btn ghost" id="wz-suggest" ${wz.busy ? 'disabled' : ''}>${wz.topics ? '소재 다시 추천받기' : 'AI에게 소재 5개 추천받기'}</button>
      <span class="muted" style="font-size:12px;margin-left:8px">1회 약 ₩100~200</span>
      ${wz.topics ? `<div class="wz-topics">${wz.topics.map((t, i) => `
        <label class="wz-topic ${wz.topic === t.title ? 'sel' : ''}"><input type="radio" name="wz-topic" value="${i}" ${wz.topic === t.title ? 'checked' : ''}>
          <div><b>${esc(t.title)}</b> <span class="status-tag">${esc(t.content_type || '유형 없음')}</span> <span class="status-tag">${esc(t.target)} 목표</span>
            <div class="angle">${esc(t.angle)}</div><div class="why">근거${t.basis ? ` (${esc(t.basis)})` : ''}: ${esc(t.why)}</div>${t.reference ? `<div class="why">외부 참고: ${t.reference_url ? `<a href="${esc(t.reference_url)}" target="_blank" rel="noopener" onclick="event.stopPropagation()">${esc(t.reference)}</a>` : esc(t.reference)}${t.reference_note ? ` <span class="muted">· ${esc(t.reference_note)}</span>` : ''}</div>` : ''}${t.needs_facts ? `<div class="need">확인 필요: ${esc(t.needs_facts)}</div>` : ''}</div></label>`).join('')}</div>` : ''}
      <div class="field" style="margin-top:14px"><label>소재 (직접 써도 되고, 추천에서 골라도 돼요)</label><input id="wz-topic" value="${esc(wz.topic)}" placeholder="영상 소재나 제목"></div>
      <div class="field"><label>넣을 사실·자료 (선택) — 직접 조사한 내용, 써본 느낌, 꼭 넣을 문장</label><textarea id="wz-notes" rows="4" placeholder="여기 적은 내용은 확인된 사실로 보고 우선해서 써요.">${esc(wz.notes)}</textarea></div>
      <div class="wz-opts">
        <div class="field" style="margin:0"><label>품질 단계 (조사 + 대본 + 채점 1회 기준 비용)</label>
          <select id="wz-preset">${aiCfg.presets.map((p) => `<option value="${p.key}" ${p.key === aiCfg.preset ? 'selected' : ''}>${esc(p.label)} · ${esc(p.est)}</option>`).join('')}</select></div>
        <div><label class="chk"><input type="checkbox" id="wz-search" ${wz.search ? 'checked' : ''}> 웹 검색으로 사실 확인 (권장)</label><br>
          <label class="chk"><input type="checkbox" id="wz-autoscore" ${aiCfg.autoScore ? 'checked' : ''} ${info.hasRubric === false ? 'disabled' : ''}> 대본이 나오면 바로 채점</label></div>
      </div>
      <p class="muted" style="font-size:12px;margin:6px 0 0">꼼꼼하게: 전 단계를 가장 좋은 모델로, 대본은 가장 깊게 생각. 균형: 조사와 대본은 가장 좋은 모델(생각은 한 단계 얕게), 채점만 한 단계 아래 모델. 가볍게: 전부 한 단계 아래 모델에 검색 6회.</p>
      ${busyBar}
      <div class="modal-actions"><span class="muted" style="font-size:12px;margin-right:auto">검색을 끄면 약 ₩250~400, 채점을 끄면 약 ₩120~240 덜 들어요</span><button class="btn" id="wz-next" ${wz.busy ? 'disabled' : ''}>다음: 대본 생성 →</button></div>`;
  } else if (wz.step === 2) {
    const d = wz.draft;
    body = `
      <div class="field"><label>제목${d?.content_type ? ` · 유형: ${esc(d.content_type)}` : ''} · <span id="wz-tlen"></span></label><input id="wz-title" value="${esc(wz.title)}"></div>
      ${d ? `<div class="wz-hooks"><label>첫 문장 후보 (누르면 대본 첫 문장을 바꿔요)</label>${d.hooks.map((h, i) => `<button type="button" class="wz-hook" data-hook="${i}"><span class="score">${h.score}점</span><span><b>${esc(h.text)}</b><small>${esc(h.kind)} · ${esc(h.why)}</small></span></button>`).join('')}</div>` : ''}
      <div class="field"><label>대본 (직접 고쳐도 돼요) · <span id="wz-len"></span></label><textarea id="wz-script" rows="15">${esc(wz.script)}</textarea></div>
      ${planHTML()}
      ${d?.check_before_use?.length ? `<div class="wz-check"><b>업로드 전 확인 필요</b><ul>${d.check_before_use.map((c) => `<li>${esc(c)}</li>`).join('')}</ul></div>` : ''}
      ${wz.score ? (wz.scoreStale ? `<div class="wz-busy" style="background:var(--bg)">대본이 바뀌었어요. 아래 점수는 이전 대본 기준이에요.</div>` : '') + scoreHTML(wz.score) : info.hasRubric ? `<p class="muted" style="font-size:12px">아직 채점하지 않았어요.</p>` : ''}
      ${d ? `<details class="wz-det"><summary>사실 근거 ${d.facts_used.length}개 · 댓글 반박 예상 ${d.comment_risks.length}개 · 구조 대조 · 읽은 참고 대본 ${wz.references.length}개</summary>
        <h4>대본에 쓴 사실과 근거</h4><ul>${d.facts_used.map((f) => `<li>${esc(f.claim)} <small class="${/미확인/.test(f.basis) ? 'warn' : 'muted'}">— ${/^https?:/.test(f.basis) ? `<a href="${esc(f.basis)}" target="_blank" rel="noopener">출처</a>` : esc(f.basis)}</small></li>`).join('')}</ul>
        ${d.comment_risks.length ? `<h4>댓글에서 반박당할 수 있는 지점</h4><ul>${d.comment_risks.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}
        <h4>채널 대본 구조와 대조</h4><ul>${d.benchmark_check.map((b) => `<li><b>${esc(b.step)}</b>: ${esc(b.line)}</li>`).join('')}</ul>
        <h4>쓰기 전에 읽은 참고 대본</h4><ul>${wz.references.map((r) => `<li>${esc(r.title)} <small class="muted">(${esc(r.why)})</small></li>`).join('')}</ul>
        ${wz.research ? `<h4>사실 조사 결과</h4><div class="wz-research">${esc(wz.research)}</div>` : ''}
      </details>` : ''}
      <div class="field"><label>AI에게 수정 요청 (선택)</label><div style="display:flex;gap:8px"><input id="wz-feedback" style="flex:1" value="${esc(wz.feedback)}" placeholder="예: 중간 부분 더 짧게, 마지막에 반전 추가"><button class="btn ghost" id="wz-revise" ${wz.busy ? 'disabled' : ''}>수정 요청</button></div></div>
      ${busyBar}
      <div class="modal-actions"><button class="btn ghost" id="wz-back" ${wz.busy ? 'disabled' : ''}>← 소재 다시</button>${info.hasRubric ? `<button class="btn ghost" id="wz-rescore" ${wz.busy ? 'disabled' : ''}>${wz.score ? '다시 채점' : '채점하기'} (약 ₩150)</button>` : ''}<button class="btn" id="wz-next" ${wz.busy ? 'disabled' : ''}>다음: 노션에 추가 →</button></div>`;
  } else {
    const long = info.format === 'long';
    body = wz.done
      ? `<div class="wz-done">✅ 노션 <b>${esc(wz.source)}</b>에 추가했어요.<br><a href="${wz.done.url}" target="_blank" rel="noopener">노션에서 열기 ↗</a>${wz.draft?.experiment ? `<br><small class="muted">이번 가설${wz.prediction ? `과 예상 범위 ${man(wz.prediction.low)}~${man(wz.prediction.high)}` : ''}을 실험 장부에 고정했어요. 영상이 올라가고 7일 뒤 "조회수 분석" 탭에서 결과를 볼 수 있어요.</small>` : ''}</div>
         <div class="modal-actions"><button class="btn ghost" id="wz-again">새 대본 하나 더</button><button class="btn" id="wz-finish">닫기</button></div>`
      : `<p>노션 <b>${esc(wz.source)}</b> 대본 목록에 새 페이지를 만들어요. 여기서 버튼을 눌러야만 노션에 들어가요.</p>
         <div class="wz-preview"><b>${esc(wz.title)}</b>\n\n1. 대본\n${esc(wz.script)}${wz.withEdit && wz.edit ? `\n\n2. 편집\n${esc(wz.edit)}` : ''}</div>
         <label class="chk" style="margin:12px 0 6px"><input type="checkbox" id="wz-withedit" ${wz.withEdit ? 'checked' : ''}> "2. 편집" 칸도 같이 넣기 <span class="muted">(끄면 "1. 대본"만 넣고, 대본을 고친 뒤 편집 칸을 만들 수 있어요)</span></label>
         ${wz.withEdit ? (long
            ? `<p class="muted" style="font-size:12px">롱폼은 대본을 그대로 복사해서 편집 칸에 넣어요.</p>`
            : `<div class="field"><div style="display:flex;gap:8px;align-items:center;margin-bottom:6px"><button class="btn ghost sm" id="wz-mkedit" ${wz.busy ? 'disabled' : ''}>${wz.edit ? '편집 칸 다시 만들기' : 'AI로 편집 칸 만들기'} (약 ₩100~200)</button><span class="muted" style="font-size:12px">대본을 2~4어절로 끊고 장면 메모를 붙여요. 소스 영상 줄은 비워둬요.</span></div><textarea id="wz-edit" rows="8" placeholder="직접 써도 돼요">${esc(wz.edit)}</textarea></div>`) : ''}
         ${busyBar}
         <div class="modal-actions"><button class="btn ghost" id="wz-back" ${wz.busy ? 'disabled' : ''}>← 대본 수정</button><button class="btn" id="wz-save" ${wz.busy ? 'disabled' : ''}>노션에 추가</button></div>`;
  }
  $('#wizard-box').innerHTML = head + body + foot;
  bindWizard();
}
function readWizardInputs() {
  const el = (id) => document.getElementById(id);
  if (wz.step === 1 && el('wz-source')) { wz.source = el('wz-source').value; wz.direction = el('wz-direction').value.trim(); wz.topic = el('wz-topic').value.trim(); wz.notes = el('wz-notes').value.trim(); wz.search = el('wz-search').checked;
    const next = { preset: el('wz-preset').value, autoScore: el('wz-autoscore').checked };
    if (next.preset !== aiCfg.preset || next.autoScore !== aiCfg.autoScore) { Object.assign(aiCfg, next); api('/api/ai/config', { method: 'POST', body: JSON.stringify(next) }).catch((e) => console.warn(e)); }
  }
  if (wz.step === 2 && el('wz-script')) {
    const before = wz.script;
    wz.title = el('wz-title').value.trim(); wz.script = el('wz-script').value; wz.feedback = el('wz-feedback').value.trim();
    if (wz.score && before !== wz.script) wz.scoreStale = true;
  }
  if (wz.step === 3 && el('wz-withedit')) { wz.withEdit = el('wz-withedit').checked; if (el('wz-edit')) wz.edit = el('wz-edit').value; }
}
async function wizardAI(kind, path, payload) {
  wz.busy = kind; renderWizard();
  try {
    const out = await api(path, { method: 'POST', body: JSON.stringify(payload) });
    aiMonth = out.month; wz.spent += out.cost?.krw || 0;
    return out;
  } catch (e) { alert(`${BUSY_TEXT[kind] ? BUSY_TEXT[kind].replace(/…[\s\S]*/, '') : '작업'} 실패: ${e.message}`); return null; }
  finally { wz.busy = ''; }
}
const setDraft = (out) => { wz.prediction = out.prediction ?? null; wz.typicalAvgViewPct = out.channel_typical_avg_view_pct ?? null; const d = out.data; wz.draft = { ...d, currentHook: d.hooks[0]?.text }; wz.references = out.references || wz.references; wz.title = d.title; wz.script = d.script; };
const scriptPayload = () => ({ preset: aiCfg.preset, source: wz.source, topic: wz.topic, angle: wz.angle, contentType: wz.contentType, notes: wz.notes, research: wz.research });
async function runScore() {
  const out = await wizardAI('score', '/api/gen/score', { preset: aiCfg.preset, topic: wz.topic, source: wz.source, title: wz.title, script: wz.script, contentType: wz.draft?.content_type, facts: wz.draft?.facts_used, benchmarkCheck: wz.draft?.benchmark_check, references: wz.references, research: wz.research, checkBeforeUse: wz.draft?.check_before_use, commentRisks: wz.draft?.comment_risks });
  if (out) { wz.score = out.data; wz.scoreStale = false; }
}
function bindWizard() {
  const on = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
  on('wz-close', closeWizard);
  on('wz-finish', () => { $('#wizard').classList.add('hidden'); loadScripts(); });
  on('wz-again', openWizard);
  on('wz-back', () => { readWizardInputs(); wz.step--; renderWizard(); });
  const srcSel = document.getElementById('wz-source');
  if (srcSel) srcSel.onchange = () => { readWizardInputs(); wz.topics = null; renderWizard(); };
  on('wz-suggest', async () => {
    readWizardInputs();
    if (!withinBudget(150)) return;
    const out = await wizardAI('topics', '/api/gen/topics', { preset: aiCfg.preset, source: wz.source, direction: wz.direction });
    if (out) wz.topics = out.data.topics;
    renderWizard();
  });
  document.querySelectorAll('[name=wz-topic]').forEach((r) => (r.onchange = () => {
    readWizardInputs();
    const t = wz.topics[Number(r.value)];
    wz.topic = t.title; wz.angle = t.angle; wz.contentType = t.content_type;
    renderWizard();
  }));
  const script = document.getElementById('wz-script');
  if (script) { const upd = () => ($('#wz-len').textContent = `${script.value.replace(/\s/g, '').length}자`); script.oninput = upd; upd(); }
  const title = document.getElementById('wz-title');
  if (title && $('#wz-tlen')) { const upd = () => ($('#wz-tlen').textContent = `${title.value.length}자`); title.oninput = upd; upd(); }
  const withEdit = document.getElementById('wz-withedit');
  if (withEdit) withEdit.onchange = () => { readWizardInputs(); if (wz.withEdit && srcInfo(wz.source).format === 'long') wz.edit = wz.script; renderWizard(); };
  document.querySelectorAll('.wz-hook').forEach((b) => (b.onclick = () => {
    readWizardInputs();
    const cur = wz.draft.currentHook, next = wz.draft.hooks[Number(b.dataset.hook)].text;
    if (cur && wz.script.includes(cur)) wz.script = wz.script.replace(cur, next);
    else alert('대본에서 원래 첫 문장을 찾지 못했어요. 직접 바꿔 주세요:\n\n' + next);
    wz.draft.currentHook = next; if (wz.score) wz.scoreStale = true;
    renderWizard();
  }));
  on('wz-revise', async () => {
    readWizardInputs();
    if (!wz.feedback) return alert('어떻게 고칠지 적어주세요');
    if (!withinBudget(250)) return;
    const out = await wizardAI('revise', '/api/gen/script', { ...scriptPayload(), previous: wz.script, feedback: wz.feedback });
    if (out) { setDraft(out); wz.feedback = ''; if (wz.score) wz.scoreStale = true; }
    renderWizard();
  });
  on('wz-rescore', async () => { readWizardInputs(); if (!wz.title || !wz.script.trim()) return alert('제목과 대본을 채워주세요'); if (!withinBudget(150)) return; await runScore(); renderWizard(); });
  on('wz-mkedit', async () => {
    readWizardInputs();
    if (!withinBudget(150)) return;
    const out = await wizardAI('edit', '/api/gen/edit', { preset: aiCfg.preset, source: wz.source, script: wz.script });
    if (out) wz.edit = out.data.edit;
    renderWizard();
  });
  on('wz-save', async () => {
    readWizardInputs();
    wz.busy = 'notion'; renderWizard();
    try { wz.done = await api('/api/gen/notion', { method: 'POST', body: JSON.stringify({ source: wz.source, title: wz.title, script: wz.script, edit: wz.withEdit ? wz.edit : '', score: wz.score && !wz.scoreStale ? wz.score : null, experiment: wz.draft?.experiment || null, prediction: wz.prediction, channelTypicalAvgViewPct: wz.typicalAvgViewPct, tags: wz.draft ? { content_type: wz.draft.content_type, hook_type: wz.draft.hook_type, theme: wz.draft.theme, subject: wz.topic } : null }) }); }
    catch (e) { alert('노션 추가 실패: ' + e.message); }
    wz.busy = ''; renderWizard();
  });
  on('wz-next', async () => {
    readWizardInputs();
    if (wz.step === 1) {
      if (!wz.topic) return alert('소재를 입력하거나 추천에서 골라주세요');
      const picked = wz.topics?.find((t) => t.title === wz.topic);
      if (!picked) { wz.angle = ''; wz.contentType = ''; }
      if (!withinBudget({ thorough: 1000, balanced: 700, light: 450 }[aiCfg.preset] - (wz.search ? 0 : 300))) return;
      wz.research = '';
      if (wz.search) {
        const r = await wizardAI('research', '/api/gen/research', { preset: aiCfg.preset, source: wz.source, topic: wz.topic, angle: wz.angle, notes: wz.notes });
        if (!r) { renderWizard(); return; }
        wz.research = r.data;
      }
      const out = await wizardAI('script', '/api/gen/script', scriptPayload());
      if (!out) { renderWizard(); return; }
      setDraft(out); wz.score = null; wz.step = 2;
      if (srcInfo(wz.source).hasRubric && aiCfg.autoScore) await runScore();
    } else if (wz.step === 2) {
      if (!wz.title || !wz.script.trim()) return alert('제목과 대본을 채워주세요');
      wz.step = 3;
    }
    renderWizard();
  });
}

/* ---------- 이벤트 ---------- */
$('#scripts-body').addEventListener('click', (e) => { const tr = e.target.closest('tr[data-id]'); if (tr) openScript(tr.dataset.id); });
$('#d-close').onclick = () => { $('#drawer').classList.add('hidden'); openId = null; };
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#wizard').classList.contains('hidden')) { $('#drawer').classList.add('hidden'); openId = null; } });
['#s-source', '#s-sort', '#s-linked'].forEach((s) => $(s).addEventListener('change', renderScripts));
$('#s-search').addEventListener('input', renderScripts);
$('#btn-backup').onclick = startBackup;
$('#btn-scripts-reload').onclick = loadScripts;
$('#btn-new-script').onclick = () => (scriptSources.length ? openWizard() : alert('대본 목록을 먼저 불러와 주세요'));

// 콘텐츠 탭에 처음 들어갈 때 불러오기
function maybeLoadScripts() {
  if ((location.hash || '#revenue') === '#content' && scripts === null && serverStatus) loadScripts();
  renderNotionBar();
}
window.addEventListener('server-ready', maybeLoadScripts);
window.addEventListener('hashchange', maybeLoadScripts);
