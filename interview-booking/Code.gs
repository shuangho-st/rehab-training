/* ══════════════════════════════════════════════════════════════════
   語言治療組｜語言治療師面試預約 — 獨立網頁應用程式（附屬於「面試預約（組長專用）」試算表）
   - 一條公開連結，應徵者自己選面試日期；每個時段滿 CAPACITY 人就額滿
   - 同一個 Email 再預約一次 = 改期（原本的位子會釋出）
   - 預約紀錄在試算表「預約」分頁；頁面只顯示剩餘名額，不顯示其他人的名字
   - 由 GitHub（interview-booking 資料夾）自動部署，請不要直接在線上編輯器修改
   ══════════════════════════════════════════════════════════════════ */

const TITLE = '雙和醫院 語言治療師面試預約';
const CAPACITY = 2;
const SLOTS = [
  { id: '2027-01-05', label: '1/5（二）上午 8:30–10:00' },
  { id: '2027-01-07', label: '1/7（四）上午 8:30–10:00' }
];
const DEADLINE = '2026-12-30T23:59:59+08:00';   // 這個時間之後頁面不再接受預約
const DEADLINE_LABEL = '12/30（三）';
const PLACE = '雙和醫院 第二醫療大樓五樓 復健醫學部語言治療室（新北市中和區中正路291號）';
const CONTACT = '17398@s.tmu.edu.tw 或 (02)2249-0088 分機1610 江老師';
const RESUME_URL = 'https://shh.tmu.edu.tw/page/WelfareRecruited.aspx';
const TAB = '預約';
const HEAD = ['預約時間', '姓名', 'Email', '電話', '面試日期', '時段', '狀態'];

function doGet(e) {
  if (e && e.parameter && e.parameter.p === 'sim') return simPage_();
  let html;
  try {
    const boot = JSON.stringify({
      title: TITLE, slots: SLOTS, capacity: CAPACITY, deadline: DEADLINE,
      deadlineLabel: DEADLINE_LABEL, place: PLACE, contact: CONTACT, resumeUrl: RESUME_URL
    }).replace(/</g, '\\u003c');
    const raw = HtmlService.createTemplateFromFile('Index').getRawContent()
      .replace('<?!= boot ?>', function () { return boot; });
    html = protectScript_(raw);
  } catch (err) {
    html = '<!DOCTYPE html><meta charset="utf-8"><div style="font-family:sans-serif;padding:40px;line-height:1.8">' +
           '<h2>預約頁暫時打不開</h2><p>' + escapeHtml_(String(err)) + '</p><p>請來信 ' + CONTACT + '。</p></div>';
  }
  return HtmlService.createHtmlOutput(html)
    .setTitle(TITLE)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/* 各時段剩餘名額 */
function bookingStatus() {
  const counts = counts_(rows_(sheet_()));
  return {
    closed: Date.now() > new Date(DEADLINE).getTime(),
    slots: SLOTS.map(function (s) {
      return { id: s.id, label: s.label, left: Math.max(0, CAPACITY - (counts[s.id] || 0)) };
    })
  };
}

/* 送出預約：data = {name, email, phone, slot} */
function bookingSubmit(data) {
  data = data || {};
  const name = clean_(data.name, 40);
  const email = clean_(data.email, 120).toLowerCase();
  const phone = clean_(data.phone, 30);
  const slot = SLOTS.find(function (s) { return s.id === String(data.slot || ''); });
  if (!name) throw new Error('請填寫姓名');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Email 格式不正確');
  if (!/^[0-9+\-()#\s]{8,}$/.test(phone)) throw new Error('請填寫可聯絡的電話');
  if (!slot) throw new Error('請選擇面試日期');
  if (Date.now() > new Date(DEADLINE).getTime()) throw new Error('預約已截止，請來信 ' + CONTACT);

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = sheet_();
    const all = rows_(sh);
    const mine = all.filter(function (r) { return r.status === '有效' && r.email === email; });
    if (mine.some(function (r) { return r.slot === slot.id; })) {
      return { ok: true, same: true, label: slot.label };
    }
    const counts = counts_(all);
    if ((counts[slot.id] || 0) >= CAPACITY) throw new Error(slot.label + ' 已額滿，請選其他日期');
    mine.forEach(function (r) { sh.getRange(r.row, 7).setValue('已改期'); });
    sh.appendRow([new Date(), esc_(name), esc_(email), "'" + phone, "'" + slot.id, slot.label, '有效']);
    return { ok: true, moved: mine.length > 0, label: slot.label };
  } finally {
    lock.releaseLock();
  }
}

/* ---------------- 試算表 ---------------- */
function sheet_() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(TAB);
  if (!sh) {
    sh = ss.insertSheet(TAB, 0);
    sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold');
    sh.setFrozenRows(1);
    const first = ss.getSheets().find(function (s) { return s.getName() !== TAB && s.getLastRow() === 0; });
    if (first) ss.deleteSheet(first);
  }
  return sh;
}

function rows_(sh) {
  const n = sh.getLastRow() - 1;
  if (n <= 0) return [];
  return sh.getRange(2, 1, n, HEAD.length).getValues().map(function (r, i) {
    return { row: i + 2, email: String(r[2]).toLowerCase(), slot: slotId_(r[4]), status: String(r[6]) };
  });
}

/* 試算表會把 2027-01-05 這種文字自動變成日期，讀回來要轉回 yyyy-MM-dd 才對得上時段 id */
function slotId_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v)) {
    return Utilities.formatDate(v, 'Asia/Taipei', 'yyyy-MM-dd');
  }
  return String(v).trim();
}

function counts_(all) {
  const c = {};
  all.forEach(function (r) { if (r.status === '有效') c[r.slot] = (c[r.slot] || 0) + 1; });
  return c;
}

function clean_(v, max) {
  return String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max)
}

function esc_(v) { return String(v).replace(/^[=+\-@]/, "'$&"); }

/* Apps Script 會改寫 <script> 內容，改用 Base64 載入主程式 */
function protectScript_(html) {
  const OPEN = '<' + 'script>';
  const CLOSE = '</' + 'script>';
  const a = html.lastIndexOf(OPEN);
  const b = html.lastIndexOf(CLOSE);
  if (a < 0 || b <= a) return html;
  const js = html.substring(a + OPEN.length, b);
  const b64 = Utilities.base64Encode(Utilities.newBlob(js, 'text/plain', 'x.js').getBytes());
  const loader = OPEN +
    '(function(){try{' +
      'var bin=atob("' + b64 + '");' +
      'var by=new Uint8Array(bin.length);' +
      'for(var i=0;i<bin.length;i++){by[i]=bin.charCodeAt(i);}' +
      'var el=document.createElement("script");' +
      'el.text=new TextDecoder("utf-8").decode(by);' +
      'document.body.appendChild(el);' +
    '}catch(e){' +
      'var x=document.getElementById("errbar");' +
      'if(x){x.style.display="block";x.textContent="主程式載入失敗："+e;}' +
    '}})();' + CLOSE;
  return html.substring(0, a) + loader + html.substring(b + CLOSE.length);
}

function escapeHtml_(s) {
  return String(s).replace(/[&<>"]/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
  });
}


/* ══════════════ 電腦模擬實作（?p=sim） ══════════════
   - 題目放在試算表「模擬題目」分頁（A 標題、B 個案資料、C 問題），不放在程式碼裡（repo 是公開的）
   - 進入要輸入「設定」分頁 B1 的代碼（面試官在考場電腦上輸入）
   - 一關一關作答，送出後不能回頭改；作答存在「模擬作答」分頁
*/
const SIM_Q = '模擬題目';
const SIM_A = '模擬作答';
const SIM_SET = '設定';
const SIM_MINUTES = 60;

function simPage_() {
  const boot = JSON.stringify({ minutes: SIM_MINUTES }).replace(/</g, '\\u003c');
  const raw = HtmlService.createTemplateFromFile('Sim').getRawContent()
    .replace('<?!= boot ?>', function () { return boot; });
  return HtmlService.createHtmlOutput(protectScript_(raw))
    .setTitle('語言治療師面試｜模擬實作')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function simSheets_() {
  const ss = SpreadsheetApp.getActive();
  let q = ss.getSheetByName(SIM_Q);
  if (!q) {
    q = ss.insertSheet(SIM_Q);
    q.getRange(1, 1, 1, 3).setValues([['標題', '個案資料', '問題']]).setFontWeight('bold');
    q.setFrozenRows(1);
  }
  let a = ss.getSheetByName(SIM_A);
  if (!a) {
    a = ss.insertSheet(SIM_A);
    a.getRange(1, 1, 1, 3).setValues([['開始時間', '姓名', '完成時間']]).setFontWeight('bold');
    a.setFrozenRows(1);
  }
  let st = ss.getSheetByName(SIM_SET);
  if (!st) {
    st = ss.insertSheet(SIM_SET);
    st.getRange(1, 1, 2, 2).setValues([
      ['模擬實作代碼', String(Math.floor(100000 + Math.random() * 900000))],
      ['說明', '應徵者在考場電腦打開 …/exec?p=sim，輸入 B1 的代碼才能開始。要換代碼直接改 B1。']
    ]);
  }
  return { q: q, a: a, code: String(st.getRange(1, 2).getValue()).trim() };
}

function simStages_(q) {
  const n = q.getLastRow() - 1;
  if (n <= 0) return [];
  return q.getRange(2, 1, n, 3).getValues()
    .filter(function (r) { return String(r[0]).trim() || String(r[2]).trim(); })
    .map(function (r) { return { title: String(r[0]), info: String(r[1]), question: String(r[2]) }; });
}

function simCheck_(code) {
  const sh = simSheets_();
  if (!sh.code || String(code || '').trim() !== sh.code) throw new Error('代碼不正確，請洽面試官');
  return sh;
}

function simStart(code, name) {
  const sh = simCheck_(code);
  name = clean_(name, 40);
  if (!name) throw new Error('請填寫姓名');
  const stages = simStages_(sh.q);
  if (!stages.length) throw new Error('題目還沒設定，請洽面試官');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    sh.a.appendRow([new Date(), esc_(name), '']);
    return { row: sh.a.getLastRow(), total: stages.length, index: 0, stage: stages[0] };
  } finally {
    lock.releaseLock();
  }
}

function simAnswer(code, row, index, answer) {
  const sh = simCheck_(code);
  const stages = simStages_(sh.q);
  row = Number(row); index = Number(index);
  if (!(row >= 2 && row <= sh.a.getLastRow()) || !(index >= 0 && index < stages.length)) throw new Error('作答資料有誤，請洽面試官');
  const col = 4 + index;
  const head = sh.a.getRange(1, col);
  if (!head.getValue()) head.setValue('第' + (index + 1) + '關：' + stages[index].title).setFontWeight('bold');
  const cell = sh.a.getRange(row, col);
  if (String(cell.getValue()) === '') cell.setValue(esc_(String(answer || '').slice(0, 5000)));
  const next = index + 1;
  if (next >= stages.length) {
    sh.a.getRange(row, 3).setValue(new Date());
    return { done: true };
  }
  return { done: false, total: stages.length, index: next, stage: stages[next] };
}
