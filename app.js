import * as pdfjs from './vendor/pdfjs/pdf.min.mjs';
import { parsePdf, pdfPageTexts } from './lib/pdfparse.js';
import { parseRecord } from './lib/record.js';
import { analyzeGuide, DEFAULT_LIMITS } from './lib/guide.js';
import { checkClass, customPattern } from './lib/rules.js';
import { buildModel } from './lib/report.js';
import { toDocx, toHwpx } from './lib/export.js';

pdfjs.GlobalWorkerOptions.workerSrc = './vendor/pdfjs/pdf.worker.min.mjs';
globalThis.PDFJS_OPTS = { cMapUrl: './vendor/pdfjs/cmaps/', cMapPacked: true };

const $ = s => document.querySelector(s);
const LIMIT_LABELS = { 자율: '창체 자율(·자치)', 동아리: '창체 동아리', 진로: '창체 진로', 세특: '세특(과목별)', 행특: '행동특성 및 종합의견', 독서공통: '독서(공통)', 독서과목: '독서(과목별)', 자유진로탐색: '자유학기 진로탐색', 자유주제선택: '자유학기 주제선택', 자유예술체육: '자유학기 예술·체육', 자유동아리: '자유학기 동아리' };

// ── IndexedDB ───────────────────────────────────────
const db = await new Promise((res, rej) => {
  const r = indexedDB.open('saenggibu-checker', 2);
  r.onupgradeneeded = () => {
    const d = r.result;
    if (!d.objectStoreNames.contains('guides')) d.createObjectStore('guides', { keyPath: 'year' });
    if (!d.objectStoreNames.contains('rules')) d.createObjectStore('rules', { keyPath: 'id', autoIncrement: true });
  };
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
const tx = (mode, fn, store = 'guides') => new Promise((res, rej) => { const t = db.transaction(store, mode); const st = t.objectStore(store); const out = fn(st); t.oncomplete = () => res(out?.result ?? out); t.onerror = () => rej(t.error); });
const allGuides = () => tx('readonly', st => st.getAll()).then(a => a.sort((x, y) => y.year - x.year));
const putGuide = g => tx('readwrite', st => st.put(g));
const delGuide = y => tx('readwrite', st => st.delete(y));
const getGuide = y => tx('readonly', st => st.get(y));
const allRules = () => tx('readonly', st => st.getAll(), 'rules');
const putRule = r => tx('readwrite', st => st.put(r), 'rules');
const delRule = id => tx('readwrite', st => st.delete(id), 'rules');

// ── 파일 선택(끌어다 놓기 포함) ─────────────────────────
function wireDrop(label, input, onFiles) {
  label.addEventListener('dragover', e => { e.preventDefault(); label.classList.add('over'); });
  label.addEventListener('dragleave', () => label.classList.remove('over'));
  label.addEventListener('drop', e => { e.preventDefault(); label.classList.remove('over'); onFiles([...e.dataTransfer.files].filter(f => /pdf$/i.test(f.name))); });
  input.addEventListener('change', () => onFiles([...input.files]));
}
const readBuf = f => f.arrayBuffer().then(b => new Uint8Array(b));
const safeName = s => s.replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim();

// ── 1. 기재요령 ─────────────────────────────────────
wireDrop($('#guideDrop'), $('#guideFile'), async files => {
  const f = files[0]; if (!f) return;
  const st = $('#guideStatus'); st.className = 'status';
  try {
    st.textContent = `‘${f.name}’ 읽는 중…`;
    const pages = await pdfPageTexts(pdfjs, await readBuf(f), (i, n) => { st.textContent = `‘${f.name}’ 읽는 중… ${i}/${n}쪽`; });
    const info = analyzeGuide(pages);
    let year = info.year;
    if (!year) {
      const ans = prompt('기재요령의 학년도를 찾지 못했습니다. 학년도를 숫자로 입력해 주세요(예: 2027)');
      year = +ans; if (!year) { st.textContent = '등록을 취소했습니다.'; return; }
    }
    const old = await getGuide(year);
    if (old && !confirm(`${year}학년도 기재요령이 이미 등록되어 있습니다. 새 파일로 바꿀까요?`)) { st.textContent = '기존 기재요령을 유지했습니다.'; return; }
    await putGuide({ ...info, year, fileName: f.name, savedAt: new Date().toISOString(), pages });
    st.textContent = `${year}학년도 ${info.level} 기재요령을 등록했습니다. ${info.limitPage ? `글자 수 표(p.${info.limitPage})에서 한도 ${info.foundKeys.length}개를 읽었습니다.` : '글자 수 표를 찾지 못해 기본값을 씁니다. 아래에서 직접 고칠 수 있습니다.'}`;
    localStorage.setItem('lastYear', year);
    await renderGuides();
  } catch (e) { console.error(e); st.className = 'status err'; st.textContent = `읽지 못했습니다: ${e.message}`; }
  $('#guideFile').value = '';
});

async function renderGuides() {
  const gs = await allGuides();
  const box = $('#guideList'); box.innerHTML = '';
  for (const g of gs) {
    const el = document.createElement('div'); el.className = 'guide';
    el.innerHTML = `<h4>${g.year}학년도 <span class="tag">${g.level}</span></h4>
      <div class="meta">${g.fileName} · ${g.pageCount}쪽 · 등록 ${g.savedAt.slice(0, 10)}${g.limitPage ? ` · 글자 수 표 p.${g.limitPage}` : ''}</div>
      <details><summary>글자 수 한도 보기·고치기 (단위: 자, 한글 1자=3Byte)</summary><div class="limits"></div></details>
      <div class="btns"><button class="del">삭제</button></div>`;
    const lim = el.querySelector('.limits');
    for (const [k, label] of Object.entries(LIMIT_LABELS)) {
      const l = document.createElement('label');
      l.innerHTML = `<span>${label}${g.foundKeys?.includes(k) ? '' : ' *'}</span><input type="number" min="0" step="10" value="${g.limits[k] ?? DEFAULT_LIMITS[k]}">`;
      l.querySelector('input').addEventListener('change', async ev => { g.limits[k] = +ev.target.value; await putGuide(g); });
      lim.appendChild(l);
    }
    const note = document.createElement('div'); note.className = 'meta'; note.textContent = '* 표시는 기재요령에서 찾지 못해 기본값을 쓰는 항목입니다.'; lim.appendChild(note);
    el.querySelector('.del').onclick = async () => { if (confirm(`${g.year}학년도 기재요령을 삭제할까요?`)) { await delGuide(g.year); renderGuides(); } };
    box.appendChild(el);
  }
  const sel = $('#yearSel'); const last = +localStorage.getItem('lastYear');
  sel.innerHTML = gs.length ? gs.map(g => `<option value="${g.year}" ${g.year === last ? 'selected' : ''}>${g.year}학년도 (${g.level})</option>`).join('') : '<option value="">먼저 기재요령을 등록하세요</option>';
  updateRun();
}

// ── 2. 점검 ─────────────────────────────────────────
let recFiles = [];
wireDrop($('#recDrop'), $('#recFiles'), files => {
  recFiles = files;
  $('#progress').className = 'status';
  $('#progress').textContent = files.length ? `선택한 파일 ${files.length}개: ${files.map(f => f.name).join(', ')}` : '';
  updateRun();
});
function updateRun() { $('#runBtn').disabled = !(recFiles.length && $('#yearSel').value); }
$('#yearSel').addEventListener('change', () => { localStorage.setItem('lastYear', $('#yearSel').value); updateRun(); });

$('#runBtn').addEventListener('click', async () => {
  const btn = $('#runBtn'); btn.disabled = true;
  const prog = $('#progress'); prog.className = 'status';
  const guide = await getGuide(+$('#yearSel').value);
  $('#results').innerHTML = ''; $('#step3').classList.remove('hidden');
  const ruleSet = await getRules();
  const ruleNote = ruleSet.src === 'cache' ? `\n⚠️ 구글 시트에 연결하지 못해 마지막으로 받은 규칙 ${ruleSet.rules.length}개로 점검했습니다.` : '';
  for (const [fi, f] of recFiles.entries()) {
    try {
      prog.innerHTML = `(${fi + 1}/${recFiles.length}) ‘${f.name}’ 읽는 중…<div class="bar"><i></i></div>`;
      const pages = await parsePdf(pdfjs, await readBuf(f), (i, n) => { prog.querySelector('i').style.width = `${(i / n) * 100}%`; prog.firstChild.textContent = `(${fi + 1}/${recFiles.length}) ‘${f.name}’ 읽는 중… ${i}/${n}쪽`; });
      const rec = parseRecord(pages);
      if (!rec.students.length) throw new Error('학교생활세부사항기록부 형식의 학생 기록을 찾지 못했습니다.');
      const check = checkClass(rec, guide, guide.pages, ruleSet.rules);
      renderResult(f, rec, check, guide);
    } catch (e) {
      console.error(e);
      const d = document.createElement('div'); d.className = 'result';
      d.innerHTML = `<h3>${f.name}</h3><p class="status err">점검하지 못했습니다: ${e.message}</p>`;
      $('#results').appendChild(d);
    }
  }
  prog.textContent = `점검을 마쳤습니다 (${recFiles.length}개 파일, 직접 등록 규칙 ${ruleSet.rules.length}개 적용).` + ruleNote;
  btn.disabled = false;
  $('#step3').scrollIntoView({ behavior: 'smooth' });
});

function classLabelOf(rec, check) {
  const cnt = new Map();
  rec.students.forEach((st, i) => {
    const g = check.targets[i]; if (!g) return;
    const row = st.gradeRows.filter(r => String(r.grade) === g).slice(-1)[0];
    const k = `${g}학년 ${row ? row.cls + '반' : ''}`.trim();
    cnt.set(k, (cnt.get(k) || 0) + 1);
  });
  const best = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0];
  return `${rec.school} ${best ? best[0] : ''}`.trim();
}

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function itemHtml(it) {
  const t = it.text || '';
  let body;
  if (it.whole) body = `<mark class="${it.sev}">${esc(t.length > 120 ? t.slice(0, 120) + '…' : t)}</mark>`;
  else body = `${esc((it.s > 30 ? '…' : '') + t.slice(Math.max(0, it.s - 30), it.s))}<mark class="${it.sev}">${esc(t.slice(it.s, it.e))}</mark>${esc(t.slice(it.e, it.e + 30))}…`;
  const rep = it.rep == null ? '' : it.rep === '' ? ' → [삭제]' : ` → <mark class="${it.sev}">${esc(it.rep)}</mark>`;
  return `<div class="item ${it.sev}"><span class="lab">${esc(it.lab)}</span><br>${body}${rep}<br><span class="lab">${esc(it.why)}${it.cite ? ` (기재요령 p.${it.cite})` : ''}</span></div>`;
}

function renderResult(f, rec, check, guide) {
  const label = classLabelOf(rec, check);
  const red = check.results.reduce((a, r) => a + (r.red || 0), 0), blue = check.results.reduce((a, r) => a + (r.blue || 0), 0);
  const d = document.createElement('div'); d.className = 'result';
  d.innerHTML = `<h3>${esc(label)} · ${check.year}학년도 기록</h3>
    <div class="meta hint">${esc(f.name)} · 학생 ${rec.students.length}명${rec.printDate ? ` · ${rec.printDate.y}.${rec.printDate.m}.${rec.printDate.d}. 출력본` : ''}</div>
    <div class="counts"><span class="r">반드시 수정 ${red}건</span> · <span class="b">수정 권장 ${blue}건</span></div>
    <div class="btns"><button class="dl hwpx">HWPX 내려받기</button><button class="dl docx">DOCX 내려받기</button></div>
    <table class="sum"><thead><tr><th>번호</th><th>성명</th><th>반드시</th><th>권장</th><th>내용</th></tr></thead><tbody></tbody></table>`;
  const tb = d.querySelector('tbody');
  check.results.forEach((r, i) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${r.num || i + 1}</td><td>${esc(r.name)}</td><td class="r">${r.red || 0}</td><td class="b">${r.blue || 0}</td><td>${r.skipped ? esc(r.skipped) : r.items.length ? `<details><summary>${r.items.length}건 보기</summary>${r.items.map(itemHtml).join('')}</details>` : '-'}</td>`;
    tb.appendChild(tr);
  });
  const base = safeName(`생기부_점검결과_${check.year}학년도_${label.replace(/\s+/g, '_')}`);
  const model = () => buildModel({ check, rec, guide, fileName: f.name, classLabel: label });
  const save = (bytes, name, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  d.querySelector('.hwpx').onclick = async () => save(await toHwpx(JSZip, model()), base + '.hwpx', 'application/hwp+zip');
  d.querySelector('.docx').onclick = async () => save(await toDocx(JSZip, model()), base + '.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  $('#results').appendChild(d);
}

// ── 직접 등록 규칙 (이 브라우저 또는 구글 시트) ─────────────
const ruleMsg = (t, err) => { const m = $('#ruleStatus'); m.className = 'status' + (err ? ' err' : ''); m.textContent = t; };
const ls = { get: k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const sheetCfg = () => ls.get('sheetCfg');

// 구글 Apps Script 웹 앱 호출. 헤더를 붙이지 않아야(text/plain) 브라우저 사전 요청 없이 전송됨
async function sheetCall(cfg, body) {
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 25000);
  try {
    const url = body ? cfg.url : `${cfg.url}${cfg.url.includes('?') ? '&' : '?'}key=${encodeURIComponent(cfg.key)}&t=${Date.now()}`;
    const res = await fetch(url, body ? { method: 'POST', body: JSON.stringify({ ...body, key: cfg.key }), signal: ctl.signal, redirect: 'follow' } : { signal: ctl.signal, redirect: 'follow' });
    let j; try { j = await res.json(); } catch { throw new Error('시트 응답을 읽지 못했습니다(웹 앱 URL과 배포의 액세스 권한 ‘모든 사용자’를 확인하세요)'); }
    if (!j.ok) throw new Error(j.error || '시트 오류');
    ls.set('sheetCache', { at: new Date().toISOString(), rules: j.rules });
    return j;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('시트 응답이 25초 넘게 없습니다');
    if (e instanceof TypeError) throw new Error('시트에 연결하지 못했습니다(인터넷 연결 또는 웹 앱 URL 확인)');
    throw e;
  } finally { clearTimeout(timer); }
}

// 현재 규칙 목록. 시트 연결 시 시트가 기준, 연결 실패하면 마지막으로 받은 사본을 씀
async function getRules() {
  const cfg = sheetCfg();
  if (!cfg) return { src: 'local', rules: (await allRules()).sort((a, b) => b.id - a.id) };
  try { return { src: 'sheet', rules: (await sheetCall(cfg)).rules.slice().reverse() }; }
  catch (e) { const c = ls.get('sheetCache'); return { src: 'cache', err: e.message, at: c?.at, rules: (c?.rules || []).slice().reverse() }; }
}

function drawRules({ src, rules, err, at }) {
  const where = src === 'local' ? '이 브라우저' : '구글 시트';
  $('#ruleCount').textContent = `${where} · ${rules.length ? rules.length + '개 등록됨' : '아직 없음'}`;
  $('#sheetState').textContent = src === 'local' ? '연결 안 됨 — 규칙은 이 브라우저에만 저장됩니다.' : src === 'sheet' ? '✅ 연결됨 — 규칙을 구글 시트에 저장하고, 연결한 모든 컴퓨터가 함께 씁니다.' : `⚠️ 시트에 연결하지 못해 ${at ? new Date(at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) + '에 받은 ' : ''}사본을 보여 줍니다. (${err})`;
  $('#sheetState').className = 'status' + (src === 'cache' ? ' err' : '');
  const tb = $('#ruleTable tbody'); tb.innerHTML = '';
  $('#ruleTable').classList.toggle('hidden', !rules.length);
  for (const r of rules) {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td><mark class="${r.sev}">${esc(r.find)}</mark></td><td>${r.rep ? esc(r.rep) : '<span class="hint">(표시만)</span>'}</td><td class="${r.sev === 'R' ? 'r' : 'b'}">${r.sev === 'R' ? '반드시' : '권장'}</td><td>${esc(r.why || '')}${r.by ? `<span class="hint"> · ${esc(r.by)}</span>` : ''}</td><td>${src === 'cache' ? '' : '<button class="mini">삭제</button>'}</td>`;
    const btn = tr.querySelector('button');
    if (btn) btn.onclick = async () => {
      if (!confirm(`‘${r.find}’ 규칙을 삭제할까요?${src === 'sheet' ? '\n(구글 시트에서 지워져 함께 쓰는 모든 선생님께 적용됩니다)' : ''}`)) return;
      try {
        if (src === 'sheet') drawRules({ src, rules: (await sheetCall(sheetCfg(), { action: 'delete', id: r.id })).rules.slice().reverse() });
        else { await delRule(r.id); await renderRules(); }
        ruleMsg(`‘${r.find}’ 규칙을 삭제했습니다.`);
      } catch (e) { ruleMsg(`삭제하지 못했습니다: ${e.message}`, true); }
    };
    tb.appendChild(tr);
  }
  const localN = $('#sheetUpload');
  allRules().then(l => { localN.classList.toggle('hidden', !(src === 'sheet' && l.length)); localN.textContent = `이 브라우저에만 있던 규칙 ${l.length}개를 시트로 올리기`; });
}
async function renderRules() { drawRules(await getRules()); }

function cleanRule(o) { return { find: String(o.find || '').trim().replace(/\s+/g, ' '), rep: String(o.rep || '').trim(), sev: o.sev === 'R' ? 'R' : 'B', why: String(o.why || '').trim() }; }
function ruleProblem(o) {
  if (o.find.replace(/\s/g, '').length < 2) return '찾을 문구를 두 글자 이상 입력해 주세요.';
  if (o.rep && o.rep === o.find) return '찾을 문구와 수정 문구가 같습니다.';
  const inRep = o.rep && o.rep.match(customPattern(o.find));
  if (inRep && inRep[0] !== o.rep) return '수정 문구 안에 찾을 문구가 그대로 들어 있어, 고친 뒤에도 계속 걸립니다. 찾을 문구를 더 길게 적어 주세요.';
  return null;
}
// 여러 규칙 저장. overwrite=false면 이미 있는 문구는 건너뜀. 반환: 새로 추가한 개수
async function saveRules(list, overwrite) {
  const ok = list.map(cleanRule).filter(o => !ruleProblem(o));
  const cfg = sheetCfg();
  if (cfg) {
    if (!ok.length) return 0;
    const j = await sheetCall(cfg, { action: 'add', overwrite, rules: ok.map(o => ({ ...o, by: cfg.by || '' })) });
    drawRules({ src: 'sheet', rules: j.rules.slice().reverse() });
    return j.added + j.updated;
  }
  const cur = await allRules(); let n = 0;
  for (const o of ok) {
    const old = cur.find(r => r.find === o.find);
    if (old && !overwrite) continue;
    await putRule({ ...o, ...(old ? { id: old.id } : {}), savedAt: new Date().toISOString() }); n++;
  }
  await renderRules();
  return n;
}

$('#ruleAdd').onclick = async () => {
  const o = cleanRule({ find: $('#ruleFind').value, rep: $('#ruleRep').value, sev: $('#ruleSev').value, why: $('#ruleWhy').value });
  const p = ruleProblem(o); if (p) { ruleMsg(p, true); return; }
  const btn = $('#ruleAdd'); btn.disabled = true; ruleMsg('저장하는 중…');
  try {
    const { rules } = await getRules();
    let overwrite = false;
    if (rules.some(r => r.find === o.find)) { if (!confirm(`‘${o.find}’ 규칙이 이미 있습니다. 새 내용으로 바꿀까요?`)) { ruleMsg('기존 규칙을 유지했습니다.'); return; } overwrite = true; }
    await saveRules([o], overwrite);
    ruleMsg(`‘${o.find}’ 규칙을 ${sheetCfg() ? '구글 시트에' : ''} 저장했습니다. 다음 ‘점검 시작’부터 반영됩니다.`.replace('  ', ' '));
    for (const id of ['#ruleFind', '#ruleRep', '#ruleWhy']) $(id).value = '';
    $('#ruleFind').focus();
  } catch (e) { ruleMsg(`저장하지 못했습니다: ${e.message}`, true); }
  finally { btn.disabled = false; }
};
$('#ruleFind').addEventListener('keydown', e => { if (e.key === 'Enter') $('#ruleRep').focus(); });

$('#ruleExport').onclick = async () => {
  const rs = (await getRules()).rules.map(({ find, rep, sev, why }) => ({ find, rep, sev, why }));
  if (!rs.length) { ruleMsg('내보낼 규칙이 없습니다.', true); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'saenggibu-checker', type: 'rules', rules: rs }, null, 1)], { type: 'application/json' }));
  a.download = `생기부_점검_직접등록규칙_${new Date().toISOString().slice(0, 10)}.json`; a.click();
  ruleMsg(`규칙 ${rs.length}개를 파일로 내보냈습니다.`);
};
$('#ruleImport').addEventListener('change', async ev => {
  const f = ev.target.files[0]; ev.target.value = ''; if (!f) return;
  try {
    const j = JSON.parse(await f.text());
    const list = Array.isArray(j) ? j : j.rules;
    if (!Array.isArray(list)) throw new Error('규칙 파일 형식이 아닙니다.');
    ruleMsg('불러오는 중…');
    const n = await saveRules(list, false);
    ruleMsg(`${list.length}개 중 ${n}개를 새로 추가했습니다${list.length - n ? ` (이미 있거나 잘못된 ${list.length - n}개는 건너뜀)` : ''}.`);
  } catch (e) { ruleMsg(`불러오지 못했습니다: ${e.message}`, true); }
});

// 구글 시트 연결 설정
(function initSheet() {
  const cfg = sheetCfg();
  if (cfg) { $('#sheetUrl').value = cfg.url; $('#sheetKey').value = cfg.key; $('#sheetBy').value = cfg.by || ''; }
  $('#sheetConnect').onclick = async () => {
    const c = { url: $('#sheetUrl').value.trim(), key: $('#sheetKey').value.trim(), by: $('#sheetBy').value.trim() };
    if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(c.url)) { ruleMsg('웹 앱 URL은 https://script.google.com/ 으로 시작해야 합니다.', true); return; }
    if (!c.key) { ruleMsg('Apps Script에 적은 암호를 입력해 주세요.', true); return; }
    ruleMsg('시트에 연결하는 중…');
    try {
      const j = await sheetCall(c);
      ls.set('sheetCfg', c);
      drawRules({ src: 'sheet', rules: j.rules.slice().reverse() });
      ruleMsg(`구글 시트에 연결했습니다. 시트의 규칙 ${j.rules.length}개를 씁니다.`);
    } catch (e) { ruleMsg(`연결하지 못했습니다: ${e.message}`, true); }
  };
  $('#sheetDisconnect').onclick = async () => {
    if (!sheetCfg()) { ruleMsg('연결되어 있지 않습니다.'); return; }
    if (!confirm('구글 시트 연결을 끊을까요? 시트의 규칙은 그대로 남고, 이 브라우저는 다시 자체 규칙을 씁니다.')) return;
    ls.set('sheetCfg', null); ls.set('sheetCache', null);
    ruleMsg('연결을 끊었습니다.'); renderRules();
  };
  $('#sheetUpload').onclick = async () => {
    const local = await allRules();
    try {
      ruleMsg('시트로 올리는 중…');
      const n = await saveRules(local, false);
      ruleMsg(`${local.length}개 중 ${n}개를 시트에 올렸습니다${local.length - n ? ` (시트에 이미 있던 ${local.length - n}개는 건너뜀)` : ''}.`);
      if (confirm('시트로 올렸습니다. 이 브라우저에 남아 있는 사본은 지울까요?')) { for (const r of local) await delRule(r.id); renderRules(); }
    } catch (e) { ruleMsg(`올리지 못했습니다: ${e.message}`, true); }
  };
})();

renderGuides();
renderRules();
