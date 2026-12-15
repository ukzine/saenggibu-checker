// PDF → 페이지별 표 행/텍스트 줄 추출 (pdf.js 사용, 브라우저·Node 공용)
// pdfplumber의 "lines" 표 인식 방식을 단순화해 옮긴 것.

const TOL = 3;

function mulMat(m, n) {
  return [
    m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}
function apply(m, x, y) { return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; }

// 그리기 명령에서 가로/세로 선분 추출
function collectEdges(opList, OPS, H) {
  const edges = [];
  let ctm = [1, 0, 0, 1, 0, 0];
  const stack = [];
  const addSeg = (x0, y0, x1, y1) => {
    const [ax, ay] = apply(ctm, x0, y0);
    const [bx, by] = apply(ctm, x1, y1);
    const t0 = H - ay, t1 = H - by;
    if (Math.abs(t0 - t1) < 1) edges.push({ o: 'h', x0: Math.min(ax, bx), x1: Math.max(ax, bx), y: (t0 + t1) / 2 });
    else if (Math.abs(ax - bx) < 1) edges.push({ o: 'v', y0: Math.min(t0, t1), y1: Math.max(t0, t1), x: (ax + bx) / 2 });
  };
  const addRect = (x, y, w, h) => {
    const [ax, ay] = apply(ctm, x, y);
    const [bx, by] = apply(ctm, x + w, y + h);
    const X0 = Math.min(ax, bx), X1 = Math.max(ax, bx);
    const T0 = H - Math.max(ay, by), T1 = H - Math.min(ay, by);
    if (T1 - T0 <= 2.5) edges.push({ o: 'h', x0: X0, x1: X1, y: (T0 + T1) / 2 });
    else if (X1 - X0 <= 2.5) edges.push({ o: 'v', y0: T0, y1: T1, x: (X0 + X1) / 2 });
    else {
      edges.push({ o: 'h', x0: X0, x1: X1, y: T0 }, { o: 'h', x0: X0, x1: X1, y: T1 });
      edges.push({ o: 'v', y0: T0, y1: T1, x: X0 }, { o: 'v', y0: T0, y1: T1, x: X1 });
    }
  };
  const { fnArray, argsArray } = opList;
  for (let i = 0; i < fnArray.length; i++) {
    const fn = fnArray[i], args = argsArray[i];
    if (fn === OPS.save) stack.push(ctm.slice());
    else if (fn === OPS.restore) ctm = stack.pop() || [1, 0, 0, 1, 0, 0];
    else if (fn === OPS.transform) ctm = mulMat(ctm, args);
    else if (fn === OPS.constructPath) {
      const ops = args[0], coords = args[1];
      let k = 0, cx = 0, cy = 0, sx = 0, sy = 0;
      for (const op of ops) {
        if (op === OPS.rectangle) { addRect(coords[k], coords[k + 1], coords[k + 2], coords[k + 3]); k += 4; }
        else if (op === OPS.moveTo) { cx = sx = coords[k]; cy = sy = coords[k + 1]; k += 2; }
        else if (op === OPS.lineTo) { const nx = coords[k], ny = coords[k + 1]; addSeg(cx, cy, nx, ny); cx = nx; cy = ny; k += 2; }
        else if (op === OPS.curveTo) { cx = coords[k + 4]; cy = coords[k + 5]; k += 6; }
        else if (op === OPS.curveTo2 || op === OPS.curveTo3) { cx = coords[k + 2]; cy = coords[k + 3]; k += 4; }
        else if (op === OPS.closePath) { addSeg(cx, cy, sx, sy); cx = sx; cy = sy; }
      }
    }
  }
  return edges;
}

function cluster(values, tol) {
  const sorted = [...new Set(values)].sort((a, b) => a - b);
  const map = new Map();
  let group = [];
  const flush = () => { if (!group.length) return; const avg = group.reduce((s, v) => s + v, 0) / group.length; group.forEach(v => map.set(v, avg)); group = []; };
  for (const v of sorted) { if (group.length && v - group[group.length - 1] > tol) flush(); group.push(v); }
  flush();
  return map;
}

function mergeEdges(edges) {
  const hs = edges.filter(e => e.o === 'h' && e.x1 - e.x0 >= 2);
  const vs = edges.filter(e => e.o === 'v' && e.y1 - e.y0 >= 2);
  const hy = cluster(hs.map(e => e.y), TOL), vx = cluster(vs.map(e => e.x), TOL);
  hs.forEach(e => { e.y = hy.get(e.y); });
  vs.forEach(e => { e.x = vx.get(e.x); });
  const join = (list, key, a, b) => {
    const by = new Map();
    for (const e of list) { const k = e[key].toFixed(1); if (!by.has(k)) by.set(k, []); by.get(k).push(e); }
    const out = [];
    for (const group of by.values()) {
      group.sort((p, q) => p[a] - q[a]);
      let cur = { ...group[0] };
      for (const e of group.slice(1)) {
        if (e[a] <= cur[b] + TOL) cur[b] = Math.max(cur[b], e[b]);
        else { out.push(cur); cur = { ...e }; }
      }
      out.push(cur);
    }
    return out;
  };
  return { hs: join(hs, 'y', 'x0', 'x1'), vs: join(vs, 'x', 'y0', 'y1') };
}

function findCells(hs, vs) {
  const pts = new Map(); // key "x|y" -> {x,y,h:Set,v:Set}
  hs.forEach((h, hi) => vs.forEach((v, vi) => {
    if (v.x >= h.x0 - TOL && v.x <= h.x1 + TOL && h.y >= v.y0 - TOL && h.y <= v.y1 + TOL) {
      const key = v.x.toFixed(1) + '|' + h.y.toFixed(1);
      if (!pts.has(key)) pts.set(key, { x: v.x, y: h.y, h: new Set(), v: new Set() });
      const p = pts.get(key); p.h.add(hi); p.v.add(vi);
    }
  }));
  const list = [...pts.values()].sort((a, b) => a.y - b.y || a.x - b.x);
  const byKey = pts;
  const share = (A, B) => { for (const x of A) if (B.has(x)) return true; return false; };
  const cells = [];
  for (const p of list) {
    const below = list.filter(q => Math.abs(q.x - p.x) < 0.5 && q.y > p.y + 0.5).sort((a, b) => a.y - b.y);
    const right = list.filter(q => Math.abs(q.y - p.y) < 0.5 && q.x > p.x + 0.5).sort((a, b) => a.x - b.x);
    let found = null;
    outer: for (const b of below) {
      if (!share(p.v, b.v)) continue;
      for (const r of right) {
        if (!share(p.h, r.h)) continue;
        const br = byKey.get(r.x.toFixed(1) + '|' + b.y.toFixed(1));
        if (br && share(br.h, b.h) && share(br.v, r.v)) { found = { x0: p.x, top: p.y, x1: r.x, bottom: b.y }; break outer; }
      }
    }
    if (found) cells.push(found);
  }
  return cells;
}

function groupTables(cells) {
  const parent = cells.map((_, i) => i);
  const find = i => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const corners = new Map();
  cells.forEach((c, i) => {
    for (const [x, y] of [[c.x0, c.top], [c.x1, c.top], [c.x0, c.bottom], [c.x1, c.bottom]]) {
      const k = x.toFixed(1) + '|' + y.toFixed(1);
      if (corners.has(k)) parent[find(i)] = find(corners.get(k)); else corners.set(k, i);
    }
  });
  const groups = new Map();
  cells.forEach((c, i) => { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(c); });
  return [...groups.values()];
}

// 텍스트 조각 → 글자 단위 상자
function textChars(tc, H) {
  const chars = [];
  for (const it of tc.items) {
    if (!it.str) continue;
    const [a, b, c, d, e, f] = it.transform;
    const size = Math.hypot(c, d) || Math.abs(d) || 10;
    const n = [...it.str].length;
    const w = it.width / Math.max(n, 1);
    const top = H - f - size * 0.8, bottom = H - f + size * 0.2;
    [...it.str].forEach((ch, k) => chars.push({ ch, x0: e + k * w, x1: e + (k + 1) * w, top, bottom, size }));
  }
  return chars;
}

function charsToText(chars) {
  if (!chars.length) return '';
  const sorted = [...chars].sort((a, b) => a.top - b.top);
  const lines = [];
  for (const c of sorted) {
    const mid = (c.top + c.bottom) / 2;
    const line = lines.find(L => Math.abs(L.mid - mid) < 3);
    if (line) line.cs.push(c); else lines.push({ mid, cs: [c] });
  }
  lines.sort((a, b) => a.mid - b.mid);
  return lines.map(L => {
    L.cs.sort((a, b) => a.x0 - b.x0);
    let s = '', prev = null;
    for (const c of L.cs) {
      if (prev && c.ch !== ' ' && !s.endsWith(' ') && c.x0 - prev.x1 > c.size * 0.25) s += ' ';
      s += c.ch; prev = c;
    }
    return s.replace(/\s{2,}/g, ' ').trim();
  }).filter(Boolean).join('\n');
}

export async function parsePdf(pdfjs, data, onProgress) {
  const doc = await pdfjs.getDocument({ data, isEvalSupported: false, useSystemFonts: true, ...(globalThis.PDFJS_OPTS || {}) }).promise;
  const pages = [];
  for (let pn = 1; pn <= doc.numPages; pn++) {
    const page = await doc.getPage(pn);
    const vp = page.getViewport({ scale: 1 });
    const H = vp.height, W = vp.width;
    const [tc, ops] = await Promise.all([page.getTextContent(), page.getOperatorList()]);
    const chars = textChars(tc, H);
    const { hs, vs } = mergeEdges(collectEdges(ops, pdfjs.OPS, H));
    const cells = findCells(hs, vs);
    const tables = groupTables(cells);
    const used = new Set();
    const items = [];
    const inBox = (c, b) => { const cx = (c.x0 + c.x1) / 2, cy = (c.top + c.bottom) / 2; return cx >= b.x0 && cx <= b.x1 && cy >= b.top && cy <= b.bottom; };
    for (const t of tables) {
      const xs = [...new Set(t.map(c => c.x0.toFixed(1)))].map(Number).sort((a, b) => a - b);
      const tops = [...new Set(t.map(c => c.top.toFixed(1)))].map(Number).sort((a, b) => a - b);
      const bbox = { x0: Math.min(...t.map(c => c.x0)), x1: Math.max(...t.map(c => c.x1)), top: Math.min(...t.map(c => c.top)), bottom: Math.max(...t.map(c => c.bottom)) };
      for (const top of tops) {
        const rowCells = t.filter(c => Math.abs(c.top - top) < 0.5);
        const row = xs.map(x => {
          const cell = rowCells.find(c => Math.abs(c.x0 - x) < 0.5);
          if (!cell) return '';
          const cs = chars.filter((ch, i) => { if (inBox(ch, cell)) { used.add(i); return true; } return false; });
          return charsToText(cs);
        });
        items.push({ top, kind: 'T', cells: row, bbox });
      }
    }
    // 표 밖 텍스트
    const rest = chars.filter((c, i) => !used.has(i));
    const restLines = [];
    for (const c of rest.sort((a, b) => a.top - b.top)) {
      const L = restLines.find(L => Math.abs(L.top - c.top) < 3);
      if (L) L.cs.push(c); else restLines.push({ top: c.top, cs: [c] });
    }
    for (const L of restLines) {
      const text = charsToText(L.cs);
      if (text) items.push({ top: L.top, kind: 'L', text });
    }
    items.sort((a, b) => a.top - b.top);
    const footerY = H * 0.915;
    const footer = items.filter(it => it.top >= footerY);
    const body = items.filter(it => it.top < footerY);
    const footerText = footer.map(it => it.kind === 'T' ? it.cells.join(' ') : it.text).join(' ');
    items.length = 0; items.push(...body);
    pages.push({ n: pn, W, H, items, footerText, text: charsToText(chars) });
    if (onProgress) onProgress(pn, doc.numPages);
    page.cleanup();
  }
  return pages;
}

// 기재요령처럼 표 구조가 필요 없는 PDF: 페이지별 텍스트만
export async function pdfPageTexts(pdfjs, data, onProgress) {
  const doc = await pdfjs.getDocument({ data, isEvalSupported: false, useSystemFonts: true, ...(globalThis.PDFJS_OPTS || {}) }).promise;
  const out = [];
  for (let pn = 1; pn <= doc.numPages; pn++) {
    const page = await doc.getPage(pn);
    const tc = await page.getTextContent();
    let s = '';
    for (const it of tc.items) { s += it.str; if (it.hasEOL) s += '\n'; }
    out.push(s);
    if (onProgress) onProgress(pn, doc.numPages);
    page.cleanup();
  }
  return out;
}
