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
  { id: '2026-12-22', label: '12/22（二）上午 8:30–10:00' },
  { id: '2026-12-24', label: '12/24（四）上午 8:30–10:00' }
];
const DEADLINE = '2026-12-17T23:59:59+08:00';   // 這個時間之後頁面不再接受預約
const DEADLINE_LABEL = '12/17（四）';
const PLACE = '雙和醫院 第二醫療大樓五樓 復健醫學部語言治療室（新北市中和區中正路291號）';
const CONTACT = '17398@s.tmu.edu.tw 或 (02)2249-0088 分機1610 江老師';
const RESUME_URL = 'https://shh.tmu.edu.tw/page/WelfareRecruited.aspx';
const TAB = '預約';
const HEAD = ['預約時間', '姓名', 'Email', '電話', '面試日期', '時段', '狀態'];

function doGet() {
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
    sh.appendRow([new Date(), esc_(name), esc_(email), "'" + phone, slot.id, slot.label, '有效']);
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
    return { row: i + 2, email: String(r[2]).toLowerCase(), slot: String(r[4]), status: String(r[6]) };
  });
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
