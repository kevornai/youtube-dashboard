/* ===== 시청자·아이디어: 댓글에서 본 수요 + 서비스 아이디어 장부 (2단계 준비) =====
 * app.js 의 $, esc, num, api, serverStatus / content.js 의 man 사용. 숫자는 서버가 코드로 센 값, 묶음(질문·요청 등)은 AI 요약
 */
let auData = null, auIdeas = null, auBusy = '', auMsg = '';
const auList = (title, hint, items, row) => `<div class="card"><div class="card-head"><div><h2>${title}</h2><span class="muted" style="font-size:12px">${hint}</span></div></div>
  ${items?.length ? items.map(row).join('') : '<p class="muted" style="margin:0">해당하는 댓글이 아직 없어요.</p>'}</div>`;
const auItem = (head, n, ex, sub) => `<div class="exp"><div class="exp-head"><b>${esc(head)}</b>${n ? ` <span class="status-tag">약 ${n}건</span>` : ''}${sub ? ` <span class="muted" style="font-size:12px">${esc(sub)}</span>` : ''}</div><div class="muted">“${esc(ex || '')}”</div></div>`;

function audienceKeyHTML() {
  return `<div class="card"><div class="card-head"><h2>시작하려면: 유튜브 API 키 1개</h2></div>
    <p style="margin:0 0 10px;line-height:1.7">댓글은 지금의 채널 연결 권한으로는 읽을 수 없어요. 권한을 더 넓히는 대신, 공개된 정보만 읽는 "API 키"를 써요. 무료이고 한 번만 하면 돼요.</p>
    <ol style="margin:0 0 12px;padding-left:20px;line-height:1.9">
      <li><a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener">구글 클라우드 › 사용자 인증 정보</a>를 열어요 (채널 연결 때 쓴 그 프로젝트).</li>
      <li>위쪽 <b>+ 사용자 인증 정보 만들기 › API 키</b>를 눌러요.</li>
      <li>만들어진 키(AIza로 시작)를 복사해서 아래에 붙여 넣어요.</li>
    </ol>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><input id="au-key" type="password" placeholder="AIza…" style="flex:1;min-width:220px" autocomplete="off"><button class="btn" id="au-key-save">저장</button></div>
    <p class="muted" style="font-size:12px;margin:10px 0 0">키는 서버에만 저장되고 화면에 다시 표시되지 않아요.</p></div>`;
}

function ideasHTML() {
  const v = auIdeas; if (!v) return '';
  const live = v.ideas.filter((i) => i.status !== '버림'), dead = v.ideas.length - live.length;
  const card = (i) => `<div class="exp"><div class="exp-head"><b>${esc(i.title)}</b> <span class="status-tag ${i.scope === '시장 전체' ? 'done' : ''}">${esc(i.scope)}</span> <span class="status-tag">${esc(i.status)}</span> <span class="muted" style="font-size:12px">${esc(i.by)} · ${i.at.slice(0, 10)}${i.channel ? ' · ' + esc(i.channel) : ''}</span></div>
    ${i.problem ? `<div><span class="lbl">문제</span>${esc(i.problem)}</div>` : ''}${i.what ? `<div><span class="lbl">하는 일</span>${esc(i.what)}</div>` : ''}
    ${i.evidence ? `<div><span class="lbl">근거</span>${esc(i.evidence)}</div>` : ''}${i.money ? `<div><span class="lbl">수익</span>${esc(i.money)}</div>` : ''}
    ${i.first_test ? `<div><span class="lbl">먼저 확인</span>${esc(i.first_test)}</div>` : ''}${i.pass_rule ? `<div><span class="lbl">통과 기준</span>${esc(i.pass_rule)}</div>` : ''}${i.risk ? `<div><span class="lbl">걸림돌</span>${esc(i.risk)}</div>` : ''}
    ${i.plan ? `<details style="margin-top:6px"><summary class="muted" style="cursor:pointer;font-size:12px">기획 내용 보기</summary><div style="white-space:pre-wrap;line-height:1.7;margin-top:6px">${esc(i.plan)}</div></details>` : ''}
    <div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap">${(v.stages || []).filter((s) => s !== i.status).map((s) => `<button class="btn ghost sm" data-idea="${i.id}" data-status="${s}">${s}</button>`).join('')}</div></div>`;
  return `<div class="card"><div class="card-head"><div><h2>서비스 아이디어 장부</h2><span class="muted" style="font-size:12px">먼저 해 볼 채널: <b>${esc(v.target?.title || '-')}</b>. "내 채널용"은 그 시청자가 바로 쓸 것, "시장 전체"는 채널과 무관하게 도전해 볼 만한 것이에요.</span></div>
      <div class="head-actions"><select id="au-target">${v.channels.map((c) => `<option value="${c.channelId}" ${c.channelId === v.target?.channelId ? 'selected' : ''}>${esc(c.title)}</option>`).join('')}</select>
      <button class="btn ghost" id="au-add">떠오른 것 적어 두기</button></div></div>
    <p class="muted" style="font-size:12px;line-height:1.7;margin:0 0 6px">여기는 기록하는 곳이에요. 기획은 Claude Code에서 <b>/service-plan ${esc(v.target?.title || '')}</b> 로 해요. 댓글과 채널 성적을 읽고, 후보를 넓게 낸 뒤, 질문 공세로 하나로 좁히고, 만들기 전에 수요를 확인할 방법까지 정해요. 결과가 이 장부에 남아요. 단계: 후보 → 기획 중 → 검증 중 → 만드는 중</p>
    ${live.length ? live.map(card).join('') : '<p class="muted" style="margin:0">아직 기록이 없어요.</p>'}
    ${dead ? `<p class="muted" style="font-size:12px;margin:10px 0 0">버린 아이디어 ${dead}개는 숨겼어요. 같은 것을 다시 내지 않도록 기록은 남아 있어요.</p>` : ''}</div>`;
}

function renderAudience() {
  const el = $('#audience-body');
  if (!serverStatus?.supabase?.configured) { el.innerHTML = `<div class="card"><span class="warn">이 화면은 Supabase 연결이 필요합니다.</span></div>`; return; }
  if (!auData) { el.innerHTML = `<div class="card muted">불러오는 중…</div>`; return; }
  const a = auData, d = a.digest;
  if (!a.has_key) { el.innerHTML = audienceKeyHTML() + ideasHTML(); bindAudience(); return; }
  const hot = [...(a.videos || [])].filter((v) => v.threads >= 3).sort((x, y) => y.per_1k_views - x.per_1k_views).slice(0, 10);
  el.innerHTML = `
    ${auMsg ? `<div class="connect-bar"><span>${esc(auMsg)}</span></div>` : ''}
    <div class="kpis">
      <div class="kpi"><div class="kpi-label">읽은 댓글</div><div class="kpi-value">${num(a.total_comments || 0)}</div><div class="kpi-sub">영상 ${a.collected_videos || 0}개 · ${a.last_collected ? a.last_collected.slice(0, 10) + ' 수집' : '아직 수집 전'}</div></div>
      <div class="kpi"><div class="kpi-label">조회 1천 회당 댓글 (보통)</div><div class="kpi-value">${a.typical_per_1k_views ?? '-'}</div><div class="kpi-sub">반응의 크기</div></div>
      <div class="kpi"><div class="kpi-label">댓글 1개당 답글 (보통)</div><div class="kpi-value">${a.typical_replies_per_comment ?? '-'}</div><div class="kpi-sub">대화·논쟁의 크기</div></div>
      <div class="kpi"><div class="kpi-label">질문인 댓글 (보통)</div><div class="kpi-value">${a.question_share == null ? '-' : Math.round(a.question_share * 100) + '%'}</div><div class="kpi-sub">물어보는 시청자의 비율</div></div>
    </div>
    ${!a.total_comments ? `<div class="card"><p style="margin:0">아직 모은 댓글이 없어요. 위의 "댓글 지금 수집"을 눌러 주세요. 그 뒤로는 매일 아침 자동으로 모아요.</p></div>` : ''}
    ${d ? `<div class="card"><div class="card-head"><h2>댓글창 분위기</h2><span class="muted" style="font-size:12px">${d.at.slice(0, 10)} · 댓글 ${d.read}개를 읽고 AI가 묶음</span></div><p style="margin:0;line-height:1.7">${esc(d.mood)}</p></div>
      ${auList('시청자가 묻는 것', '다음 영상 소재이자, 서비스로 답할 수 있는 수요', d.questions, (q) => auItem(q.ask, q.count, q.example, q.video))}
      ${auList('만들어 달라는 것', '직접 요청한 것', d.requests, (q) => auItem(q.want, q.count, q.example))}
      ${auList('시청자 본인의 고민', '영상에 대한 불만이 아니라 시청자가 겪는 문제. 서비스 아이디어의 재료', d.pains, (q) => auItem(q.pain, q.count, q.example))}
      ${auList('의견이 갈린 지점', '나쁜 신호가 아니에요. 반응이 붙은 곳을 사실대로만 적어요', d.debates, (q) => auItem(q.point, 0, q.example, `${q.kind} · ${q.video}`))}
      ${auList('확인해 볼 지적', '사실이 틀렸다는 지적과 반복되는 제작 결함만. 지적이 맞는지는 직접 확인이 필요해요', d.corrections, (q) => auItem(q.claim, 0, q.example, q.video))}` : ''}
    ${hot.length ? `<div class="card"><div class="card-head"><div><h2>댓글 반응이 컸던 영상</h2><span class="muted" style="font-size:12px">조회수에 비해 댓글이 많이 달린 순. "평소 대비"는 조회수가 채널 보통의 몇 배인지예요.</span></div></div>
      <div class="table-wrap"><table><thead><tr><th>영상</th><th class="r">조회수</th><th class="r">평소 대비</th><th class="r">댓글</th><th class="r">1천 회당</th><th class="r">댓글당 답글</th><th>가장 반응 큰 댓글</th></tr></thead><tbody>
      ${hot.map((v) => `<tr><td class="title" style="min-width:160px"><a href="https://youtu.be/${v.id}" target="_blank" rel="noopener">${esc(v.title)}</a></td><td class="r">${man(v.views)}</td><td class="r">${v.vs_typical_views == null ? '-' : v.vs_typical_views.toFixed(2) + '배'}</td><td class="r">${v.comments}${v.capped ? '+' : ''}</td><td class="r">${v.per_1k_views}</td><td class="r">${v.replies_per_comment ?? '-'}</td><td class="title" style="font-weight:400;min-width:200px">${v.top[0] ? esc(v.top[0].text.slice(0, 70)) : '-'}</td></tr>`).join('')}
      </tbody></table></div></div>` : ''}
    ${ideasHTML()}
    <p class="muted" style="font-size:12px;line-height:1.7">읽는 법: 영상마다 반응이 큰 댓글 최대 100개를 읽어요(그보다 많으면 "+"). 댓글 작성자의 이름은 저장하지 않아요. 질문·요청 묶음은 AI가 만든 것이라 일부 틀릴 수 있고, 한두 명의 말이 크게 보일 수 있으니 "약 몇 건"을 같이 보세요.</p>`;
  bindAudience();
}

function bindAudience() {
  const on = (id, fn) => { const b = document.getElementById(id); if (b) b.onclick = fn; };
  on('au-key-save', async () => {
    try { await api('/api/comments/key', { method: 'POST', body: JSON.stringify({ key: $('#au-key').value }) }); auMsg = '키를 저장했어요. 댓글을 모으는 중…'; await loadAudience(); collectComments(); }
    catch (e) { alert(e.message); }
  });
  on('au-add', async () => {
    const title = prompt('아이디어를 한 줄로 적어 주세요'); if (!title) return;
    const market = confirm('채널과 무관하게 시장 전체를 보고 낸 아이디어인가요?\n\n확인 = 시장 전체 / 취소 = 내 채널용');
    auIdeas = await api('/api/ideas', { method: 'POST', body: JSON.stringify({ action: 'add', title, scope: market ? '시장 전체' : '내 채널용', channel: market ? null : auIdeas?.target?.title }) }); renderAudience();
  });
  const t = document.getElementById('au-target');
  if (t) t.onchange = async () => { auIdeas = await api('/api/ideas', { method: 'POST', body: JSON.stringify({ action: 'target', channelId: t.value }) }); renderAudience(); };
  document.querySelectorAll('[data-idea]').forEach((b) => (b.onclick = async () => { auIdeas = await api('/api/ideas', { method: 'POST', body: JSON.stringify({ action: 'status', id: b.dataset.idea, status: b.dataset.status }) }); renderAudience(); }));
}

async function collectComments() {
  if (auBusy) return; auBusy = 'collect'; $('#au-collect').textContent = '모으는 중…';
  try {
    for (let i = 0; i < 6; i++) { const r = await api('/api/comments/collect', { method: 'POST' }); auMsg = r.errors?.length ? '일부 실패: ' + r.errors[0] : `댓글을 모았어요${r.pending ? ' (계속 받는 중)' : ''}.`; if (!r.pending) break; }
  } catch (e) { auMsg = '수집 실패: ' + e.message; }
  auBusy = ''; $('#au-collect').textContent = '댓글 지금 수집'; loadAudience();
}

async function loadAudience() {
  if (!serverStatus?.supabase?.configured) { renderAudience(); return; }
  const sel = $('#au-channel'), cur = sel.value;
  try {
    [auData, auIdeas] = await Promise.all([api('/api/comments' + (cur ? '?channel=' + encodeURIComponent(cur) : '')), api('/api/ideas')]);
    if (!cur && auIdeas.target && auData.channel?.channelId !== auIdeas.target.channelId) auData = await api('/api/comments?channel=' + encodeURIComponent(auIdeas.target.channelId));
    sel.innerHTML = (auData.channels || []).map((c) => `<option value="${c.channelId}" ${c.channelId === auData.channel?.channelId ? 'selected' : ''}>${esc(c.title)}</option>`).join('');
  } catch (e) { $('#audience-body').innerHTML = `<div class="card"><span class="warn">불러오기 실패: ${esc(e.message)}</span></div>`; return; }
  renderAudience();
}

$('#au-channel').addEventListener('change', () => { auMsg = ''; loadAudience(); });
$('#au-collect').onclick = collectComments;
function maybeLoadAudience() { if (location.hash === '#audience' && serverStatus) loadAudience(); }
window.addEventListener('server-ready', maybeLoadAudience);
window.addEventListener('hashchange', maybeLoadAudience);
