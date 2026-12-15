// 학년도 기준 점검 규칙
import { J } from './record.js';
import { findCite } from './guide.js';

// ── 문자열 규칙 ─────────────────────────────────────────────
// [정규식, 수정 문구(null=제안 없음, ''=삭제), 등급('R'|'B'), 사유, 근거 종류, 옵션]
// 옵션 junction:true → PDF 줄바꿈이 걸친 곳도 판정(금지어 등), 기본은 줄바꿈이 걸치면 건너뜀(띄어쓰기 오판 방지)
const P = [];
const add = (re, rep, sev, why, cite = null, opt = {}) => P.push({ re, rep, sev, why, cite, ...opt });

// 기재 금지·사실 확인
add(/체육\s?대회|합창\s?대회|[가-힣]{1,8}대회/g, null, 'R', '‘대회’라는 용어는 수상경력 외 항목에 입력할 수 없음. 시상 계획이 있는 행사라면 준비 과정·참가 사실도 기재하지 않음(학교 시상 계획 확인)', 'contest', { junction: true, exclude: /경진대회|대회의|대회장/ });
add(/(수상|입상|금상|은상|동상|장려상|우승|준우승|최우수상|우수상)(하|을|했|함|으로)/g, null, 'R', '수상 실적은 수상경력 외 항목에 기재할 수 없음 — 내용 확인', 'outside', { junction: true });
add(/토익|토플|TOEIC|TOEFL|TEPS|HSK|JLPT|한국사능력|자격증|[0-9]급 (?:취득|합격)|인증시험/g, null, 'R', '공인어학시험·인증·자격 관련 내용은 기재 불가', 'lang', { junction: true });
add(/어학연수|해외 ?봉사|해외 ?(?:캠프|체험|연수)/g, null, 'R', '해외 활동 실적은 기재 불가', 'outside', { junction: true });
add(/학원|과외|사교육/g, null, 'R', '사교육 유발·교외 활동 관련 내용은 기재 불가 — 확인', 'private', { junction: true, exclude: /학원(?:생활|폭력)/ });
add(/[0-9]+년간의? [가-힣]+ ?(?:경험|경력)/g, null, 'R', '학교교육계획 밖(교외·사교육) 경력을 암시하는 표현은 기재 불가 — 확인', 'outside', { junction: true });
add(/(아버지|어머니|부모님|아빠|엄마)(?:의|가|께서)? ?(?:직업|회사|사업|병원|의사|교수|변호사|공무원|대표)/g, null, 'R', '부모의 사회·경제적 지위를 암시하는 내용은 기재 불가', 'parent', { junction: true });
add(/장염|위염|독감|감기|코로나|우울증|공황|ADHD|틱 ?장애|천식|아토피|골절|수술|입원|당뇨|뇌전증|자폐/g, null, 'R', '학생의 질병명은 개인정보 — 기재하지 않음', 'disease', { junction: true });
add(/레고|유튜브|네이버|카카오|삼성|구글|넷플릭스|디즈니|스타벅스|맥도날드|로블록스|마인크래프트|미리캔버스|캔바|패들렛|챗\s?GPT|챗지피티|노션|인스타그램|틱톡|포켓몬|현대자동차|(?<![A-Za-z])(?:LG|SK)(?![A-Za-z])/g, null, 'R', '상호명(기업·상표명)은 기재 불가 — 일반 명칭으로', 'brand', { junction: true });
add(/[가-힣]{2,}(?:박물관|미술관|과학관|기념관|전시관|체험관|도서관|대학교|대학원|재단|협회|연구소|진흥원)/g, null, 'R', '구체적인 기관명은 기재 불가(교육관련기관 제외) — 일반 명칭으로', 'org', { junction: true, exclude: /^(?:진로|학교|교내|지역|시립|구립|과학|역사|민속|미술|전쟁|어린이|청소년|우리|인근|동네|공공|작은|마을|직업|종합|전문|생태|환경|자연|해양)/ });

// 사실·표현
add(/최상위권|상위권|하위권|[0-9]+등을|전교 ?[0-9]+등|성적이 (?:아주|매우)? ?(?:최상위|낮|높)/g, null, 'B', '성적 수준을 직접 언급하는 표현은 세특 취지에 맞지 않음', null, { junction: true });
add(/다른 학생들?보다|남들보다|친구들보다 (?:더|훨씬)|반에서 가장/g, null, 'B', '다른 학생과의 비교 표현 지양 — 해당 학생의 특성 중심으로', null);
add(/완벽(?:히|하게)|천재적|최고의/g, null, 'B', '과장된 표현 지양 — 관찰한 사실 중심으로', null);
add(/할 수 있을 것으로 (?:보임|생각됨)/g, '할 수 있음', 'B', '추측성 표현 대신 관찰한 사실로 서술', null);
add(/수 있는 것으로 보임/g, '수 있음', 'B', '추측성 표현 대신 관찰한 사실로 서술', null);
add(/([가-힣]+)한 것으로 보임/g, '$1함', 'B', '추측성 표현 대신 관찰한 사실로 서술', null);
add(/([가-힣]+)된 것으로 보임/g, '$1됨', 'B', '추측성 표현 대신 관찰한 사실로 서술', null);
add(/것으로 (?:보임|생각됨)|(?:우수|뛰어나|훌륭)해 보임|학생으로 보임/g, null, 'B', '추측성 표현 대신 관찰한 사실로 서술', null);
add(/노력이 필요함|부족한 부분이 많음|하지 않아 알아보기가 매우 어려움/g, null, 'B', '부정적 서술은 성장 가능성 중심으로 순화 권장', null);
add(/집착력/g, '끈기', 'B', '부정적으로 읽힐 수 있는 어휘', null);
add(/신부님|선생님|목사님|스님/g, m => (m === '선생님' ? '교사' : m.replace('님', '')), 'B', '객관적 문체 유지(존칭 지양, ‘선생님’은 ‘교사’)', null);

// 문장 호응(비문) — 학교 공통 문안에 자주 나오는 형태
add(/(탐색|확인|조사|분석|정리|비교) ?및 ?(소감문|보고서|활동지|감상문)(을|를) ?작성/g, (m) => m.replace(/(탐색|확인|조사|분석|정리|비교) ?및 ?/, '$1하고 ').replace(/(을|를) ?작성/, '$1 작성'), 'B', '비문: ‘~ 및 소감문을 작성’은 서술어 호응이 맞지 않음(‘~하고 소감문을 작성’)', null, { junction: true });
add(/에서의 볼 수 있는/g, '에서 볼 수 있는', 'B', '조사 오류: ‘에서의’ → ‘에서’', null, { junction: true });
add(/전문가를 연계, 상담제 및/g, '전문가와 연계한 상담 및', 'B', '비문(문장 성분 호응 오류)·‘상담제’ 의미 불명', null, { junction: true });
add(/쟁반 완성할 수 있는/g, '쟁반을 완성할 수 있는', 'B', '목적격 조사 누락', null, { junction: true });
add(/재능 발견과 분석과 발전 전략/g, '재능을 발견·분석하여 발전 전략', 'B', '비문: ‘~과 ~과’ 나열이 어색함', null, { junction: true });
add(/(개념|방정식|계획|태도|활동|측량기기|소감문) (익혀|익히는|풀고|세우는|수립하는|기를|활용해)/g, m => m.replace(' ', (/[가-힣]$/.test(m.split(' ')[0]) && (m.split(' ')[0].charCodeAt(m.split(' ')[0].length - 1) - 0xac00) % 28 ? '을 ' : '를 ')), 'B', '목적격 조사 누락', null, { junction: true });

// 맞춤법
const SP = [
  ['들어나', '드러나'], ['팜플렛', '팸플릿'], ['자선전', '자서전'], ['몇일', '며칠'], ['금새', '금세'], ['역활', '역할'],
  ['틈틈히', '틈틈이'], ['꼼꼼이', '꼼꼼히'], ['깨끗히', '깨끗이'], ['일일히', '일일이'], ['곰곰히', '곰곰이'], ['솔직이', '솔직히'],
  ['익숙치', '익숙지'], ['컨셉', '콘셉트'], ['애드거', '에드거'], ['엘빈 토플러', '앨빈 토플러'], ['스프트웨어', '소프트웨어'], ['컴타', '컵타'],
  ['정보을', '정보를'], ['어떻해', '어떡해'], ['않되', '안 되'], ['되요', '돼요'], ['왠만', '웬만'], ['설겆이', '설거지'],
];
for (const [a, b] of SP) add(new RegExp(a, 'g'), b, 'R', `맞춤법·표기: ‘${b}’`, null, { junction: true });
add(/들어 ?나(?=[게고는서며지])/g, '드러나', 'R', '맞춤법: ‘드러나다’', null, { junction: true });
add(/([가-힣]+)에 경청하/g, '$1을 경청하', 'A', '조사 오류: ‘경청하다’는 목적어(~을/를)를 취함', null);
add(/다는 느낀/g, '다고 느낀', 'A', '어미 오류(‘-다는 느낀’ → ‘-다고 느낀’)', null);

// 띄어쓰기(줄바꿈이 걸친 곳은 판정하지 않음)
const SPACE_R = [
  ['있을것', '있을 것'], ['할것', '할 것'], ['것같', '것 같'], ['뿐만아니라', '뿐만 아니라'], ['하는데 있어', '하는 데 있어'],
  ['여러가지', '여러 가지'], ['한가지', '한 가지'], ['두가지', '두 가지'], ['학교 생활', '학교생활'], ['잘 하', '잘하'], ['잘 함', '잘함'],
  ['주고 받', '주고받'], ['패러디 하', '패러디하'], ['재구성 하', '재구성하'], ['힘들어 하', '힘들어하'], ['흐뭇해 하', '흐뭇해하'], ['흐뭇해 함', '흐뭇해함'],
  ['기뻐 하', '기뻐하'], ['즐거워 하', '즐거워하'], ['어려워 하', '어려워하'], ['궂은 일', '궂은일'], ['길러야 겠', '길러야겠'], ['해야 겠', '해야겠'],
  ['자신 만의', '자신만의'], ['개성있', '개성 있'], ['특색있', '특색 있'], ['자신있', '자신 있'], ['의미있', '의미 있'], ['관심있', '관심 있'],
  ['책임감있', '책임감 있'], ['잘알고', '잘 알고'], ['잘모르', '잘 모르'], ['다시 한 번', '다시 한번'],
];
const SPACE_B = [
  ['수업시간', '수업 시간'], ['체육시간', '체육 시간'], ['이용시간', '이용 시간'], ['등장 인물', '등장인물'], ['기본 자세', '기본자세'],
  ['매 시간', '매시간'], ['상관 관계', '상관관계'], ['우리반', '우리 반'], ['관련분야', '관련 분야'], ['과학관련', '과학 관련'], ['건설관련', '건설 관련'],
  ['진로관련', '진로 관련'], ['진로특성', '진로 특성'], ['핵심 문구 보다', '핵심 문구보다'], ['정부회장선거', '정·부회장 선거'], ['학급회장선거', '학급 회장 선거'],
  ['학급부회장', '학급 부회장'], ['시각자료', '시각 자료'], ['연결지어', '연결 지어'], ['자기 주도적', '자기주도적'], ['해결방안', '해결 방안'], ['문제해결', '문제 해결'],
  ['기본개념', '기본 개념'], ['편지쓰기', '편지 쓰기'], ['생활모습', '생활 모습'], ['수업활동', '수업 활동'], ['감상보고서', '감상 보고서'], ['비평방식', '비평 방식'],
  ['문장구사력', '문장 구사력'], ['손 재능', '손재능'],
];
add(/([할될볼갈알줄])수(?!록)/g, '$1 수', 'A', '띄어쓰기: 의존 명사 ‘수’는 띄어 씀', null);
for (const [a, b] of SPACE_R) add(new RegExp(a, 'g'), b, 'A', `띄어쓰기: ‘${b}’`, null);
for (const [a, b] of SPACE_B) add(new RegExp(a, 'g'), b, 'B', `띄어쓰기: ‘${b}’`, null);
add(/([가-힣]{2,}) (처럼|마저|조차)(?=[는 ,.]|$)/g, '$1$2', 'A', '띄어쓰기: 조사는 앞말에 붙여 씀', null);
add(/([가-힣])\.([가-힣])/g, '$1. $2', 'B', '마침표 뒤 띄어쓰기 누락', null);
add(/ +([.,])/g, '$1', 'B', '문장부호 앞 공백', null);
add(/(\S) {2,}(\S)/g, '$1 $2', 'B', '공백이 두 칸 이상', null);

// 외래어
const LOAN = [['리드하', '주도하'], ['찬스', '기회'], ['인사이트', '통찰'], ['시너지', '상승효과'], ['마인드', '태도'], ['스마트한', '참신한'], ['디테일', '세부'], ['비하인드 스토리', '숨은 이야기'], ['사이즈', '치수'], ['타깃', '대상'], ['시그니처', '대표']];
for (const [a, b] of LOAN) add(new RegExp(a, 'g'), b, 'B', '외래어 대신 우리말 표현 권장', null);

const EN_ALLOW = new Set(['CEO', 'PD', 'UCC', 'IT', 'POP', 'CF', 'TV', 'PAPS', 'SNS', 'PPT', 'AI', 'cm', 'mm', 'km', 'kg', 'mL', 'ml', 'L', 'g', 'm', 'x', 'y', 'z', 'a', 'b', 'c', 'n', 'D', 'P']);

// ── 유틸 ─────────────────────────────────────────────────────
export function nbytes(t, enter = 1) { let n = 0; for (const ch of t) n += ch === '\n' ? enter : (ch.charCodeAt(0) > 127 ? 3 : 1); return n; }
function plain(raw) {
  const jpos = []; let t = '';
  for (const ch of raw) { if (ch === J) jpos.push(t.length); else t += ch; }
  return { t, jpos };
}
const crosses = (jpos, s, e) => jpos.some(p => p > s && p < e);

function areaKey(area) {
  if (/자율/.test(area)) return '자율';
  if (/동아리/.test(area)) return '동아리';
  if (/진로/.test(area)) return '진로';
  return null;
}

// ── 사용자 등록 규칙 ─────────────────────────────────────────
// {find, rep, sev, why} → 규칙. 찾을 문구의 띄어쓰기는 있어도 없어도 찾음(PDF 줄바꿈 대비).
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function customPattern(find) {
  // 글자 사이 어디든 띄어쓰기가 있어도 없어도 찾음 (예: ‘체육대회’ → ‘체육 대회’도)
  const chars = [...find.replace(/\s+/g, '')].map(escRe);
  return chars.length ? new RegExp(chars.join('\\s?'), 'g') : null;
}
export function compileCustom(list = []) {
  const out = [];
  for (const c of list) {
    const re = customPattern(c.find || '');
    if (!re || c.find.trim().length < 2) continue;
    const rep = (c.rep || '').trim();
    out.push({ re, rep: rep ? () => rep : null, exclude: { test: m => m === rep }, sev: c.sev === 'R' ? 'R' : 'B', why: `[직접 등록] ${c.why || '등록한 비문·표현'}`, cite: null, junction: true, custom: true });
  }
  return out;
}

// ── 점검 ─────────────────────────────────────────────────────
export function checkClass(rec, guideInfo, guidePages, customRules = []) {
  const RULES = [...compileCustom(customRules), ...P];
  const Y = guideInfo.year;
  const L = guideInfo.limits;
  const cite = k => (k ? findCite(guidePages, k) : null);
  const curY = rec.currentYear || Y;
  const results = [];
  // 학년 결정
  const targets = rec.students.map(st => {
    if (!st.currentGrade) return null;
    const g = st.currentGrade - (curY - Y);
    return g >= 1 && g <= st.currentGrade ? String(g) : null;
  });
  // 학생 간 전체 동일 판정용
  const ident = new Map();
  rec.students.forEach((st, si) => {
    const g = targets[si]; if (!g) return;
    for (const k of ['setuk', 'hang', 'cha']) st[k].forEach((e, i) => {
      if (e.grade !== g || e.area === '희망분야') return;
      const body = e.text.replaceAll(J, '').split(k === 'setuk' ? ':' : '\u0000').slice(-1)[0].replace(/\s/g, '');
      if (body.length < 25) return;
      const key = k + '|' + body;
      if (!ident.has(key)) ident.set(key, []);
      ident.get(key).push(si);
    });
  });

  rec.students.forEach((st, si) => {
    const g = targets[si];
    const items = [];
    const R = { name: st.name, cls: st.cls, num: st.num, grade: g, items };
    results.push(R);
    if (!g) { R.skipped = `${Y}학년도에 해당하는 학년 기록이 없음`; return; }
    const push = (o) => items.push({ ...o, sev: o.sev === 'A' ? 'R' : o.sev, cite: o.citeKind ? cite(o.citeKind) : null });
    const whole = (lab, text, sev, rep, why, citeKind) => push({ lab, text, s: 0, e: 0, whole: true, sev, rep, why, citeKind });

    // 1) 입력 누락
    const chaG = st.cha.filter(e => e.grade === g);
    if (!chaG.length && !st.hang.some(e => e.grade === g)) { R.skipped = `${g}학년 기록이 출력본에 없음`; return; }
    for (const e of chaG) {
      if (e.area === '희망분야') {
        if (!e.text.trim()) push({ lab: `${g}학년 진로활동 희망분야`, text: '(공란)', s: 0, e: 4, sev: 'R', rep: '진로희망 입력(정하지 못한 경우 ‘현재 진로희망 없음.’ 등)', why: '기재 누락과 구분하기 위해 진로희망을 정하지 못한 경우에도 입력함', citeKind: 'hope' });
        continue;
      }
      if (!e.text.trim()) push({ lab: `${g}학년 창체-${e.area}`, text: '(특기사항 공란)', s: 0, e: 9, sev: 'R', rep: (/자율/.test(e.area) ? '담임교사' : '담당교사') + '가 특기사항 입력', why: '창체 영역별 특기사항은 모든 학생에 대해 입력함', citeKind: 'mandatory' });
    }
    const hangG = st.hang.filter(e => e.grade === g);
    if (hangG.length && hangG.every(e => !e.text.trim())) push({ lab: `${g}학년 행동특성 및 종합의견`, text: '(공란)', s: 0, e: 4, sev: 'R', rep: '담임교사가 입력', why: '행동특성 및 종합의견은 모든 학생에 대해 입력함(학년말 마감 전 확인)', citeKind: 'hang' });

    // 2) 글자 수(Byte)
    const enter = L.enterBytes || 1;
    const sumBy = {};
    for (const e of chaG) { const k = areaKey(e.area); if (k && e.area !== '희망분야') sumBy[k] = (sumBy[k] || '') + e.text.replaceAll(J, ''); }
    for (const [k, t] of Object.entries(sumBy)) {
      const lim = L[k]; if (lim && nbytes(t, enter) > lim * 3) whole(`${g}학년 창체-${k}`, t, 'R', `${lim}자(${lim * 3}Byte) 이내로 줄이기`, `글자 수 초과: ${nbytes(t, enter)}Byte / 한도 ${lim * 3}Byte`, 'limit');
    }
    const hangT = hangG.map(e => e.text.replaceAll(J, '')).join('');
    if (hangT && nbytes(hangT, enter) > L.행특 * 3) whole(`${g}학년 행동특성 및 종합의견`, hangT, 'R', `${L.행특}자(${L.행특 * 3}Byte) 이내로 줄이기`, `글자 수 초과: ${nbytes(hangT, enter)}Byte / 한도 ${L.행특 * 3}Byte`, 'limit');
    for (const e of st.setuk.filter(e => e.grade === g)) {
      const body = e.text.replaceAll(J, '').split(':').slice(1).join(':');
      if (nbytes(body, enter) > L.세특 * 3) whole(`${g}학년 세특-${e.subj}`, e.text.replaceAll(J, ''), 'R', `${L.세특}자 이내로 줄이기`, `글자 수 초과: ${nbytes(body, enter)}Byte / 한도 ${L.세특 * 3}Byte`, 'limit');
    }

    // 3) 학생 간 전체 동일
    for (const k of ['setuk', 'hang', 'cha']) st[k].forEach(e => {
      if (e.grade !== g || e.area === '희망분야') return;
      const body = e.text.replaceAll(J, '').split(k === 'setuk' ? ':' : '\u0000').slice(-1)[0].replace(/\s/g, '');
      const others = (ident.get(k + '|' + body) || []).filter(o => o !== si).map(o => rec.students[o].name);
      if (!others.length) return;
      const lab = k === 'setuk' ? `${g}학년 세특-${e.subj}` : k === 'hang' ? `${g}학년 행동특성 및 종합의견` : `${g}학년 창체-${e.area}`;
      whole(lab, e.text.replaceAll(J, ''), k === 'hang' ? 'R' : 'B', '학생 개인의 활동·특성이 드러나도록 개별 작성', `전체 내용이 ${others.join(', ')} 학생과 글자 하나까지 같음`, 'identical');
    });

    // 4) 문장 단위 규칙
    const entries = [];
    for (const e of chaG) if (e.area !== '희망분야' && e.text) entries.push({ lab: `${g}학년 창체-${e.area}`, raw: e.text, kind: 'cha' });
      else if (e.area === '희망분야' && e.text) entries.push({ lab: `${g}학년 진로활동 희망분야`, raw: e.text, kind: 'hope' });
    for (const e of st.setuk.filter(e => e.grade === g)) entries.push({ lab: `${g}학년 세특-${e.subj}`, raw: e.text, kind: 'setuk' });
    for (const e of st.free.filter(e => e.grade === g)) entries.push({ lab: `${g}학년 자유학기-${e.area}`, raw: e.text, kind: 'free' });
    for (const e of hangG) if (e.text) entries.push({ lab: `${g}학년 행동특성 및 종합의견`, raw: e.text, kind: 'hang' });

    const attendG = st.attend.filter(a => a.grade === g).slice(-1)[0];
    for (const en of entries) {
      const { t, jpos } = plain(en.raw);
      const taken = [];
      const free = (s, e) => !taken.some(([a, b]) => s < b && e > a);
      for (const r of RULES) {
        r.re.lastIndex = 0;
        let m;
        while ((m = r.re.exec(t))) {
          if (!m[0]) { r.re.lastIndex++; continue; }
          const s = m.index, e = s + m[0].length;
          if (r.exclude && r.exclude.test(m[0])) continue;
          if (!r.junction && crosses(jpos, s, e)) continue;
          // 직접 등록 규칙이 띄어쓰기만 다른데 줄바꿈 지점이면 PDF가 공백을 지운 것일 수 있으므로 건너뜀
          if (r.custom && typeof r.rep === 'function' && crosses(jpos, s, e) && m[0].replace(/\s/g, '') === r.rep().replace(/\s/g, '')) continue;
          if (!free(s, e)) continue;
          if (en.kind === 'hope' && !['brand', 'org'].includes(r.cite)) continue;
          let rep = r.rep;
          if (typeof rep === 'function') rep = rep(m[0]);
          else if (typeof rep === 'string' && rep.includes('$')) rep = m[0].replace(new RegExp(r.re.source), rep);
          taken.push([s, e]);
          push({ lab: en.lab, text: t, s, e, sev: r.sev, rep, why: r.why, citeKind: r.cite });
        }
      }
      if (en.kind === 'hope') continue;
      // 영문
      for (const m of t.matchAll(/[A-Za-z][A-Za-z.\-]*/g)) {
        const w = m[0].replace(/[.\-]+$/, '');
        if (EN_ALLOW.has(w) || w.length < 2) continue;
        const s = m.index, e = s + w.length;
        if (!free(s, e)) continue;
        taken.push([s, e]);
        push({ lab: en.lab, text: t, s, e, sev: 'B', rep: null, why: `영문 표기 ‘${w}’ — 한글 표기가 원칙(일반화된 약어 등 예외)`, citeKind: 'eng' });
      }
      // 특수문자
      for (const m of t.matchAll(/[~※★☆→←♥♡#@&]|(?<![0-9])\/(?![0-9])/g)) {
        const s = m.index; if (!free(s, s + 1)) continue;
        push({ lab: en.lab, text: t, s, e: s + 1, sev: 'B', rep: null, why: `특수문자 ‘${m[0]}’ 사용 지양`, citeKind: 'special' });
      }
      // 명사형 종결
      const body = en.kind === 'setuk' ? t.replace(/^[^:]{1,40}:\s?/, '') : t;
      const off = t.length - body.length;
      for (const m of body.matchAll(/([가-힣])\.(?=\s|$)/g)) {
        const code = m[1].charCodeAt(0) - 0xac00, jong = code % 28;
        if (jong === 16 || jong === 10) continue; // ㅁ, ㄻ 받침
        const s = off + m.index, e = s + 2;
        if (!free(s - 3, e)) continue;
        push({ lab: en.lab, text: t, s: Math.max(0, s - 3), e, sev: 'B', rep: null, why: '문장은 명사형 어미(~함, ~음, ~임 등)로 끝맺음', citeKind: 'noun' });
      }
      if (body.trim() && !/[.)'’"”]$/.test(body.trim())) {
        const tt = t.trimEnd();
        push({ lab: en.lab, text: t, s: Math.max(0, tt.length - 8), e: tt.length, sev: 'B', rep: tt.slice(Math.max(0, tt.length - 8)) + '.', why: '마침표 누락' });
      }
      // 임원 기간
      for (const m of t.matchAll(/([가-힣 ]{1,12}?(?:회장|부회장|부장|차장|서기|부원|반장|부반장|대의원|위원|위원장|임원|대표))\s?\((\d{4})\.\s?(\d{1,2})\.\s?(\d{1,2})\.?\s?[-~]\s?(\d{4})\.\s?(\d{1,2})\.\s?(\d{1,2})\.?\)/g)) {
        const [y1, m1, y2, m2] = [+m[2], +m[3], +m[5], +m[6]];
        const okStart = y1 * 100 + m1 >= Y * 100 + 3, okEnd = y2 * 100 + m2 <= (Y + 1) * 100 + 2;
        const s = m.index + m[0].indexOf('('), e = m.index + m[0].length;
        if (!okStart || !okEnd) push({ lab: en.lab, text: t, s, e, sev: 'R', repOnly: true, rep: `${Y}.03.01. - ${Y + 1}.02.28. 범위로 수정`, why: `임원 활동 기간이 ${Y}학년도 범위를 벗어남 — 임명 기록과 대조`, citeKind: 'officer' });
        else if (/\.\s\d/.test(m[0].slice(m[0].indexOf('(')))) push({ lab: en.lab, text: t, s, e, sev: 'B', rep: m[0].slice(m[0].indexOf('(')).replace(/\.\s(?=\d)/g, '.'), why: '날짜 표기 안의 불필요한 공백' });
      }
      // 출결과 불일치
      if (attendG && /지각(?:이|을|하|한|횟|없|도|\s?\d)/.test(t) && attendG.counts.slice(3, 6).reduce((a, b) => a + b, 0) === 0) {
        const s = t.search(/지각(?:이|을|하|한|횟|없|도|\s?\d)/);
        push({ lab: en.lab, text: t, s, e: s + 2, sev: 'R', rep: null, why: `출결상황과 불일치: ${g}학년 출결에 지각 0회로 기록됨 — 사실 확인 후 수정` });
      }
    }

    // 5) 독서: 1·2학기 같은 책
    const rd = st.read.filter(x => x.grade === g || (x.grade === '' && false));
    const rdText = rd.map(x => x.text).join(' ');
    const s1 = rdText.includes('(1학기)') ? rdText.split('(1학기)')[1].split('(2학기)')[0] : '';
    const s2 = (rdText.split('(2학기)')[1]) || '';
    for (const b of s1.match(/[^,()]+?\([^)]*\)/g) || []) {
      const book = b.trim();
      if (book && s2.includes(book)) {
        const pos = rdText.indexOf(book, rdText.indexOf('(2학기)'));
        push({ lab: `${g}학년 독서활동상황`, text: rdText, s: pos, e: pos + book.length, sev: 'B', repOnly: true, rep: '2학기 중복 도서 삭제 또는 실제 읽은 도서로 수정', why: '같은 도서가 1학기와 2학기에 모두 입력됨' });
      }
    }
  });
  // 정리
  for (const R of results) {
    const ORD = l => (/창체/.test(l) ? 0 : /희망/.test(l) ? 0 : /세특/.test(l) ? 1 : /자유학기/.test(l) ? 2 : /행동/.test(l) ? 3 : 4);
    R.items.sort((a, b) => ORD(a.lab) - ORD(b.lab));
    R.red = R.items.filter(i => i.sev === 'R').length;
    R.blue = R.items.filter(i => i.sev === 'B').length;
  }
  return { year: Y, results, targets, customCount: RULES.length - P.length };
}
