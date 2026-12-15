// 기재요령 PDF(페이지 텍스트) → 학년도, 학교급, 글자 수 한도, 근거 쪽 찾기
export const DEFAULT_LIMITS = {
  자율: 500, 동아리: 500, 진로: 500, 봉사: 50,
  자유진로탐색: 1000, 자유주제선택: 1000, 자유예술체육: 1000, 자유동아리: 1000,
  세특: 500, 개인세특: 500, 독서공통: 500, 독서과목: 250, 행특: 300, enterBytes: 1,
};

const num = s => +String(s).replace(/,/g, '');

export function analyzeGuide(pageTexts) {
  const head = pageTexts.slice(0, 3).join('\n');
  const ym = head.match(/(20\d{2})\s*학년도/);
  const level = /고등학교/.test(head) ? '고등학교' : /초등학교/.test(head) ? '초등학교' : '중학교';
  const limitIdx = pageTexts.findIndex(t => /영역별 입력 가능 최대 글자수/.test(t) && /행동특성/.test(t) && /\d+자/.test(t));
  const found = {};
  if (limitIdx >= 0) {
    const t = pageTexts[limitIdx].replace(/\s+/g, ' ');
    const cha = t.split(/자유학기|일상생활/)[0];
    const grab = (key, re, src = t) => { const m = src.match(re); if (m) found[key] = num(m[1]); };
    grab('자율', /자율[･·・]?(?:자치)?활동[^0-9]{0,40}?([\d,]+)자/, cha);
    grab('동아리', /동아리활동 특기사항 ([\d,]+)자/, cha);
    grab('진로', /진로활동 특기사항 ([\d,]+)자/, cha);
    grab('봉사', /실적별 ([\d,]+)자/);
    grab('자유진로탐색', /진로탐색활동 특기사항 ([\d,]+)자/);
    grab('자유주제선택', /주제선택활동 특기사항 ([\d,]+)자/);
    grab('자유예술체육', /예술[･·・]?체육활동 특기사항 ([\d,]+)자/);
    const free = t.split(/자유학기활동상황/)[1] || '';
    grab('자유동아리', /동아리활동 특기사항 ([\d,]+)자/, free);
    grab('세특', /과목별 세부능력 및 특기사항 과목별 ([\d,]+)자/);
    grab('개인세특', /개인별 세부능력 및 특기사항 ([\d,]+)자/);
    grab('독서공통', /공통 ([\d,]+)자/);
    const rd = t.split(/독서활동상황/)[1] || '';
    grab('독서과목', /과목별 ([\d,]+)자/, rd);
    const hg = t.split(/9\.\s*행동특성/)[1] || t;
    grab('행특', /종합의견 ([\d,]+)자/, hg);
    grab('enterBytes', /엔터\(Enter\)는 (\d)\s*Byte/);
  }
  const limits = { ...DEFAULT_LIMITS, ...found };
  return {
    year: ym ? +ym[1] : null, level, limitPage: limitIdx >= 0 ? limitIdx + 1 : null,
    limits, foundKeys: Object.keys(found), pageCount: pageTexts.length,
  };
}

// 근거 쪽 찾기: 규칙 종류별 검색어
const CITE = {
  mandatory: [/특기사항은 모든 학생에 대해 입력/],
  hope: [/기재 누락과 구분/],
  hang: [/행동특성 및 종합의견은?[^.]{0,60}(모든 학생|입력한다)/],
  contest: [/[‘'"]대회[’'"]라는 용어/],
  org: [/기관명/],
  brand: [/상호명/],
  eng: [/영문/],
  noun: [/명사형/],
  special: [/특수문자/],
  disease: [/질병명/],
  officer: [/재임기간/, /임원/],
  parent: [/부모/],
  lang: [/어학/],
  private: [/사교육/],
  outside: [/교외/],
  identical: [/학생 간에 동일/, /동일한 경우/],
  limit: [/영역별 입력 가능 최대 글자수/],
  correct: [/이전 학년도/],
};

export function findCite(pageTexts, kind) {
  if (!pageTexts || !CITE[kind]) return null;
  for (const re of CITE[kind]) {
    // 목차(앞 12쪽) 다음부터 찾기
    for (let i = 12; i < pageTexts.length; i++) if (re.test(pageTexts[i])) return i + 1;
    for (let i = 0; i < Math.min(12, pageTexts.length); i++) if (re.test(pageTexts[i])) return i + 1;
  }
  return null;
}
