// 페이지 추출 결과 → 학생별 구조화 기록
export const J = '⁣'; // PDF 줄바꿈(줄 끝) 위치 표시

const WORD_END = new Set([...'을를은는에의와과며고서함음됨여및등로도써면나']);

// PDF에서 줄이 바뀐 곳을 이어 붙임. 줄 끝 공백은 출력본에서 사라지므로 추정하고, 위치는 J로 남긴다.
export function joinWrapped(lines) {
  lines = lines.map(l => (l || '').trim()).filter(Boolean);
  if (!lines.length) return '';
  let out = lines[0];
  for (const l of lines.slice(1)) {
    const a = out.replace(/\s+$/, ''), b = l;
    const last = a[a.length - 1], first = b[0];
    let sp = false;
    if (/[.,!?)\]'’"”:]/.test(last) && !/\d[.,]$/.test(a)) sp = true;
    else if (/[.,)\]'’"”:]/.test(first)) sp = false;
    else if (WORD_END.has(last)) sp = true;
    out = a + (sp ? ' ' : '') + J + b;
  }
  return out;
}

const firstText = it => (it.kind === 'T' ? (it.cells[0] || '') : it.text).trim();
const cellLines = c => (c || '').split('\n');
const clean = c => (c || '').replace(/\n/g, '');

export function parseRecord(pages) {
  // 출력일 → 현재 학년도
  let printDate = null;
  for (const p of pages) {
    const m = (p.footerText + ' ' + p.text).match(/(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일/);
    if (m) { printDate = { y: +m[1], m: +m[2], d: +m[3] }; break; }
  }
  const currentYear = printDate ? (printDate.m <= 2 ? printDate.y - 1 : printDate.y) : null;
  const school = (() => { for (const p of pages) { const m = p.footerText.match(/^\s*(\S+학교)/); if (m) return m[1]; } return ''; })();

  const students = [];
  let cur = null;
  for (const p of pages) {
    if (/학교생활세부사항기록부/.test(p.text.slice(0, 400))) {
      cur = { pageStart: p.n, pages: [], items: [] };
      students.push(cur);
    }
    if (!cur) continue;
    cur.pages.push(p.n);
    if (!cur.name) {
      const m = p.text.match(/성명\s*:\s*(.+?)\s+성별/);
      if (m) cur.name = m[1].trim();
    }
    if (!cur.footer && p.footerText) {
      const m = p.footerText.match(/반\s+(\d+)\s+번호\s+(\d+)/);
      if (m) cur.footer = { cls: +m[1], num: +m[2] };
    }
    for (const it of p.items) cur.items.push({ ...it, page: p.n });
  }
  return { printDate, currentYear, school, students: students.map(s => structure(s)) };
}

function structure(s) {
  const st = {
    name: s.name || '(이름 미확인)', pageStart: s.pageStart, pages: s.pages, cls: s.footer?.cls, num: s.footer?.num,
    gradeRows: [], cha: [], setuk: [], free: [], read: [], hang: [], award: [], volun: [], attend: [], subjects: new Set(),
  };
  let sec = 'head', grade = null, area = null, blockGrade = null, setukCat = '일반';
  const setukLines = [];
  for (const it of s.items) {
    const first = firstText(it);
    if (/^\[(\d)학년\]/.test(first)) { blockGrade = first.match(/^\[(\d)/)[1]; setukCat = '일반'; continue; }
    if (/^1\.\s*인적/.test(first)) { sec = 'person'; continue; }
    if (/^2\.\s*출결/.test(first)) { sec = 'attend'; continue; }
    if (/^3\.\s*수상/.test(first)) { sec = 'award'; continue; }
    if (/^4\.\s*학교폭력/.test(first)) { sec = 'violence'; continue; }
    if (/^5\.\s*창의적/.test(first)) { sec = 'cha'; continue; }
    if (/^6\.\s*교과/.test(first)) { sec = 'grades'; continue; }
    if (/^7\.\s*자유학기/.test(first)) { sec = 'free'; continue; }
    if (/^8\.\s*독서/.test(first)) { sec = 'read'; continue; }
    if (/^9\.\s*행동/.test(first)) { sec = 'hang'; continue; }
    if (it.kind !== 'T') continue;
    const row = it.cells;
    if (sec === 'head') {
      if (row.length >= 3 && /^[1-6]$/.test(first) && /^\d+$/.test((row[1] || '').trim())) {
        st.gradeRows.push({ grade: +first, cls: +row[1], num: +(row[2] || 0) });
      }
      continue;
    }
    if (first.startsWith('학년') && row.length > 1 && (row[1] || '').includes('봉')) { sec = 'volun'; continue; }
    if (first.startsWith('< 체육') || first.startsWith('<체육')) { setukCat = '체육예술'; sec = 'grades'; continue; }
    if (first.startsWith('< 교양') || first.startsWith('<교양')) { setukCat = '교양'; sec = 'grades'; continue; }
    if (/^과\s*목\s*세부능력/.test(first)) { sec = 'setuk'; continue; }
    if ((sec === 'setuk' || sec === 'grades') && first === '학기') { sec = 'grades'; continue; }
    if (sec === 'grades') { if (row.length >= 3 && row[2]) st.subjects.add(clean(row[2])); continue; }
    if (sec === 'setuk' && row.length === 1) {
      if (first === '해당 사항 없음') continue;
      for (const l of cellLines(row[0])) setukLines.push({ g: blockGrade, cat: setukCat, l, page: it.page });
      continue;
    }
    if (sec === 'cha' && row.length >= 4) {
      if (first === '학년' || row[1] === '영역') continue;
      if (first) grade = first;
      if (row[1]) area = clean(row[1]);
      if ((row[3] || '').trim() === '희망분야') {
        st.cha.push({ grade, area: '희망분야', text: clean(row[4] || '').trim(), page: it.page, hours: '' });
        continue;
      }
      const last = st.cha[st.cha.length - 1];
      if (!row[1] && last && last.area === area && last.grade === grade && last.area !== '희망분야') last.lines.push(...cellLines(row[3]));
      else st.cha.push({ grade, area, lines: cellLines(row[3]), page: it.page, hours: row[2] });
      continue;
    }
    if (sec === 'free' && row.length >= 5) {
      if (first === '학년' || row[2] === '영역') continue;
      if (first) grade = first;
      if (row[2]) st.free.push({ grade, sem: row[1], area: clean(row[2]), hours: row[3], lines: cellLines(row[4]), page: it.page });
      else if (st.free.length) st.free[st.free.length - 1].lines.push(...cellLines(row[4]));
      continue;
    }
    if (sec === 'read' && row.length >= 3) {
      if (first === '학년') continue;
      if (first) grade = first;
      st.read.push({ grade, subj: clean(row[1]), text: clean(row[2]), page: it.page });
      continue;
    }
    if (sec === 'hang' && row.length >= 2) {
      if (first === '학년') continue;
      if (first || !st.hang.length) st.hang.push({ grade: first, lines: cellLines(row[1]), page: it.page });
      else st.hang[st.hang.length - 1].lines.push(...cellLines(row[1]));
      continue;
    }
    if (sec === 'award' && row.length >= 5) {
      if (first.startsWith('학년')) continue;
      st.award.push(row.map(clean));
      continue;
    }
    if (sec === 'attend' && row.length >= 15) {
      if (first === '학년' || !/^\d$/.test(first)) continue;
      st.attend.push({ grade: first, days: row[1], counts: row.slice(2, 14).map(v => (/^\d+$/.test(v.trim()) ? +v : 0)), note: clean(row[14]) });
      continue;
    }
    if (sec === 'volun' && row.length >= 6) {
      if ((row[1] || '').startsWith('일자')) continue;
      st.volun.push(row.map(clean));
      continue;
    }
  }
  // 같은 학년·영역이 쪽 경계로 나뉜 경우 합치기
  const merged = [];
  for (const e of st.cha) {
    const last = merged[merged.length - 1];
    if (last && e.area !== '희망분야' && last.area === e.area && last.grade === e.grade) last.lines.push(...(e.lines || []));
    else merged.push(e);
  }
  st.cha = merged;
  // 세특: 과목명으로 시작하는 줄에서 나눔
  const SUBJ = /^(\(\d학기\))?([가-힣·A-Za-z ]{1,20}?)(\([가-힣]+\))?\s?:\s?/;
  for (const { g, cat, l, page } of setukLines) {
    const m = l.match(SUBJ);
    let start = false;
    if (m) {
      const subj = m[2].trim();
      if (st.subjects.has(subj) || ['체육', '음악', '미술'].includes(subj) || m[1]) start = true;
    }
    if (start) st.setuk.push({ grade: g, cat, subj: (m[1] || '') + m[2].trim() + (m[3] || ''), lines: [l], page });
    else if (st.setuk.length) st.setuk[st.setuk.length - 1].lines.push(l);
    else st.setuk.push({ grade: g, cat, subj: '?', lines: [l], page });
  }
  for (const k of ['cha', 'setuk', 'free', 'hang']) for (const e of st[k]) if (e.lines) { e.text = joinWrapped(e.lines); delete e.lines; }
  st.currentGrade = st.gradeRows.length ? Math.max(...st.gradeRows.map(r => r.grade)) : null;
  return st;
}
