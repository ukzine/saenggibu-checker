// 문서 모델 → DOCX / HWPX (JSZip 사용, 브라우저·Node 공용)
import { HEADER, SEC_HEAD, SECPR, CONTENT_HPF, CONTAINER } from './hwpx-template.js';

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  // XML 1.0에서 허용되지 않는 제어 문자 제거
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F⁣]/g, '');
const COLORS = { red: 'D00000', blue: '004EC9', gray: '555555' };
const SIZES = { title: 16, h1: 13, h2: 11, p: 10, cell: 9, s: 8.5 };

// ───────────────────────── DOCX ─────────────────────────
function dRun(r, base) {
  const sz = Math.round((r.size === 's' ? SIZES.s : base) * 2);
  const pr = [`<w:rFonts w:ascii="맑은 고딕" w:hAnsi="맑은 고딕" w:eastAsia="맑은 고딕"/>`];
  if (r.bold) pr.push('<w:b/>');
  if (r.color) pr.push(`<w:color w:val="${COLORS[r.color]}"/>`);
  pr.push(`<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>`);
  return `<w:r><w:rPr>${pr.join('')}</w:rPr><w:t xml:space="preserve">${esc(r.text)}</w:t></w:r>`;
}
function dPara(runs, base, opt = {}) {
  const ppr = `<w:pPr>${opt.keepNext ? '<w:keepNext/>' : ''}<w:spacing w:before="${opt.before || 0}" w:after="${opt.after ?? 60}"/></w:pPr>`;
  return `<w:p>${ppr}${runs.map(r => dRun(r, base)).join('')}</w:p>`;
}
export async function toDocx(JSZip, model) {
  const W = 15138; // A4 가로 본문 폭(twip)
  const body = [];
  for (const b of model.blocks) {
    if (b.t === 'title') body.push(dPara(b.runs.map(r => ({ ...r, bold: true })), SIZES.title, { after: 120 }));
    else if (b.t === 'h1') body.push(dPara([{ text: b.text, bold: true }], SIZES.h1, { before: 200, after: 80, keepNext: true }));
    else if (b.t === 'h2') body.push(dPara([{ text: b.text, bold: true }], SIZES.h2, { before: 120, after: 60, keepNext: true }));
    else if (b.t === 'p') body.push(dPara(b.runs, SIZES.p));
    else if (b.t === 'break') body.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
    else if (b.t === 'table') {
      const sum = b.widths.reduce((a, c) => a + c, 0);
      const ws = b.widths.map(w => Math.round(W * w / sum));
      const cell = (paras, w, hdr) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${hdr ? '<w:shd w:val="clear" w:color="auto" w:fill="E8ECF4"/>' : ''}</w:tcPr>${paras.map(p => dPara(p, SIZES.cell, { after: 20 })).join('')}</w:tc>`;
      const head = `<w:tr><w:trPr><w:tblHeader/></w:trPr>${b.header.map((h, i) => cell([[{ text: h, bold: true }]], ws[i], true)).join('')}</w:tr>`;
      const rows = b.rows.map(r => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${r.map((c, i) => cell(c, ws[i], false)).join('')}</w:tr>`).join('');
      const bd = t => `<w:${t} w:val="single" w:sz="4" w:space="0" w:color="808080"/>`;
      body.push(`<w:tbl><w:tblPr><w:tblW w:w="${W}" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(bd).join('')}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${ws.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${head}${rows}</w:tbl>`);
      body.push(dPara([{ text: '' }], SIZES.p));
    }
  }
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="850" w:right="850" w:bottom="850" w:left="850" w:header="425" w:footer="425" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="맑은 고딕" w:hAnsi="맑은 고딕" w:eastAsia="맑은 고딕" w:cs="맑은 고딕"/><w:sz w:val="20"/><w:lang w:val="ko-KR" w:eastAsia="ko-KR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="60" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`;
  const zip = new JSZip();
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`);
  zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  zip.file('word/_rels/document.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
  zip.file('word/document.xml', doc);
  zip.file('word/styles.xml', styles);
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

// ───────────────────────── HWPX ─────────────────────────
const CHAR_FIELDS = `<hh:fontRef hangul="1" latin="1" hanja="1" japanese="1" other="1" symbol="1" user="1"/><hh:ratio hangul="100" latin="100" hanja="100" japanese="100" other="100" symbol="100" user="100"/><hh:spacing hangul="0" latin="0" hanja="0" japanese="0" other="0" symbol="0" user="0"/><hh:relSz hangul="100" latin="100" hanja="100" japanese="100" other="100" symbol="100" user="100"/><hh:offset hangul="0" latin="0" hanja="0" japanese="0" other="0" symbol="0" user="0"/>`;
const BORDER = (id, line, fill) => `<hh:borderFill id="${id}" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0"><hh:slash type="NONE" Crooked="0" isCounter="0"/><hh:backSlash type="NONE" Crooked="0" isCounter="0"/>${['left', 'right', 'top', 'bottom'].map(s => `<hh:${s}Border type="${line ? 'SOLID' : 'NONE'}" width="0.12 mm" color="#808080"/>`).join('')}${fill ? `<hc:fillBrush><hc:winBrush faceColor="${fill}" hatchColor="#000000" alpha="0"/></hc:fillBrush>` : ''}</hh:borderFill>`;

export async function toHwpx(JSZip, model) {
  const chars = new Map();
  const cid = (r, base) => {
    const size = r.size === 's' ? SIZES.s : base;
    const key = `${size}|${r.bold ? 1 : 0}|${r.color || ''}`;
    if (!chars.has(key)) chars.set(key, { id: chars.size, size, bold: !!r.bold, color: r.color ? '#' + COLORS[r.color] : '#000000' });
    return chars.get(key).id;
  };
  cid({}, SIZES.p); // id 0 = 기본
  const TW = 53858; // A4 세로, 좌우 여백 10mm 본문 폭(HWPUNIT)
  const run = (r, base) => `<hp:run charPrIDRef="${cid(r, base)}"><hp:t>${esc(r.text)}</hp:t></hp:run>`;
  const para = (runs, base, extra = '') => `<hp:p paraPrIDRef="8" styleIDRef="0"${extra}>${runs.map(r => run(r, base)).join('') || `<hp:run charPrIDRef="0"/>`}</hp:p>`;
  let tblId = 2000;
  const out = [];
  let first = true;
  for (const b of model.blocks) {
    let xml = '';
    if (b.t === 'title') xml = para(b.runs.map(r => ({ ...r, bold: true })), SIZES.title);
    else if (b.t === 'h1') xml = para([{ text: b.text, bold: true }], SIZES.h1);
    else if (b.t === 'h2') xml = para([{ text: b.text, bold: true }], SIZES.h2);
    else if (b.t === 'p') xml = para(b.runs, SIZES.p);
    else if (b.t === 'break') { out.push({ pageBreak: true }); continue; }
    else if (b.t === 'table') {
      const sum = b.widths.reduce((a, c) => a + c, 0);
      const ws = b.widths.map(w => Math.floor(TW * w / sum));
      ws[ws.length - 1] += TW - ws.reduce((a, c) => a + c, 0);
      const all = [b.header.map(h => [[{ text: h, bold: true }]]), ...b.rows];
      const rowsXml = all.map((row, ri) => `<hp:tr>${row.map((cell, ci) => `<hp:tc name="" header="${ri === 0 ? 1 : 0}" hasMargin="0" protect="0" editable="0" dirty="0" borderFillIDRef="${ri === 0 ? 4 : 3}"><hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="TOP" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">${cell.map(p => para(p, SIZES.cell)).join('')}</hp:subList><hp:cellAddr colAddr="${ci}" rowAddr="${ri}"/><hp:cellSpan colSpan="1" rowSpan="1"/><hp:cellSz width="${ws[ci]}" height="1000"/><hp:cellMargin left="283" right="283" top="141" bottom="141"/></hp:tc>`).join('')}</hp:tr>`).join('');
      xml = `<hp:p paraPrIDRef="8" styleIDRef="0"><hp:run charPrIDRef="0"><hp:tbl id="${tblId++}" zOrder="0" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="1" rowCnt="${all.length}" colCnt="${ws.length}" cellSpacing="0" borderFillIDRef="3" noShading="0"><hp:sz width="${TW}" widthRelTo="ABSOLUTE" height="${1000 * all.length}" heightRelTo="ABSOLUTE" protect="0"/><hp:pos treatAsChar="0" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/><hp:outMargin left="0" right="0" top="0" bottom="600"/><hp:inMargin left="283" right="283" top="141" bottom="141"/>${rowsXml}</hp:tbl></hp:run></hp:p>`;
    }
    out.push({ xml });
  }
  // 첫 문단에 구역 설정(secPr)을 넣고, 쪽 나눔은 다음 문단의 pageBreak로
  let pendingBreak = false;
  const paras = [];
  for (const o of out) {
    if (o.pageBreak) { pendingBreak = true; continue; }
    let xml = o.xml;
    if (first) { xml = xml.replace(/<hp:run charPrIDRef="(\d+)">/, (m, id) => `<hp:run charPrIDRef="${id}">${SECPR}`); first = false; }
    if (pendingBreak) { xml = xml.replace('<hp:p paraPrIDRef="8" styleIDRef="0"', '<hp:p paraPrIDRef="8" styleIDRef="0" pageBreak="1"'); pendingBreak = false; }
    paras.push(xml);
  }
  const section = `${SEC_HEAD}\n${paras.join('\n')}\n</hs:sec>`;
  const charXml = `<hh:charProperties itemCnt="${chars.size}">${[...chars.values()].map(c => `<hh:charPr id="${c.id}" height="${Math.round(c.size * 100)}" textColor="${c.color}" shadeColor="none" useFontSpace="0" useKerning="0" symMark="NONE" borderFillIDRef="1"${c.bold ? ' bold="1"' : ''}>${CHAR_FIELDS}${c.bold ? '<hh:bold/>' : ''}</hh:charPr>`).join('')}</hh:charProperties>`;
  const borderXml = `<hh:borderFills itemCnt="4">${BORDER(1, false)}${BORDER(2, true)}${BORDER(3, true)}${BORDER(4, true, '#E8ECF4')}</hh:borderFills>`;
  const header = HEADER.replace('<!--BORDERFILLS-->', borderXml).replace('<!--CHARPROPS-->', charXml);
  const zip = new JSZip();
  zip.file('mimetype', 'application/hwp+zip', { compression: 'STORE' });
  zip.file('META-INF/container.xml', CONTAINER);
  zip.file('Contents/content.hpf', CONTENT_HPF);
  zip.file('Contents/header.xml', header);
  zip.file('Contents/section0.xml', section);
  zip.file('Preview/PrvText.txt', model.title);
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', mimeType: 'application/hwp+zip' });
}
