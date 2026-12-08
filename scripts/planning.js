#!/usr/bin/env node
/* 기획 세션(Claude Code의 /service-plan)이 대시보드와 주고받는 통로.
 *   node scripts/planning.js material [채널이름]   → 그 채널의 댓글·성적·장부를 JSON으로 출력
 *   node scripts/planning.js list                  → 아이디어 장부 출력
 *   node scripts/planning.js save < 아이디어.json  → 장부에 기록(같은 제목이 있으면 고쳐 씀)
 * 주소는 기본이 운영 서버. 내 컴퓨터 서버를 쓰려면 DASH_URL=http://localhost:3000
 */
const fs = require('fs'), path = require('path');
const env = Object.fromEntries(fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').split('\n').map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)).filter(Boolean).map((m) => [m[1], m[2].replace(/^["']|["']$/g, '')]));
const BASE = process.env.DASH_URL || 'https://youtube-dashboard-nine-psi.vercel.app';
(async () => {
  const [cmd, arg] = process.argv.slice(2);
  const login = await fetch(BASE + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: env.DASHBOARD_PASSWORD }) });
  const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
  if (!login.ok || !cookie) throw new Error('대시보드 로그인 실패 (' + login.status + ')');
  const call = async (p, body) => { const r = await fetch(BASE + p, { method: body ? 'POST' : 'GET', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); const j = await r.json(); if (!r.ok) throw new Error(j.error || r.status); return j; };
  if (cmd === 'material') return console.log(JSON.stringify(await call('/api/planning/material' + (arg ? '?channel=' + encodeURIComponent(arg) : '')), null, 1));
  if (cmd === 'list') return console.log(JSON.stringify((await call('/api/ideas')).ideas, null, 1));
  if (cmd === 'save') { const b = JSON.parse(fs.readFileSync(0, 'utf8')); const out = await call('/api/ideas', { ...b, action: 'save' }); const i = out.ideas.find((x) => x.title === b.title); return console.log('장부에 기록함:', i ? `${i.title} [${i.scope} · ${i.status}]` : '(확인 필요)'); }
  console.log('사용법: material [채널] | list | save < 파일.json');
})().catch((e) => { console.error('실패:', e.message); process.exit(1); });
