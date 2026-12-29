/**
 * 語言治療實習生線上課程（多課程共用版）｜學習紀錄收集
 * 一份試算表收所有新課程：「紀錄」分頁存全部作答，每門課自動產生「總覽_課程名」分頁。
 * 部署：擴充功能 → Apps Script 貼上本檔 → 執行 testInsert 授權 → 部署為網頁應用程式（執行身分：我／存取：所有人）
 */
const SHEET_LOG = '紀錄';
const LOG_HEAD = ['紀錄ID','伺服器收到時間','作答時間','課程','姓名','身分','類型','領域','單元ID','單元名稱','題號','選項','是否答對','是否第一次作答','作答次數','停留秒數','是否第一次完成','版本','分數','備註'];
const PASS = 80;
const PRACTICE_TYPES = ['模擬個案','觀察日誌'];

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const body = JSON.parse(e.postData.contents || '{}');
    const items = Array.isArray(body.items) ? body.items : [];
    const sh = logSheet_();
    const last = sh.getLastRow();
    const seen = new Set(last > 1 ? sh.getRange(2, 1, last - 1, 1).getValues().map(r => String(r[0])) : []);
    const now = new Date();
    const rows = [], courses = new Set();
    items.forEach(it => {
      const id = String(it.id || '');
      if (!id || seen.has(id)) return;
      seen.add(id);
      const course = clean_(it.course) || '未標示';
      courses.add(course);
      rows.push([
        id, now, it.ts ? new Date(it.ts) : '', course, clean_(it.name), clean_(it.role), clean_(it.type),
        clean_(it.domain), clean_(it.lesson), clean_(it.title),
        it.q == null ? '' : Number(it.q), it.choice == null ? '' : Number(it.choice),
        it.correct == null ? '' : it.correct === true, it.first == null ? '' : it.first === true,
        it.n == null ? '' : Number(it.n), it.sec == null ? '' : Number(it.sec),
        it.type === '單元完成' ? (it.first === true) : '', clean_(it.ver),
        it.score == null ? '' : Number(it.score), it.note == null ? '' : String(it.note).slice(0, 4000)
      ]);
    });
    if (rows.length) {
      sh.getRange(sh.getLastRow() + 1, 1, rows.length, LOG_HEAD.length).setValues(rows);
      courses.forEach(c => updateSummary_(c));
      try { alert_(items.filter(it => rows.some(r => r[0] === String(it.id)))); } catch (err) { console.error(err); }
    }
    return json_({ ok: true, added: rows.length });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

// 換裝置時接回進度：?action=progress&course=課程&name=姓名
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.action !== 'progress' || !p.name) return json_({ ok: true, service: 'st-intern-courses' });
  const name = clean_(p.name), course = clean_(p.course);
  const lessons = {}, quiz = {}, sims = {};
  readLog_().forEach(r => {
    if (r.name !== name || (course && r.course !== course)) return;
    if (r.type === '單元完成') lessons[r.lesson] = (lessons[r.lesson] || 0) + (Number(r.sec) || 0);
    if (r.type === '測驗作答') {
      const k = r.lesson + '_' + (Number(r.q) - 1);
      if (!quiz[k]) quiz[k] = { first: r.correct === true, n: 0 };
      quiz[k].n = Math.max(quiz[k].n, Number(r.n) || 1);
    }
    if (r.type === '模擬個案') {
      const s = sims[r.lesson] || (sims[r.lesson] = { best: 0, n: 0 });
      s.best = Math.max(s.best, Number(r.score) || 0);
      s.n = Math.max(s.n, Number(r.n) || 1);
    }
  });
  return json_({ ok: true, lessons: lessons, quiz: quiz, sims: sims });
}

// 依紀錄內容自動產生「總覽_課程名」：單元與模擬個案的欄位從紀錄中出現過的項目產生
function updateSummary_(course) {
  const data = readLog_().filter(r => r.course === course);
  const lessonCols = {}, simCols = {}, people = {};
  data.forEach(r => {
    if (!r.name) return;
    const p = people[r.name] || (people[r.name] = { role: r.role, first: r.ts, last: r.ts, lessons: {}, quiz: {}, sims: {}, logs: 0 });
    if (r.ts && (!p.first || r.ts < p.first)) p.first = r.ts;
    if (r.ts && (!p.last || r.ts > p.last)) p.last = r.ts;
    if (r.role) p.role = r.role;
    if (r.type === '單元完成') { lessonCols[r.lesson] = r.title; p.lessons[r.lesson] = (p.lessons[r.lesson] || 0) + (Number(r.sec) || 0); }
    if (r.type === '測驗作答') { lessonCols[r.lesson] = lessonCols[r.lesson] || r.title; if (r.first === true) (p.quiz[r.lesson] || (p.quiz[r.lesson] = {}))[Number(r.q) || 1] = r.correct === true; }
    if (r.type === '模擬個案') {
      simCols[r.lesson] = r.title;
      const s = p.sims[r.lesson] || (p.sims[r.lesson] = { first: Number(r.score) || 0, best: 0, n: 0 });
      s.best = Math.max(s.best, Number(r.score) || 0); s.n++;
    }
    if (r.type === '觀察日誌') p.logs++;
  });
  const L = Object.keys(lessonCols).sort(), S = Object.keys(simCols).sort();
  const head = ['姓名','身分','完成單元數','測驗首答正確率','累計學習分鐘','模擬個案通過','觀察日誌篇數','第一次使用','最近活動']
    .concat(S.map(k => '個案 ' + simCols[k])).concat(L.map(k => k + ' ' + lessonCols[k]));
  const out = [head];
  Object.keys(people).sort().forEach(n => {
    const p = people[n];
    const qv = [].concat(...Object.keys(p.quiz).map(k => Object.keys(p.quiz[k]).map(q => p.quiz[k][q])));
    const mins = Math.round(Object.keys(p.lessons).reduce((a, k) => a + p.lessons[k], 0) / 60);
    out.push([n, p.role || '', Object.keys(p.lessons).length, qv.length ? qv.filter(v => v).length / qv.length : '', mins,
      S.filter(k => p.sims[k] && p.sims[k].best >= PASS).length + ' / ' + S.length, p.logs, p.first || '', p.last || '']
      .concat(S.map(k => { const s = p.sims[k]; return s ? '首次 ' + s.first + '｜最高 ' + s.best + '｜' + s.n + ' 次' : ''; }))
      .concat(L.map(k => { const parts = []; if (p.lessons[k] !== undefined) parts.push('✓'); if (p.quiz[k] !== undefined) { const v = Object.keys(p.quiz[k]).map(q => p.quiz[k][q]); parts.push('測驗 ' + v.filter(x => x).length + '/' + v.length); } if (p.lessons[k]) parts.push(Math.round(p.lessons[k] / 60) + '分'); return parts.join(' '); })));
  });
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const name = ('總覽_' + course).slice(0, 90);
  const sh = ss.getSheetByName(name) || ss.insertSheet(name);
  sh.clearContents();
  sh.getRange(1, 1, out.length, head.length).setValues(out);
  sh.getRange(1, 1, 1, head.length).setFontWeight('bold').setBackground('#DFE2F5').setWrap(true);
  sh.setFrozenRows(1); sh.setFrozenColumns(1);
  if (out.length > 1) {
    sh.getRange(2, 4, out.length - 1, 1).setNumberFormat('0%');
    sh.getRange(2, 8, out.length - 1, 2).setNumberFormat('yyyy/mm/dd hh:mm');
  }
}

function readLog_() {
  const sh = logSheet_();
  const last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, LOG_HEAD.length).getValues().map(v => ({
    ts: v[2] instanceof Date ? v[2] : (v[1] instanceof Date ? v[1] : null),
    course: String(v[3]), name: String(v[4]), role: String(v[5]), type: String(v[6]), lesson: String(v[8]), title: String(v[9]),
    q: v[10], correct: v[12], first: v[13], n: v[14], sec: v[15], score: v[18]
  }));
}

function logSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_LOG);
  if (!sh) {
    sh = ss.insertSheet(SHEET_LOG);
    sh.getRange(1, 1, 1, LOG_HEAD.length).setValues([LOG_HEAD]).setFontWeight('bold').setBackground('#E8E8F0');
    sh.setFrozenRows(1);
    sh.getRange('A:A').setNumberFormat('@');
    sh.getRange('D:J').setNumberFormat('@');
  }
  return sh;
}

function clean_(v) { return v == null ? '' : String(v).trim().slice(0, 100); }

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

// 手動測試：在編輯器選這個函式按「執行」，試算表應出現「紀錄」與「總覽_測試課程」
function testInsert() {
  const e = { postData: { contents: JSON.stringify({ items: [
    { id: 'test-' + Date.now(), ts: new Date().toISOString(), course: '測試課程', name: 'TEST', role: '實習生', type: '單元完成', domain: '測試', lesson: 'a1', title: '測試單元', sec: 300, first: true, ver: 'test' },
    { id: 'test2-' + Date.now(), ts: new Date().toISOString(), course: '測試課程', name: 'TEST', role: '實習生', type: '模擬個案', domain: '模擬個案', lesson: 's1', title: '測試個案', score: 85, n: 1, ver: 'test' }
  ] }) } };
  Logger.log(doPost(e).getContent());
}

// 求救通知／心情提醒：寄信給「專案設定 → 指令碼屬性」ALERT_EMAILS（逗號分隔），信箱不寫進程式碼。
const ALERT_TYPES = { '求救通知': '想請老師主動聯絡', '心情提醒': '心情溫度連續偏低' };
function alert_(items) {
  const to = String(PropertiesService.getScriptProperties().getProperty('ALERT_EMAILS') || '').trim();
  if (!to) return;
  items.filter(it => ALERT_TYPES[it.type]).forEach(it => {
    const name = clean_(it.name) || '（未登記）', when = it.ts ? new Date(it.ts) : new Date();
    const t = Utilities.formatDate(when, 'Asia/Taipei', 'M/d HH:mm');
    const lines = [
      `${name}（${clean_(it.role)}）在 ${t} 從「${clean_(it.course)}」送出：${ALERT_TYPES[it.type]}。`,
      it.type === '求救通知' ? `想找：${clean_(it.title)}` : `最近心情：${clean_(it.title)}`,
      it.note ? `留言：${String(it.note).slice(0, 200)}` : '',
      '', '請找時間主動關心。這封信由課程紀錄系統自動寄出。'
    ].filter(x => x !== null);
    MailApp.sendEmail({ to: to, subject: `【${it.type}】${name}`, body: lines.join('\n') });
  });
}

// 授權寄信用：在編輯器選這個函式執行一次
function testAlert() {
  alert_([{ type: '求救通知', name: '測試', role: '實習生', course: '小安的紀錄大冒險', title: '生活輔導老師', note: '這是測試', ts: new Date().toISOString() }]);
}
