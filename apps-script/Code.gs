/**
 * 생기부 점검 도우미 — 직접 등록 규칙 저장용 구글 시트 연결 코드
 *
 * 1) 아래 KEY 값을 선생님들끼리만 아는 암호로 바꾸세요. (예: 'daekyung-2027-rules')
 * 2) 저장 → 배포 → 새 배포 → 유형: 웹 앱, 실행: 나, 액세스 권한: 모든 사용자
 * 3) 나온 '웹 앱 URL'과 암호를 웹앱의 '구글 시트 연결'에 넣습니다.
 *
 * 시트의 '규칙' 탭에서 직접 고치거나 지워도 됩니다. (첫 줄 제목은 지우지 마세요)
 */
const KEY = '여기에-암호를-넣으세요';

const SHEET_NAME = '규칙';
const HEAD = ['ID', '찾을 문구', '수정 문구', '구분', '이유', '등록자', '등록일'];

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME);
    sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

const norm_ = s => String(s == null ? '' : s).trim().replace(/\s+/g, ' ').replace(/^'(?=[=+\-@])/, '');
// 시트가 수식으로 해석하지 않도록
const safe_ = s => (/^[=+\-@]/.test(s) ? "'" + s : s);

function rows_() {
  const sh = sheet_();
  const n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, HEAD.length).getValues().map((r, i) => ({ row: i + 2, r }));
}

function list_() {
  const sh = sheet_();
  const out = [];
  for (const { row, r } of rows_()) {
    const find = norm_(r[1]);
    if (!find) continue;
    let id = String(r[0] || '').trim();
    if (!id) { id = newId_(); sh.getRange(row, 1).setValue(id); } // 시트에서 직접 추가한 줄
    out.push({
      id, find, rep: norm_(r[2]),
      sev: /반드시|필수|빨강|^R$/i.test(String(r[3])) ? 'R' : 'B',
      why: norm_(r[4]), by: norm_(r[5]),
      at: r[6] instanceof Date ? Utilities.formatDate(r[6], 'Asia/Seoul', 'yyyy-MM-dd') : String(r[6] || ''),
    });
  }
  return out;
}

function newId_() { return Utilities.getUuid().slice(0, 8); }

function doGet(e) {
  if (String((e && e.parameter && e.parameter.key) || '') !== KEY) return out_({ ok: false, error: '암호가 맞지 않습니다.' });
  return out_({ ok: true, rules: list_() });
}

function doPost(e) {
  let b;
  try { b = JSON.parse(e.postData.contents); } catch (err) { return out_({ ok: false, error: '요청 형식 오류' }); }
  if (String(b.key || '') !== KEY) return out_({ ok: false, error: '암호가 맞지 않습니다.' });
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sh = sheet_();
    let added = 0, updated = 0, removed = 0;
    if (b.action === 'add') {
      const items = b.rules || [];
      for (const it of items) {
        const find = norm_(it.find);
        if (find.replace(/\s/g, '').length < 2) continue;
        const vals = [safe_(find), safe_(norm_(it.rep)), it.sev === 'R' ? '반드시' : '권장', safe_(norm_(it.why)), norm_(it.by), new Date()];
        const ex = rows_().find(x => norm_(x.r[1]) === find);
        if (ex) {
          if (!b.overwrite) continue;
          sh.getRange(ex.row, 2, 1, vals.length).setValues([vals]);
          updated++;
        } else {
          sh.appendRow([newId_()].concat(vals));
          added++;
        }
      }
    } else if (b.action === 'delete') {
      const ex = rows_().find(x => String(x.r[0]) === String(b.id));
      if (ex) { sh.deleteRow(ex.row); removed++; }
    } else {
      return out_({ ok: false, error: '알 수 없는 요청' });
    }
    return out_({ ok: true, added, updated, removed, rules: list_() });
  } finally {
    lock.releaseLock();
  }
}
