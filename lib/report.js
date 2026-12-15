// 점검 결과 → 문서 모델(제목·문단·표). DOCX/HWPX 출력이 같은 모델을 사용한다.
const R = c => ({ text: c, color: 'red', bold: true });
const B = c => ({ text: c, color: 'blue', bold: true });
const N = (c, o = {}) => ({ text: c, ...o });

function snippet(it, w = 35) {
  const col = it.sev === 'R' ? 'red' : 'blue';
  if (it.whole) {
    const ex = it.text.length > 130 ? it.text.slice(0, 130) + '…' : it.text;
    return { orig: [{ text: ex, color: col, bold: true }], sugg: [{ text: it.rep || '개별 작성', color: col, bold: true }] };
  }
  const t = it.text, s = it.s, e = it.e;
  const pre = (s > w ? '…' : '') + t.slice(Math.max(0, s - w), s);
  const post = t.slice(e, e + w) + (e + w < t.length ? '…' : '');
  const mid = t.slice(s, e);
  const orig = [N(pre), { text: mid, color: col, bold: true }, N(post)];
  let sugg;
  if (it.rep == null) sugg = [{ text: '(해당 부분을 다듬어 다시 작성)', color: col, bold: true }];
  else if (it.rep === '') sugg = [N(pre), { text: '[삭제]', color: col, bold: true }, N(post)];
  else if (t.startsWith('(') || it.repOnly) sugg = [{ text: it.rep, color: col, bold: true }];
  else sugg = [N(pre), { text: it.rep, color: col, bold: true }, N(post)];
  return { orig, sugg };
}

export function buildModel({ check, rec, guide, fileName, classLabel }) {
  const Y = check.year;
  const res = check.results;
  const blocks = [];
  const nStu = res.length;
  const red = res.reduce((a, r) => a + (r.red || 0), 0), blue = res.reduce((a, r) => a + (r.blue || 0), 0);
  blocks.push({ t: 'title', runs: [N(`학교생활기록부 점검 결과 — ${classLabel} (${nStu}명) · ${Y}학년도 기록`)] });
  blocks.push({ t: 'p', runs: [N(`점검 기준: ${Y}학년도 학교생활기록부 기재요령(${guide.level}) · 점검 자료: ${fileName}${rec.printDate ? ` (${rec.printDate.y}.${String(rec.printDate.m).padStart(2, '0')}.${String(rec.printDate.d).padStart(2, '0')}. 출력본)` : ''}`, { color: 'gray' })] });
  blocks.push({ t: 'p', runs: [R(`반드시 수정 ${red}건`), N('  ·  '), B(`수정 권장 ${blue}건`)] });
  blocks.push({ t: 'h1', text: '표시 방법' });
  blocks.push({ t: 'p', runs: [R('반드시 수정'), N(' — 기재 금지 위반, 입력 누락, 사실 오류, 명백한 맞춤법·띄어쓰기 오류')] });
  blocks.push({ t: 'p', runs: [B('수정 권장'), N(' — 띄어쓰기·표기 통일, 어색한 표현, 추측성·과장 표현, 학생 간 동일 문장')] });
  blocks.push({ t: 'p', runs: [N('‘원문’ 칸에서는 고칠 부분을, ‘수정 제안’ 칸에서는 바꿀 문구를 같은 색 굵은 글씨로 표시했습니다. 사유 끝의 쪽 번호는 업로드한 기재요령 PDF의 쪽입니다.')] });
  blocks.push({ t: 'h1', text: '먼저 알아 둘 점' });
  const notes = [
    [`점검 범위: ${Y}학년도 기록만 `, `봤습니다(학생별로 ${Y}학년도에 해당하는 학년을 자동으로 찾음). 다른 학년도 기록은 제외했습니다.`],
    ['자동 점검의 한계: ', '이 결과는 규칙에 따른 1차 점검입니다. 문장의 뜻이 바뀌는 어휘 오류, 사실과 다른 내용 등은 담당 교사가 원문을 읽고 확인해야 합니다.'],
    ['PDF 줄바꿈 위치의 띄어쓰기는 판정하지 않았습니다. ', '출력본은 줄 끝에서 공백이 사라지므로, 줄이 바뀌는 지점의 띄어쓰기는 나이스 원문에서 확인해 주세요.'],
    ['글자 수 한도: ', Object.entries({ '창체 영역별': guide.limits.자율, '세특 과목별': guide.limits.세특, '행동특성 및 종합의견': guide.limits.행특 }).map(([k, v]) => `${k} ${v}자`).join(', ') + (guide.foundKeys.length ? ' (기재요령에서 읽음)' : ' (기본값)')],
  ];
  if (check.customCount) notes.push(['직접 등록한 규칙: ', `${check.customCount}개를 함께 적용했습니다(사유 앞에 ‘[직접 등록]’ 표시).`]);
  for (const [b, t] of notes) blocks.push({ t: 'p', runs: [N('• '), N(b, { bold: true }), N(t)] });
  const skipped = res.filter(r => r.skipped);
  if (skipped.length) blocks.push({ t: 'p', runs: [N('• '), N('점검 제외: ', { bold: true }), N(skipped.map(r => `${r.name}(${r.skipped})`).join(', '))] });

  // 요약표
  blocks.push({ t: 'h1', text: '학생별 요약' });
  blocks.push({
    t: 'table', widths: [6, 14, 10, 10, 60], header: ['번호', '성명', '반드시 수정', '수정 권장', '반드시 수정 항목 요지'],
    rows: res.map((r, i) => {
      const reds = [];
      for (const it of r.items.filter(x => x.sev === 'R')) {
        let w = (it.text || '').startsWith('(') ? '공란' : it.why.split(/[—:(.]/)[0].trim();
        if (w.length > 22) w = w.slice(0, 22) + '…';
        const k = `${it.lab.replace(/^\d학년 /, '')} ${w}`;
        if (!reds.includes(k)) reds.push(k);
      }
      return [[[N(String(r.num || i + 1))]], [[N(r.name)]], [[r.red ? R(String(r.red)) : N('0')]], [[r.blue ? B(String(r.blue)) : N('0')]], [[N(r.skipped ? `(점검 제외) ${r.skipped}` : reds.join(' / ') || '-', { size: 's' })]]];
    }),
  });

  // 반복 문구
  const cnt = new Map();
  for (const r of res) for (const it of r.items) {
    if (it.whole || (it.text || '').startsWith('(')) continue;
    const frag = it.text.slice(it.s, it.e);
    const k = it.why + '\u0000' + frag;
    if (!cnt.has(k)) cnt.set(k, { frag, why: it.why, sev: it.sev, n: 0, names: new Set() });
    const c = cnt.get(k); c.n++; c.names.add(r.name);
  }
  const common = [...cnt.values()].filter(c => c.names.size >= 3).sort((a, b) => b.n - a.n).slice(0, 25);
  if (common.length) {
    blocks.push({ t: 'h1', text: '여러 학생에게 반복되는 문구' });
    blocks.push({ t: 'p', runs: [N('같은 문구가 여러 학생 기록에 들어 있어, 공통 문안을 한 번 고치면 한꺼번에 해결됩니다. 학생별 표에도 모두 포함되어 있습니다.')] });
    blocks.push({ t: 'table', widths: [40, 10, 50], header: ['문구', '건수', '사유'], rows: common.map(c => [[[c.sev === 'R' ? R(c.frag) : B(c.frag)]], [[N(`${c.n}건`)]], [[N(c.why)]]]) });
  }

  // 학생별
  res.forEach((r, i) => {
    blocks.push({ t: 'break' });
    blocks.push({ t: 'h1', text: `${r.num || i + 1}. ${r.name}` });
    if (r.skipped) { blocks.push({ t: 'p', runs: [N(`점검 제외: ${r.skipped}`)] }); return; }
    blocks.push({ t: 'p', runs: [R(`반드시 수정 ${r.red}건`), N('  ·  '), B(`수정 권장 ${r.blue}건`)] });
    if (!r.items.length) { blocks.push({ t: 'p', runs: [N('규칙에 걸린 항목이 없습니다.')] }); return; }
    blocks.push({
      t: 'table', widths: [13, 34, 30, 23], header: ['영역', '원문', '수정 제안', '사유'],
      rows: r.items.map(it => {
        const { orig, sugg } = snippet(it);
        const col = it.sev === 'R' ? 'red' : 'blue';
        return [
          [[N(it.lab, { size: 's' })], [{ text: it.sev === 'R' ? '반드시 수정' : '수정 권장', color: col, bold: true, size: 's' }]],
          [orig], [sugg],
          [[N(it.why + (it.cite ? ` (기재요령 p.${it.cite})` : ''), { size: 's' })]],
        ];
      }),
    });
  });
  return { blocks, title: `생기부 점검결과 ${classLabel} ${Y}학년도` };
}
