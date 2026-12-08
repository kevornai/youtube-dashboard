#!/usr/bin/env node
/* 편집 초안 만들기: 노션 페이지(1. 대본 / 2. 편집) → 내레이션 + 컷 조각 + 프리미어 시퀀스
 *
 *   node scripts/edit-draft.js <노션 페이지 id 또는 주소> [--no-tts] [--no-video] [--out 폴더]
 *
 * 하는 일
 *  1) 편집 칸을 읽어 "컷"으로 나눔: (장면 메모) / 자막 조각들 / **소스 영상 + 분초**
 *  2) 타입캐스트 API로 내레이션 생성(글자별 시간표 포함) → 무음 구간을 정해진 값으로 줄임 → 자막 조각마다 시작·끝 시각 계산
 *  3) 소스 영상에서 컷 길이만큼(앞뒤 여유 포함) 조각을 받아 둠
 *  4) 프리미어에서 여는 시퀀스 파일(.xml) + 자막 파일(.srt) + 컷 목록(.md) 작성
 * 결과는 "초안"임. 정확한 시작점·확대·자막 디자인은 프리미어에서 손으로 맞춤.
 */
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
for (const l of fs.readFileSync(path.join(ROOT, '.env'), 'utf8').split('\n')) { const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, ''); }
const db = require(path.join(ROOT, 'lib/db.js'));

/* ---------- 채널별 설정 (채널이 늘면 여기에 추가) ---------- */
const ASSETS = (() => { const base = path.join(process.env.HOME, 'Desktop'); const d = fs.readdirSync(base).find((n) => n.normalize('NFC').startsWith('데스크탑 - ')); return path.join(base, d, '개인', '유튜브', '자동화'); })();
const PRESETS = {
  단축키: {
    // 김건. 속도 1.2는 API의 속도 값으로 그대로 줌(음높이는 건드리지 않음). 크기는 직접 만든 파일과 같은 -16 LUFS, 프리미어 클립은 +3dB
    voice: { voice_id: 'tc_61c2f7741330d213c238cba6', model: 'ssfm-v30', tempo: 1.2, lufs: -16, emotion: 'happy', intensity: 1.0, clipDb: 3 },
    silence: { thresholdDb: -33, minSec: 0.15, keepRatio: 0.15, maxSec: 0.15 }, // 골드웨이브 Silence Reduction "김건" 값
    bgm: { file: 'Back To The Future - Ofshane.mp3', db: -15 },
    fps: 60, width: 1080, height: 1920, tail: 0.4,
    frame: '투명 흰색 박스', videoScale: 93.4, // 흰 테두리 창(세로 509~1464)을 영상이 빈틈없이 채우는 크기
  },
};

const args = process.argv.slice(2), flag = (n) => args.includes(n), opt = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : null);
const sh = (cmd, a, o = {}) => execFileSync(cmd, a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64e6, ...o });
const xml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const norm = (s) => s.normalize('NFC').replace(/[^\p{L}\p{N}]/gu, '');
const safeName = (s) => s.normalize('NFC').replace(/[\/\\:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);

/* ---------- 1) 편집 칸 읽기 ---------- */
function parseTimes(s) { // "8분 45초", "16초", "2분 / 5분 54초" → [초, …]
  const out = [];
  for (const m of s.matchAll(/(?:(\d+)\s*분)?\s*(?:(\d+)\s*초)?/g)) { if (m[1] == null && m[2] == null) continue; out.push(Number(m[1] || 0) * 60 + Number(m[2] || 0)); }
  return out;
}
function parseSource(line) { // 굵은 줄 하나 → { url | title, times[] } 또는 메모
  const t = line.replace(/\*\*/g, '').trim();
  const url = t.match(/https?:\/\/\S+/)?.[0];
  if (url) {
    const u = new URL(url), id = u.searchParams.get('v') || (u.hostname.includes('youtu.be') ? u.pathname.slice(1) : u.pathname.split('/').pop());
    const q = u.searchParams.get('t') || u.searchParams.get('start');
    const fromUrl = q ? [/^\d+$/.test(q) ? Number(q) : (Number(q.match(/(\d+)h/)?.[1] || 0) * 3600 + Number(q.match(/(\d+)m/)?.[1] || 0) * 60 + Number(q.match(/(\d+)s/)?.[1] || 0))] : [];
    const rest = parseTimes(t.replace(url, ''));
    return { id, title: null, times: rest.length ? rest : fromUrl, raw: t };
  }
  const tm = t.match(/(\d+\s*분(\s*\d+\s*초)?|\d+\s*초)/);
  if (!tm) return { note: t, raw: t }; // "메인 이미지", "베놈 조립 된 거" 같은 메모
  const title = t.slice(0, tm.index).trim();
  if (title.length < 4) return { note: t, raw: t };
  return { title, times: parseTimes(t.slice(tm.index).replace(/\+.*$/, '')), extra: /\+/.test(t) ? t.split('+').slice(1).join('+').trim() : null, raw: t };
}
function parseEdit(body) {
  const lines = body.split('\n'), start = lines.findIndex((l, i) => i > 0 && /^\s*\d+\.\s*편집\s*$/.test(l));
  if (start < 0) throw new Error('"편집" 칸을 찾지 못했어요');
  const cuts = []; let cur = null, memo = '';
  const open = () => { cur = { memo, chunks: [], sources: [] }; cuts.push(cur); memo = ''; };
  for (const raw of lines.slice(start + 1)) {
    const l = raw.trim(); if (!l) continue;
    if (/^\(.*\)$/.test(l)) { memo = l.slice(1, -1); cur = null; continue; }
    if (/^\*\*.*\*\*$/.test(l)) { if (!cur) open(); cur.sources.push(parseSource(l)); continue; }
    if (!cur || cur.sources.length) open(); // 소스가 붙은 뒤 자막이 또 나오면 새 컷
    cur.chunks.push(l);
  }
  return cuts.filter((c) => c.chunks.length);
}

/* ---------- 2) 내레이션 ---------- */
async function tts(text, v) {
  const r = await fetch('https://api.typecast.ai/v1/text-to-speech/with-timestamps?granularity=char', {
    method: 'POST', headers: { 'X-API-KEY': process.env.TYPECAST_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ voice_id: v.voice_id, model: v.model, text, language: 'kor', prompt: { emotion_type: 'preset', emotion_preset: v.emotion, emotion_intensity: v.intensity }, output: { audio_tempo: v.tempo, audio_format: 'wav', ...(v.lufs ? { target_lufs: v.lufs } : {}) } }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`타입캐스트 오류 (${r.status}): ${j.message || JSON.stringify(j).slice(0, 200)}`);
  let wav = Buffer.from(j.audio, 'base64'), chars = j.characters;
  if (v.speed && v.speed !== 1) { // 빨리 감기(음높이도 같이 올라감) + 시간표도 같은 비율로 당김
    const rate = readWav(wav).rate, a = path.join(require('os').tmpdir(), 'tc-' + process.pid + '-a.wav'), b = a.replace('-a.wav', '-b.wav');
    fs.writeFileSync(a, wav); sh('ffmpeg', ['-v', 'error', '-y', '-i', a, '-af', 'asetrate=' + Math.round(rate * v.speed) + ',aresample=' + rate, '-c:a', 'pcm_s16le', b]);
    wav = fs.readFileSync(b); fs.rmSync(a); fs.rmSync(b); chars = chars.map((c) => ({ ...c, start: c.start / v.speed, end: c.end / v.speed }));
  }
  return { wav, chars, duration: j.audio_duration / (v.speed || 1) };
}
function readWav(buf) {
  let p = 12, fmt, data;
  while (p + 8 <= buf.length) { const id = buf.toString('ascii', p, p + 4), size = buf.readUInt32LE(p + 4); if (id === 'fmt ') fmt = { ch: buf.readUInt16LE(p + 10), rate: buf.readUInt32LE(p + 12), bits: buf.readUInt16LE(p + 22) }; if (id === 'data') { data = buf.subarray(p + 8, Math.min(buf.length, p + 8 + size)); break; } p += 8 + size + (size % 2); }
  if (!fmt || !data || fmt.bits !== 16) throw new Error('지원하지 않는 음성 형식');
  const n = Math.floor(data.length / 2 / fmt.ch), s = new Int16Array(n);
  for (let i = 0; i < n; i++) s[i] = data.readInt16LE(i * 2 * fmt.ch);
  return { rate: fmt.rate, samples: s };
}
function writeWav(file, samples, rate) {
  const b = Buffer.alloc(44 + samples.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + samples.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) b.writeInt16LE(samples[i], 44 + i * 2);
  fs.writeFileSync(file, b);
}
// 무음 줄이기: 기준보다 조용한 구간이 minSec 이상이면 그 길이의 keepRatio만 남김(최대 maxSec). 이음매는 5ms 겹쳐 붙임
function reduceSilence({ samples, rate }, o) {
  const thr = Math.pow(10, o.thresholdDb / 20) * 32768, minN = Math.round(o.minSec * rate), fade = Math.round(0.005 * rate);
  const keep = []; let pos = 0, i = 0; const N = samples.length;
  while (i < N) {
    if (Math.abs(samples[i]) >= thr) { i++; continue; }
    let j = i; while (j < N && Math.abs(samples[j]) < thr) j++;
    const len = j - i;
    if (len >= minN) { const k = Math.max(fade * 2, Math.round(Math.min(len * o.keepRatio, o.maxSec * rate))), a = Math.floor(k / 2); keep.push([pos, i + a]); pos = j - (k - a); }
    i = j;
  }
  keep.push([pos, N]);
  const out = new Int16Array(keep.reduce((t, [a, b]) => t + (b - a), 0)); let w = 0; const map = [];
  keep.forEach(([a, b], k) => {
    map.push({ src: a, dst: w, len: b - a });
    for (let x = a; x < b; x++) { let v = samples[x]; if (k > 0 && x - a < fade) v *= (x - a) / fade; if (k < keep.length - 1 && b - x <= fade) v *= (b - x) / fade; out[w++] = v; }
  });
  const remap = (t) => { const x = t * rate; for (let k = map.length - 1; k >= 0; k--) if (x >= map[k].src) return (map[k].dst + Math.min(x - map[k].src, map[k].len)) / rate; return 0; };
  return { samples: out, remap, removed: (N - out.length) / rate };
}
// 자막 조각마다 글자 시간표에서 시작·끝을 찾음 (글자·숫자만 비교)
function align(chunks, chars, remap) {
  const flat = []; for (const c of chars) for (const ch of norm(c.text)) flat.push({ ch, start: c.start, end: c.end });
  let p = 0; const out = [];
  for (const text of chunks) {
    const n = norm(text).length; if (!n) { out.push(null); continue; }
    const a = flat[Math.min(p, flat.length - 1)], b = flat[Math.min(p + n - 1, flat.length - 1)];
    out.push({ start: remap(a.start), end: remap(b.end) }); p += n;
  }
  return { times: out, matched: p === flat.length };
}

/* ---------- 3) 소스 영상: 원본을 통째로 받아 두고(채널 폴더의 "원본"에 보관, 다음에도 다시 씀) 시퀀스에는 필요한 구간만 올림 ---------- */
// 제목으로 영상 찾기. 유튜브가 제목을 번역해서 돌려주기도 해서, 글자가 그대로 겹치지 않으면 영문·숫자 낱말이 겹치는 것으로 추정함(추정은 표시)
function resolveTitle(title, cache) {
  if (cache[title]) return cache[title];
  const words = (x) => [...new Set((x.toLowerCase().match(/[a-z0-9]{2,}/g) || []))];
  const key = norm(title).toLowerCase(), kw = words(title);
  let best = null;
  for (const q of [title, kw.join(' ')].filter((x, i, arr) => x && arr.indexOf(x) === i)) {
    try {
      const rows = sh('yt-dlp', [`ytsearch8:${q}`, '--flat-playlist', '--print', '%(id)s\t%(title)s\t%(duration)s']).trim().split('\n').map((l) => l.split('\t'));
      for (const [id, t] of rows) {
        const k = norm(t || '').toLowerCase(), tw = words(t || '');
        let exact = 0; for (let n = Math.min(key.length, 40), min = Math.max(12, Math.ceil(key.length * 0.6)); n >= min && !exact; n--) if (k.includes(key.slice(-n)) || k.includes(key.slice(0, n))) exact = n;
        const shared = kw.filter((w) => tw.some((x) => x === w || (w.length >= 4 && (x.includes(w) || w.includes(x)) && x.length >= 4))).length;
        const score = exact ? 100 + exact : shared >= 2 && shared >= kw.length * 0.6 ? shared : 0;
        if (score && (!best || score > best.score)) best = { id, title: t, score, guess: !exact };
      }
    } catch (e) { /* 못 찾음으로 처리 */ }
    if (best && !best.guess) break;
  }
  return (cache[title] = best || { id: null, title, score: 0 });
}
function fetchSource(id, dir) {
  const file = path.join(dir, id + '.mp4');
  if (fs.existsSync(file)) return file;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      sh('yt-dlp', ['-q', '--no-warnings', '-f', 'bv*[vcodec^=avc1][height<=1080]+ba[ext=m4a]/b[ext=mp4]/bv*[height<=1080]+ba/b', '--merge-output-format', 'mp4', '-o', file, 'https://www.youtube.com/watch?v=' + id], { timeout: 900000 });
      if (fs.existsSync(file)) return file;
    } catch (e) { if (attempt) console.error('   받기 실패:', id, String(e.stderr || e.message).split('\n').filter(Boolean).pop()?.slice(0, 160)); }
  }
  return null;
}
function probe(file) {
  const j = JSON.parse(sh('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height,r_frame_rate,sample_rate,channels:format=duration', '-of', 'json', file]));
  const v = j.streams.find((x) => x.codec_type === 'video'), a = j.streams.find((x) => x.codec_type === 'audio'), o = { duration: Number(j.format.duration), hasAudio: !!a, rate: a ? Number(a.sample_rate) : null, ch: a ? a.channels : 0 };
  if (v) { const [n, d] = v.r_frame_rate.split('/').map(Number); Object.assign(o, { width: v.width, height: v.height, fps: n / (d || 1), timebase: Math.round(n / (d || 1)), ntsc: d === 1001 }); }
  return o;
}

/* ---------- 4) 프리미어 시퀀스(XML) ----------
 * 영상: 원본 파일의 일부 구간으로 올림 → 프리미어에서 클립 끝을 끌면 앞뒤 장면이 더 나옴
 * 소리: 내레이션은 컷마다 따로 된 조각, BGM은 별도 트랙의 한 덩어리. 원본 영상의 소리는 꺼진 채로 붙어 있음(필요한 컷만 켜면 됨)
 */
function buildXml({ name, P, total, pieces, bgm, clips, frame, markers }) {
  const F = (sec) => Math.round(sec * P.fps), seqRate = '<rate><timebase>' + P.fps + '</timebase><ntsc>FALSE</ntsc></rate>';
  const rateOf = (i) => '<rate><timebase>' + (i.timebase || P.fps) + '</timebase><ntsc>' + (i.ntsc ? 'TRUE' : 'FALSE') + '</ntsc></rate>';
  const SF = (i, sec) => Math.round(sec * (i.fps || P.fps)); // 원본 자기 프레임 단위
  const url = (f) => 'file://localhost' + encodeURI(f).replace(/#/g, '%23').replace(/\?/g, '%3F');
  const seen = new Set();
  const fileTag = (id, f, i) => (seen.has(id) ? '<file id="' + id + '"/>' : (seen.add(id), '<file id="' + id + '"><name>' + xml(path.basename(f)) + '</name><pathurl>' + url(f) + '</pathurl>' + rateOf(i) + '<duration>' + SF(i, i.duration) + '</duration><media>'
    + (i.width ? '<video><samplecharacteristics>' + rateOf(i) + '<width>' + i.width + '</width><height>' + i.height + '</height><pixelaspectratio>square</pixelaspectratio></samplecharacteristics></video>' : '')
    + (i.ch ? '<audio><samplecharacteristics><depth>16</depth><samplerate>' + (i.rate || 48000) + '</samplerate></samplecharacteristics><channelcount>' + i.ch + '</channelcount></audio>' : '') + '</media></file>'));
  const motion = (scale) => '<filter><effect><name>Basic Motion</name><effectid>basic</effectid><effectcategory>motion</effectcategory><effecttype>motion</effecttype><mediatype>video</mediatype><parameter authoringApp="PremierePro"><parameterid>scale</parameterid><name>Scale</name><valuemin>0</valuemin><valuemax>1000</valuemax><value>' + scale + '</value></parameter></effect></filter>';
  const level = (dbv) => '<filter><effect><name>Audio Levels</name><effectid>audiolevels</effectid><effectcategory>audiolevels</effectcategory><effecttype>audiolevels</effecttype><mediatype>audio</mediatype><parameter authoringApp="PremierePro"><parameterid>level</parameterid><name>Level</name><valuemin>0</valuemin><valuemax>3.98109</valuemax><value>' + Math.pow(10, dbv / 20).toFixed(6) + '</value></parameter></effect></filter>';
  // 스테레오 소리 한 개 = 좌·우 두 줄로 적되 "한 스테레오 트랙"이라고 표시 → 프리미어에서는 트랙 하나로 보임
  const stereo = (items) => [0, 1].map((ch) => '<track currentExplodedTrackIndex="' + ch + '" totalExplodedTrackCount="2" premiereTrackType="Stereo">' + items.map((it) =>
    '<clipitem id="' + it.id + '-' + ch + '" premiereChannelType="stereo"><name>' + xml(it.label) + '</name><enabled>' + (it.off ? 'FALSE' : 'TRUE') + '</enabled><duration>' + SF(it.info, it.info.duration) + '</duration>' + rateOf(it.info) + '<start>' + F(it.start) + '</start><end>' + F(it.end) + '</end><in>' + SF(it.info, it.in) + '</in><out>' + SF(it.info, it.in + (it.end - it.start)) + '</out>'
    + fileTag(it.fid, it.file, it.info) + '<sourcetrack><mediatype>audio</mediatype><trackindex>' + (Math.min(ch, (it.info.ch || 1) - 1) + 1) + '</trackindex></sourcetrack>' + (it.db != null ? level(it.db) : '')
    + (it.videoId ? '<link><linkclipref>' + it.videoId + '</linkclipref><mediatype>video</mediatype><trackindex>1</trackindex><clipindex>' + it.n + '</clipindex></link>' : '')
    + [0, 1].map((k) => '<link><linkclipref>' + it.id + '-' + k + '</linkclipref><mediatype>audio</mediatype><trackindex>' + (it.track + k) + '</trackindex><clipindex>' + it.n + '</clipindex><groupindex>1</groupindex></link>').join('') + '</clipitem>').join('\n') + '</track>').join('\n');
  const withAudio = clips.filter((c) => c.info.hasAudio);
  const vclips = clips.map((c, i) => '<clipitem id="v' + i + '"><name>' + xml(c.label) + '</name><enabled>TRUE</enabled><duration>' + SF(c.info, c.info.duration) + '</duration>' + rateOf(c.info) + '<start>' + F(c.start) + '</start><end>' + F(c.end) + '</end><in>' + SF(c.info, c.in) + '</in><out>' + SF(c.info, c.in + (c.end - c.start)) + '</out>' + fileTag('src' + c.srcKey, c.file, c.info) + motion(Math.round((P.videoScale * 1920 / c.info.width) * 100) / 100)
    + (c.info.hasAudio ? '<link><linkclipref>v' + i + '</linkclipref><mediatype>video</mediatype><trackindex>1</trackindex><clipindex>' + (i + 1) + '</clipindex></link>' + [0, 1].map((k) => '<link><linkclipref>sa' + i + '-' + k + '</linkclipref><mediatype>audio</mediatype><trackindex>' + (1 + k) + '</trackindex><clipindex>' + (withAudio.indexOf(c) + 1) + '</clipindex><groupindex>1</groupindex></link>').join('') : '') + '</clipitem>').join('\n');
  const srcAudio = withAudio.map((c) => ({ id: 'sa' + clips.indexOf(c), label: c.label, off: true, info: c.info, start: c.start, end: c.end, in: c.in, fid: 'src' + c.srcKey, file: c.file, videoId: 'v' + clips.indexOf(c), n: withAudio.indexOf(c) + 1, track: 1 }));
  const nar = pieces.map((p, i) => ({ id: 'nar' + i, label: p.label, info: p.info, start: p.start, end: p.start + p.info.duration, in: 0, fid: 'nar' + i, file: p.file, db: P.voice.clipDb ?? null, n: i + 1, track: 3 }));
  const music = bgm ? [{ id: 'bgm', label: 'BGM', info: bgm, start: 0, end: Math.min(total, bgm.duration), in: 0, fid: 'bgm', file: bgm.file, db: bgm.db, n: 1, track: 5 }] : [];
  const frameTrack = frame ? '<track><clipitem id="frame"><name>' + xml(path.basename(frame.file)) + '</name><enabled>TRUE</enabled><duration>' + F(3600) + '</duration>' + seqRate + '<start>0</start><end>' + F(total) + '</end><in>0</in><out>' + F(total) + '</out><stillframe>TRUE</stillframe><file id="frame"><name>' + xml(path.basename(frame.file)) + '</name><pathurl>' + url(frame.file) + '</pathurl>' + seqRate + '<duration>' + F(3600) + '</duration><media><video><samplecharacteristics><width>' + frame.width + '</width><height>' + frame.height + '</height></samplecharacteristics></video></media></file></clipitem></track>' : '';
  return '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE xmeml>\n<xmeml version="4">\n<sequence id="seq1"><name>' + xml(name) + '</name><duration>' + F(total) + '</duration>' + seqRate
    + '\n<media><video><format><samplecharacteristics>' + seqRate + '<width>' + P.width + '</width><height>' + P.height + '</height><anamorphic>FALSE</anamorphic><pixelaspectratio>square</pixelaspectratio><fielddominance>none</fielddominance></samplecharacteristics></format>\n<track>' + vclips + '</track>\n' + frameTrack + '</video>'
    + '\n<audio><numOutputChannels>2</numOutputChannels><format><samplecharacteristics><depth>16</depth><samplerate>48000</samplerate></samplecharacteristics></format>\n' + [srcAudio, nar, music].map(stereo).join('\n') + '</audio></media>\n'
    + markers.map((m) => '<marker><name>' + xml(m.name) + '</name><comment>' + xml(m.comment || '') + '</comment><in>' + F(m.at) + '</in><out>-1</out></marker>').join('\n') + '\n</sequence>\n</xmeml>\n';
}
const srtTime = (t) => { const ms = Math.round(t * 1000), z = (n, l = 2) => String(n).padStart(l, '0'); return z(Math.floor(ms / 3600000)) + ':' + z(Math.floor(ms / 60000) % 60) + ':' + z(Math.floor(ms / 1000) % 60) + ',' + z(ms % 1000, 3); };

/* ---------- 실행 ---------- */
(async () => {
  const idArg = args.find((a) => !a.startsWith('--') && a !== opt('--out')); if (!idArg) throw new Error('노션 페이지 id 또는 주소를 넣어 주세요');
  const hex = (idArg.match(/[0-9a-f]{32}/i) || idArg.replace(/-/g, '').match(/[0-9a-f]{32}/i))?.[0]; if (!hex) throw new Error('페이지 id를 읽지 못했어요');
  const pageId = hex.replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, '$1-$2-$3-$4-$5');
  const page = await db.getScript(pageId); if (!page?.body) throw new Error('대시보드에 저장된 대본을 찾지 못했어요 (콘텐츠 관리에서 노션 새로고침 후 다시)');
  const P = PRESETS[page.channel] || PRESETS[Object.keys(PRESETS).find((k) => (page.source || '').startsWith(k))]; if (!P) throw new Error('"' + page.channel + '" 채널의 편집 설정이 아직 없어요');
  const assets = path.join(ASSETS, fs.readdirSync(ASSETS).find((n) => n.normalize('NFC') === (page.channel || '단축키')) || '단축키');
  const out = opt('--out') || path.join(assets, '초안', safeName(page.title)), srcDir = path.join(assets, '원본'), narDir = path.join(out, '내레이션');
  for (const d of [out, srcDir, narDir]) fs.mkdirSync(d, { recursive: true });
  console.log('▶ ' + page.title + '\n  저장 위치: ' + out);

  let usedChars = 0;
  const cuts = parseEdit(page.body), chunks = cuts.flatMap((c) => c.chunks);
  console.log('  컷 ' + cuts.length + '개, 자막 조각 ' + chunks.length + '개');

  // 내레이션: 전체를 한 번에 읽혀 억양을 자연스럽게 하고(문장부호는 편집 칸 그대로), 무음을 줄인 뒤 컷마다 조각으로 나눔
  const text = cuts.map((c) => c.chunks.join(' ')).join(' ');
  // 직접 만든 음성(.wav)을 초안 폴더에 넣어 두면 그걸 그대로 씀: 받아쓰기로 글자별 시각을 찾아 컷마다 자름 (무음·크기는 손대지 않음)
  const mine = ['내레이션_원본.wav', '내레이션_전체.wav'], ownName = fs.readdirSync(out).find((f) => /\.wav$/i.test(f) && !mine.includes(f.normalize('NFC')));
  let wav, red, al;
  if (ownName && !flag('--api-voice')) {
    const tmp = path.join(require('os').tmpdir(), 'own-' + process.pid), src = path.join(out, ownName);
    sh('ffmpeg', ['-v', 'error', '-y', '-i', src, '-ar', '16000', '-ac', '1', tmp + '.16k.wav']);
    sh('ffmpeg', ['-v', 'error', '-y', '-i', src, '-ac', '1', '-c:a', 'pcm_s16le', tmp + '.pcm.wav']);
    sh('whisper-cli', ['-m', path.join(process.env.HOME, 'tools/whisper/ggml-large-v3-turbo-q5_0.bin'), '-l', 'ko', '-f', tmp + '.16k.wav', '-ojf', '-of', tmp, '-ml', '1', '-sow', '-np'], { timeout: 600000 });
    const heard = []; // 받아쓴 글자마다 시각 (낱말 안에서는 고르게 나눔)
    for (const w of JSON.parse(fs.readFileSync(tmp + '.json', 'utf8')).transcription) { const t = norm(w.text), a0 = w.offsets.from / 1000, b0 = w.offsets.to / 1000; [...t].forEach((ch, i) => heard.push({ ch, start: a0 + ((b0 - a0) * i) / t.length, end: a0 + ((b0 - a0) * (i + 1)) / t.length })); }
    wav = readWav(fs.readFileSync(tmp + '.pcm.wav')); red = { samples: wav.samples, removed: 0 };
    for (const e of ['.16k.wav', '.pcm.wav', '.json']) fs.rmSync(tmp + e, { force: true });
    // 대본 글자 ↔ 받아쓴 글자 맞추기 (표기가 달라도 되도록 편집 거리 방식: "1황"↔"일왕", "EG75"↔"이지75")
    const want = [...norm(chunks.join(''))], n = want.length, m = heard.length, W = m + 1, cost = new Uint16Array((n + 1) * W), same = (x, y) => x.toLowerCase() === y.toLowerCase();
    for (let i = 0; i <= n; i++) cost[i * W] = i; for (let j = 0; j <= m; j++) cost[j] = j;
    for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) cost[i * W + j] = Math.min(cost[(i - 1) * W + j - 1] + (same(want[i - 1], heard[j - 1].ch) ? 0 : 1), cost[(i - 1) * W + j] + 1, cost[i * W + j - 1] + 1);
    const at = new Array(n).fill(null); let i = n, j = m, hit = 0;
    while (i > 0 && j > 0) { const c = cost[i * W + j]; if (c === cost[(i - 1) * W + j - 1] + (same(want[i - 1], heard[j - 1].ch) ? 0 : 1)) { at[i - 1] = heard[j - 1]; if (same(want[i - 1], heard[j - 1].ch)) hit++; i--; j--; } else if (c === cost[(i - 1) * W + j] + 1) i--; else j--; }
    for (let x = 0; x < n; x++) if (!at[x]) at[x] = at[x - 1] ? { start: at[x - 1].end, end: at[x - 1].end } : null; // 못 맞춘 글자는 앞 글자 끝에 붙임
    for (let x = n - 1; x >= 0; x--) if (!at[x]) at[x] = { start: at[x + 1]?.start || 0, end: at[x + 1]?.start || 0 };
    let p = 0; const times = chunks.map((txt) => { const len = [...norm(txt)].length, r = { start: at[p].start, end: at[Math.min(n - 1, p + len - 1)].end }; p += len; return r; });
    al = { times, matched: hit / n > 0.85 };
    console.log('  내레이션: 직접 넣은 음성 사용 — ' + ownName + ' (글자 ' + Math.round((hit / n) * 100) + '% 일치)');
  } else {
    const rawFile = path.join(out, '내레이션_원본.wav'), tFile = path.join(out, '시간표.json');
    let saved = fs.existsSync(tFile) ? JSON.parse(fs.readFileSync(tFile, 'utf8')) : null;
    const sig = JSON.stringify(P.voice);
    if (!saved || saved.text !== text || saved.sig !== sig || !saved.chars || !fs.existsSync(rawFile)) {
      if (flag('--no-tts')) throw new Error('만들어 둔 내레이션이 없어요 (--no-tts 를 빼고 실행)');
      if (text.length > 2000) throw new Error('대본이 2000자를 넘어요 (나눠 읽기는 아직 없음)');
      const r = await tts(text, P.voice); fs.writeFileSync(rawFile, r.wav);
      saved = { text, sig, chars: r.chars }; fs.writeFileSync(tFile, JSON.stringify(saved));
      usedChars = text.length;
      console.log('  내레이션: 새로 만듦 (' + text.length + '자)');
    } else console.log('  내레이션: 이미 만든 것을 다시 씀');
    wav = readWav(fs.readFileSync(rawFile)); red = reduceSilence(wav, P.silence); al = align(chunks, saved.chars, red.remap);
    if (!al.matched) console.log('  ⚠ 글자 맞춤이 끝까지 안 맞았어요. 자막 시각을 확인하세요');
    }
  const useOwn = !!(ownName && !flag('--api-voice')), narDur = red.samples.length / wav.rate;
  let k = 0; for (const c of cuts) c.subs = c.chunks.map((txt) => ({ text: txt, ...al.times[k++] }));
  // 컷 경계 = 앞 컷의 마지막 소리와 다음 컷의 첫 소리 사이 한가운데
  const total = narDur + P.tail;
  cuts.forEach((c, i) => { c.start = i ? (cuts[i - 1].subs.at(-1).end + c.subs[0].start) / 2 : 0; });
  cuts.forEach((c, i) => { c.end = i < cuts.length - 1 ? cuts[i + 1].start : total; });
  for (const f of fs.readdirSync(narDir)) fs.rmSync(path.join(narDir, f));
  const stereoWav = (file, a, b) => { const n = b - a, buf = new Int16Array(n * 2); for (let x = 0; x < n; x++) buf[x * 2] = buf[x * 2 + 1] = red.samples[a + x]; const h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + n * 4, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(wav.rate, 24); h.writeUInt32LE(wav.rate * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(n * 4, 40); fs.writeFileSync(file, Buffer.concat([h, Buffer.from(buf.buffer)])); };
  if (!useOwn) stereoWav(path.join(out, '내레이션_전체.wav'), 0, red.samples.length);
  if (P.voice.lufs && !useOwn) { // 무음을 줄인 뒤의 크기를 목표값에 맞춤 (가장 큰 순간은 -0.8dB를 넘지 않게)
    const I = Number((require('child_process').spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', path.join(out, '내레이션_전체.wav'), '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8' }).stderr.match(/I:\s*(-?[\d.]+) LUFS/g) || []).pop()?.match(/-?[\d.]+/)?.[0]);
    let peak = 1; for (const v of red.samples) peak = Math.max(peak, Math.abs(v));
    if (isFinite(I)) { const g = Math.min(Math.pow(10, (P.voice.lufs - I) / 20), (32768 * Math.pow(10, -0.8 / 20)) / peak); for (let x = 0; x < red.samples.length; x++) red.samples[x] = Math.max(-32768, Math.min(32767, Math.round(red.samples[x] * g))); stereoWav(path.join(out, '내레이션_전체.wav'), 0, red.samples.length); }
  }
  const pieces = cuts.map((c, i) => { const a = Math.round(c.start * wav.rate), b = Math.min(red.samples.length, Math.round(c.end * wav.rate)), file = path.join(narDir, String(i + 1).padStart(2, '0') + ' ' + safeName(c.chunks.join(' ')).slice(0, 30) + '.wav'); stereoWav(file, a, b); return { file, start: a / wav.rate, label: String(i + 1).padStart(2, '0') + ' ' + c.chunks.join(' ').slice(0, 30), info: { duration: (b - a) / wav.rate, rate: wav.rate, ch: 2 } }; });
  console.log('  내레이션: ' + narDur.toFixed(1) + '초 (무음 ' + red.removed.toFixed(1) + '초 줄임), 컷별 조각 ' + pieces.length + '개');

  // 소스 영상
  const cacheFile = path.join(out, '소스.json'), cache = fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile, 'utf8')) : {};
  const clips = [], markers = [], report = [], srcKeys = {}, infos = {};
  for (const [i, c] of cuts.entries()) {
    const vids = [];
    for (const s of c.sources) { if (s.note) continue; const v = s.id ? { id: s.id, title: null } : resolveTitle(s.title, cache); for (const tm of s.times.length ? s.times : [0]) vids.push({ ...v, at: tm, want: s.title || s.raw }); }
    const notes = c.sources.filter((s) => s.note).map((s) => s.note).concat(c.sources.filter((s) => s.extra).map((s) => s.extra));
    const n = String(i + 1).padStart(2, '0'), dur = c.end - c.start, line = c.chunks.join(' ');
    markers.push({ at: c.start, name: n + ' ' + (c.memo || line.slice(0, 20)), comment: [line, ...notes.map((x) => '직접 넣기: ' + x)].join(' | ') });
    const part = dur / (vids.length || 1);
    if (!flag('--no-video')) vids.forEach((v, j) => {
      if (!v.id) return report.push('- 컷 ' + n + ': ⚠ 영상을 못 찾음 — "' + v.want + '"');
      if (!(v.id in infos)) { process.stdout.write('  원본 받는 중: ' + (v.title || v.id).slice(0, 50) + '…\r'); const f = fetchSource(v.id, srcDir); infos[v.id] = f ? { file: f, ...probe(f) } : null; process.stdout.write(' '.repeat(80) + '\r'); }
      const info = infos[v.id]; if (!info) return report.push('- 컷 ' + n + ': ⚠ 받기 실패 — ' + (v.title || v.id));
      srcKeys[v.id] ??= Object.keys(srcKeys).length;
      const s = c.start + j * part, inn = Math.max(0, Math.min(v.at, info.duration - part));
      clips.push({ label: n + ' ' + (v.title || v.id).slice(0, 60), file: info.file, srcKey: srcKeys[v.id], info, in: inn, start: s, end: s + part });
    });
    report.push('- 컷 ' + n + ' [' + c.start.toFixed(2) + '~' + c.end.toFixed(2) + '초] ' + line + '\n    장면: ' + (c.memo || '-') + '\n    소스: ' + (vids.map((v) => (v.title || v.want) + ' @' + v.at + '초' + (v.id ? ' (youtu.be/' + v.id + '?t=' + v.at + ')' + (v.guess ? ' ⚠제목으로 추정 — 맞는지 확인' : '') : ' ⚠못 찾음')).join(' / ') || '없음') + (notes.length ? '\n    직접 넣기: ' + notes.join(' / ') : '') + (!vids.length ? '\n    → 빈 자리 (마커만 있음)' : ''));
  }
  fs.writeFileSync(cacheFile, JSON.stringify(cache, null, 1));

  const subs = cuts.flatMap((c) => c.subs);
  fs.writeFileSync(path.join(out, '자막.srt'), subs.map((s, i) => (i + 1) + '\n' + srtTime(s.start) + ' --> ' + srtTime(Math.max(s.start + 0.2, subs[i + 1] ? subs[i + 1].start : s.end)) + '\n' + s.text + '\n').join('\n'));
  const find = (frag) => { const f = fs.readdirSync(assets).find((x) => x.normalize('NFC').includes(frag)); return f ? path.join(assets, f) : null; };
  const bgmFile = find(P.bgm.file), bgm = bgmFile ? { file: bgmFile, ...probe(bgmFile), db: P.bgm.db } : null;
  const frameFile = P.frame ? find(P.frame) : null, frame = frameFile ? { file: frameFile, ...probe(frameFile) } : null;
  const name = safeName(page.title) + ' (초안)';
  fs.writeFileSync(path.join(out, '초안.xml'), buildXml({ name, P, total, pieces, bgm, clips, frame, markers }));
  fs.writeFileSync(path.join(out, '컷 목록.md'), '# ' + page.title + '\n\n전체 ' + total.toFixed(1) + '초 · 컷 ' + cuts.length + '개 · 영상이 깔린 구간 ' + clips.length + '개\n\n' + report.join('\n') + '\n');
  // 비용: 타입캐스트는 글자당 1크레딧. 이번 달 쓴 양을 재료 폴더에 적어 둠 (AI 호출은 없음)
  const uFile = path.join(ASSETS, '사용량.json'), month = new Date().toISOString().slice(0, 7), usage = fs.existsSync(uFile) ? JSON.parse(fs.readFileSync(uFile, 'utf8')) : {};
  usage[month] = (usage[month] || 0) + usedChars; if (usedChars) fs.writeFileSync(uFile, JSON.stringify(usage, null, 1));
  console.log('  비용: 타입캐스트 이번 실행 ' + usedChars + '자 · 이번 달 누적 ' + usage[month] + '자 (무료 15,000자 / 유료는 월 $15에 200,000자, 1,000자당 약 ₩110) · AI 비용 ₩0');
  const empty = report.filter((r) => r.includes('빈 자리')).length, bad = report.filter((r) => /^- 컷 \d+: ⚠/.test(r)).length;
  console.log('✔ 끝. 전체 ' + total.toFixed(1) + '초 / 컷 ' + cuts.length + '개: 영상 구간 ' + clips.length + '개, 빈 자리 ' + empty + '개, 못 넣은 것 ' + bad + '건\n  프리미어: 파일 › 가져오기 › "' + path.join(out, '초안.xml') + '"');
})().catch((e) => { console.error('실패:', e.message); process.exit(1); });
