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
  try { const b0 = JSON.parse(e.postData.contents || '{}'); if (b0.action === 'coach') return json_(coach_(b0)); if (b0.action === 'gen') return json_(gen_(b0)); if (b0.action === 'note') return json_(addNote_(b0)); if (b0.action === 'setplan') return json_(setCfg_(b0)); if (Array.isArray(b0.events) && b0.destination !== undefined) return json_(lineWebhook_(b0)); } catch (err) { if (String(e.postData && e.postData.contents || '').indexOf('"action"') >= 0) return json_({ ok: false, error: String(err) }); }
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
  if (p.action === 'overview') return json_(overview_(p));
  if (p.action === 'notes') return json_(notesFor_(p.name));
  if (p.action === 'myplan') return json_(myPlan_(p.name));
  if (p.action === 'notesall') return json_(notesAll_(p));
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

// 教師總覽：要帶指令碼屬性 TEACHER_KEY 的密碼才給資料（心情內容屬敏感資料）
function overview_(p) {
  const key = PropertiesService.getScriptProperties().getProperty('TEACHER_KEY');
  if (!key || String(p.key || '') !== key) return { ok: false, error: 'key' };
  const since = new Date(Date.now() - 120 * 864e5), people = {};
  readLogFull_().forEach(r => {
    if (!r.name) return;
    const u = people[r.name] || (people[r.name] = { role: '', last: null, moods: [], alerts: [], game: [], tasks: {}, coach: [], start: '', courses: {}, logs: 0, sec: 0, ct: {} });
    if (r.role) u.role = r.role;
    if (r.ts && (!u.last || r.ts > u.last)) u.last = r.ts;
    const t = r.ts ? r.ts.getTime() : 0, recent = r.ts && r.ts >= since;
    if (r.type === '心情溫度' && recent) u.moods.push({ t: t, s: Number(r.score) || 0, note: r.note.slice(0, 300) });
    else if ((r.type === '求救通知' || r.type === '心情提醒') && recent) u.alerts.push({ t: t, type: r.type, title: r.title, note: r.note.slice(0, 300) });
    else if (r.type === '每日課表') u.start = r.note.slice(0, 10);
    else if (r.type === '現實任務') u.tasks[r.lesson] = { t: t, title: r.title, done: Number(r.score) || 0, n: Number(r.n) || 0, note: r.note.slice(0, 300) };
    else if (r.type === '模擬個案' && r.domain === 'AI回饋練習') u.coach.push({ t: t, title: r.title, score: Number(r.score) || 0 });
    else if (r.type === '模擬個案' && r.course === '小安的紀錄大冒險') u.game.push({ t: t, id: r.lesson, title: r.title, area: r.domain, score: Number(r.score) || 0 });
    else if (r.type === '觀察日誌') u.logs++;
    else if (r.type === '自訂任務') u.ct[r.lesson] = Number(r.score) === 0 ? 0 : 1;
    else if (r.type === '研究同意') u.consent = Number(r.score) ? 1 : 0;
    if (r.type === '單元完成' || (r.type === '模擬個案' && r.course !== '小安的紀錄大冒險')) {
      const c = u.courses[r.course] || (u.courses[r.course] = { L: {}, S: {}, last: 0 });
      if (r.type === '單元完成') { c.L[r.lesson] = 1; u.sec += Number(r.sec) || 0; } else c.S[r.lesson] = Math.max(c.S[r.lesson] || 0, Number(r.score) || 0);
      c.last = Math.max(c.last, t);
    }
  });
  const C = cfgAll_(); Object.keys(C).forEach(n => { if (people[n]) { people[n].cfg = C[n]; if (C[n].start) people[n].start = C[n].start; } });
  Object.keys(people).forEach(n => { const u = people[n]; u.last = u.last ? u.last.getTime() : 0; Object.keys(u.courses).forEach(k => u.courses[k].L = Object.keys(u.courses[k].L)); });
  return { ok: true, now: Date.now(), people: people };
}

function readLogFull_() {
  const sh = logSheet_(), last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, LOG_HEAD.length).getValues().map(v => ({
    ts: v[2] instanceof Date ? v[2] : (v[1] instanceof Date ? v[1] : null),
    course: String(v[3]), name: String(v[4]), role: String(v[5]), type: String(v[6]), domain: String(v[7]), lesson: String(v[8]), title: String(v[9]),
    n: v[14], sec: v[15], score: v[18], note: String(v[19] || '')
  }));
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

// AI 即時批改：學員寫給小安的督導回饋 → Gemini 以阿梟督導口吻回饋。
// 金鑰放「指令碼屬性」GEMINI_KEY，不寫進程式碼。只處理虛構個案。
const COACH_MODEL = 'gemini-3.5-flash';
const COACH_DAILY = 20; // 每人每天上限
function coach_(b) {
  const key = PropertiesService.getScriptProperties().getProperty('GEMINI_KEY');
  if (!key) return { ok: false, error: 'AI 批改尚未開通' };
  const text = String(b.text || '').trim().slice(0, 1200);
  if (text.length < 15) return { ok: false, error: '多寫幾句，至少 15 個字' };
  const name = clean_(b.name) || 'anon';
  const cache = CacheService.getScriptCache();
  const ck = 'coach_' + Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyyMMdd') + '_' + name;
  const used = Number(cache.get(ck) || 0);
  if (used >= COACH_DAILY) return { ok: false, error: '今天的 AI 批改次數用完了，明天再來' };
  cache.put(ck, String(used + 1), 21600);
  const errs = (Array.isArray(b.errors) ? b.errors : []).slice(0, 10)
    .map((x, i) => `${i + 1}. ${clean_(x.title)}｜原因：${String(x.why || '').slice(0, 150)}｜修正：${String(x.fix || '').slice(0, 150)}`).join('\n');
  const prompt = [
    '你是語言治療臨床督導「阿梟」（貓頭鷹，臨床 10 年，溫和但精準）。',
    '情境：教學遊戲，學員扮演督導，替實習生「小安」的紀錄寫回饋。個案是虛構的。',
    `紀錄：${clean_(b.title)}。個案：${String(b.ref || '').slice(0, 200)}`,
    `這份紀錄的錯誤（標準答案）：\n${errs}`,
    `學員寫給小安的回饋（在【】之間）：\n【${text}】`,
    '請用繁體中文、台灣用語，評估這段回饋，依五個面向各給 0 或 1 分：',
    'praise＝先肯定小安做對的地方；specific＝具體指出錯誤；reason＝說明為什麼錯（依據）；fix＝給出可行的修正或下一步；tone＝語氣尊重、用引導式提問而不是責備。',
    '再列出回饋裡漏掉、而且最重要的錯誤（最多 2 個，用上面清單的標題；都有提到就給空陣列）。',
    '如果學員回饋裡有臨床上錯誤的說法，要在 tip 溫和指出。不要給醫療建議，只談教學。如果學員寫了真實姓名或病人資料，在 tip 提醒不要輸入。',
    '只回傳 JSON：{"scores":{"praise":0,"specific":0,"reason":0,"fix":0,"tone":0},"good":"一句肯定學員的話","missed":["…"],"tip":"阿梟給學員的一句建議（50 字內）","xiaoan":"小安收到這段回饋後的一句真實反應（第一人稱，30 字內）"}'
  ].join('\n');
  const res = UrlFetchApp.fetch(`https://generativelanguage.googleapis.com/v1beta/models/${COACH_MODEL}:generateContent`, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { 'x-goog-api-key': key },
    payload: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.4, thinkingConfig: { thinkingLevel: 'low' } }
    })
  });
  if (res.getResponseCode() !== 200) return { ok: false, error: 'AI 暫時忙碌，稍後再試（' + res.getResponseCode() + '）' };
  try {
    const j = JSON.parse(res.getContentText());
    return { ok: true, result: JSON.parse(j.candidates[0].content.parts[0].text) };
  } catch (err) {
    return { ok: false, error: 'AI 回覆格式不對，再試一次' };
  }
}

// 授權外部連線用：在編輯器選這個函式執行一次，看執行紀錄
function testCoach() {
  console.log(JSON.stringify(coach_({ name: '測試', title: '床邊吞嚥評估', ref: '虛構個案', errors: [{ title: '沒咳嗽＝沒吸入', why: '可能靜默吸入', fix: '綜合多項徵象' }], text: '小安你評估很認真！不過沒咳嗽不代表沒吸入，你覺得還可以觀察哪些徵象呢？' })));
}

const GEN_SCHEMA = {
  type: 'OBJECT', required: ['title', 'ref', 'intro', 'secs', 'think'],
  properties: {
    title: { type: 'STRING' }, ref: { type: 'STRING' }, intro: { type: 'STRING' },
    secs: { type: 'ARRAY', items: { type: 'OBJECT', required: ['h', 'lines'], properties: {
      h: { type: 'STRING' },
      lines: { type: 'ARRAY', items: { type: 'OBJECT', required: ['t', 'e'], properties: { t: { type: 'STRING' }, e: { type: 'STRING' } } } } } } },
    think: { type: 'ARRAY', items: { type: 'OBJECT', required: ['id', 'text'], properties: { id: { type: 'STRING' }, text: { type: 'STRING' } } } }
  }
};
// AI 出新題（測試中）：從審過的錯誤庫挑錯，AI 只編新的虛構個案與紀錄寫法。
// 回傳與遊戲關卡相同格式；伺服器會檢查每個錯誤都來自錯誤庫。
function gen_(b) {
  const key = PropertiesService.getScriptProperties().getProperty('GEMINI_KEY');
  if (!key) return { ok: false, error: 'AI 出題尚未開通' };
  const bank = (Array.isArray(b.bank) ? b.bank : []).slice(0, 40)
    .map(x => ({ id: clean_(x.id), sev: clean_(x.sev), title: clean_(x.title), why: String(x.why || '').slice(0, 200), fix: String(x.fix || '').slice(0, 200) }))
    .filter(x => x.id && x.title);
  if (bank.length < 4) return { ok: false, error: '錯誤庫不足' };
  const n = Math.min(6, Math.max(4, Number(b.n) || 5));
  const name = clean_(b.name) || 'anon';
  const cache = CacheService.getScriptCache();
  const ck = 'gen_' + Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyyMMdd') + '_' + name;
  const used = Number(cache.get(ck) || 0);
  if (used >= COACH_DAILY) return { ok: false, error: '今天的 AI 出題次數用完了，明天再來' };
  cache.put(ck, String(used + 1), 21600);
  // 由程式隨機挑錯誤與個案基本資料，AI 不能自己選，題目才會每次不同
  const pick = bank.slice().sort(() => Math.random() - 0.5).slice(0, n);
  const rnd = a => a[Math.floor(Math.random() * a.length)];
  const persona = `${rnd(['陳','林','黃','張','李','王','吳','劉','蔡','楊','許','鄭','謝','郭','洪','曾','邱','廖','賴','周'])}${rnd(['先生','女士'])}（虛構），${45 + Math.floor(Math.random() * 46)} 歲`;
  const prompt = [
    '你是語言治療臨床教師，替教學遊戲出一份「實習生小安寫的、藏有錯誤的紀錄」。',
    `個案基本資料固定用：${persona}。診斷與病程由你設計，但要讓下面指定的錯誤都合理出現，且左右側、失語、偏癱等設定要符合神經解剖。`,
    `紀錄類型：${clean_(b.type) || '床邊吞嚥評估'}。`,
    '規則：',
    '1. 個案完全虛構：姓氏＋先生/女士＋（虛構），不可用真實人名、醫院、日期。年齡 45–90 歲。',
    `2. 下面 ${n} 個錯誤全部都要用到，每個寫成一句紀錄裡的句子，e 填它的 id；一句只放一個錯誤。不可自創其他錯誤。`,
    '3. 另外寫 4–6 句「正確、合理」的句子當干擾，e 留空。正確句子必須完全符合臨床常規、沒有任何爭議，不可以偷偷包含錯誤庫裡任何一種錯誤（例如嗜睡時試餵、血氧下降卻說穩定）。寧可平淡，例如客觀觀察、標準流程、適當轉介。',
    '4. 個案設定要讓這些錯誤合理出現（例如有氣切相關錯誤，個案就要有氣切）。',
    '5. 分成 2–3 段（例如：病歷與主觀、評估過程、建議），每段 2–4 句，每句 15–45 字，繁體中文、台灣醫院用語。',
    '6. intro 是小安交報告時的一句話（第一人稱、有點自信或緊張，30 字內）。',
    '7. think 是小安為什麼會這樣寫的真實想法（第一人稱，25 字內）。',
    `指定錯誤：\n${pick.map(x => `${x.id}｜${x.sev}｜${x.title}｜原因：${x.why}`).join('\n')}`,
    '回傳 JSON：title 格式「床邊吞嚥評估｜簡短個案特徵」；ref 是個案一句話；secs 每段有 h（段名）和 lines（每句 t，有錯的句子 e 填錯誤庫 id，正確句子 e 填空字串）；think 每個錯誤一筆（id、text）。'
  ].join('\n');
  const res = UrlFetchApp.fetch(`https://generativelanguage.googleapis.com/v1beta/models/${COACH_MODEL}:generateContent`, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { 'x-goog-api-key': key },
    payload: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: GEN_SCHEMA, temperature: 0.9, thinkingConfig: { thinkingLevel: 'low' } }
    })
  });
  if (res.getResponseCode() !== 200) return { ok: false, error: 'AI 暫時忙碌，稍後再試（' + res.getResponseCode() + '）' };
  try {
    const j = JSON.parse(res.getContentText());
    const s = JSON.parse(j.candidates[0].content.parts[0].text);
    const byId = {}; bank.forEach(x => byId[x.id] = x);
    const used = new Set();
    const think = {}; (s.think || []).forEach(x => { if (x && x.id) think[x.id] = x.text; });
    s.think = think;
    s.secs = (s.secs || []).map(sec => [String(sec.h || '').slice(0, 20), (sec.lines || []).map(x => {
      const o = { t: String(x.t || '').slice(0, 120) };
      if (x.e && byId[x.e] && !used.has(x.e)) { o.e = x.e; used.add(x.e); }
      return o;
    }).filter(x => x.t)]).filter(x => x[1].length);
    if (used.size < 3) return { ok: false, error: 'AI 出的題目不合格，再試一次' };
    // 第二關：另請 AI 當審題老師，檢查沒標錯的句子；有疑慮的直接拿掉
    const plain = [];
    s.secs.forEach((sec, i) => sec[1].forEach((x, k) => { if (!x.e) plain.push({ i, k, t: x.t }); }));
    const vp = [
      '你是嚴格的語言治療臨床教師，正在審一份教學題目。下面是個案設定與「應該完全正確」的句子。',
      `個案：${s.ref}`,
      '逐句檢查：只要有任何臨床上錯誤、不安全、不符常規、與個案設定矛盾或有爭議之處，就列出它的編號。沒問題的不要列。',
      plain.map((x, n) => `${n}. ${x.t}`).join('\n'),
      '回傳 JSON：bad 是有問題的編號陣列，reasons 是對應原因。'
    ].join('\n');
    const vr = UrlFetchApp.fetch(`https://generativelanguage.googleapis.com/v1beta/models/${COACH_MODEL}:generateContent`, {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { 'x-goog-api-key': key },
      payload: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: vp }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0, thinkingConfig: { thinkingLevel: 'medium' },
          responseSchema: { type: 'OBJECT', required: ['bad', 'reasons'], properties: { bad: { type: 'ARRAY', items: { type: 'INTEGER' } }, reasons: { type: 'ARRAY', items: { type: 'STRING' } } } } }
      })
    });
    if (vr.getResponseCode() !== 200) return { ok: false, error: 'AI 審題暫時忙碌，稍後再試' };
    const v = JSON.parse(JSON.parse(vr.getContentText()).candidates[0].content.parts[0].text);
    const drop = new Set((v.bad || []).map(n => plain[n] && plain[n].i + '_' + plain[n].k).filter(Boolean));
    const removed = (v.bad || []).map((n, z) => plain[n] ? { t: plain[n].t, why: String((v.reasons || [])[z] || '') } : null).filter(Boolean);
    s.secs = s.secs.map((sec, i) => [sec[0], sec[1].filter((x, k) => !drop.has(i + '_' + k))]).filter(x => x[1].length);
    const errors = {};
    used.forEach(id => { const x = byId[id]; errors[id] = { sev: x.sev, title: x.title, why: x.why, fix: x.fix, think: String((s.think || {})[id] || '').slice(0, 60) }; });
    return { ok: true, stage: { id: 'ai_' + Date.now().toString(36), title: String(s.title || 'AI 新題').slice(0, 40), type: clean_(b.type) || '床邊吞嚥評估', ref: String(s.ref || '').slice(0, 150), intro: String(s.intro || '').slice(0, 60), secs: s.secs, errors: errors, ai: true }, removed: removed };
  } catch (err) {
    console.error(err); return { ok: false, error: 'AI 回覆格式不對，再試一次' };
  }
}

// ===================== 督導留言 =====================
const SHEET_NOTE = '督導留言';
function noteSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_NOTE);
  if (!sh) { sh = ss.insertSheet(SHEET_NOTE); sh.getRange(1, 1, 1, 5).setValues([['留言ID', '時間', '學員', '署名', '內容']]).setFontWeight('bold'); sh.setFrozenRows(1); }
  return sh;
}
function teacherOk_(k) { const key = PropertiesService.getScriptProperties().getProperty('TEACHER_KEY'); return !!key && String(k || '') === key; }
// 老師在教師總覽寫留言（要教師密碼）
function addNote_(b) {
  if (!teacherOk_(b.key)) return { ok: false, error: 'key' };
  const name = clean_(b.name), text = String(b.text || '').trim().slice(0, 500), from = clean_(b.from) || '督導';
  if (!name || !text) return { ok: false, error: 'empty' };
  const id = 'n' + Date.now().toString(36);
  noteSheet_().appendRow([id, new Date(), name, from, text]);
  try { linePushName_(name, `📝 ${from}給你的便條：\n${text}\n\n打開小安 App 看看：${APP_URL}`); } catch (err) { console.error(err); }
  return { ok: true, id: id };
}
// 學員 App 讀自己的留言；已讀狀態來自紀錄表的「已讀留言」
function notesFor_(name) {
  name = clean_(name); if (!name) return { ok: true, notes: [] };
  const sh = noteSheet_(), last = sh.getLastRow();
  const read = {};
  readLogFull_().forEach(r => { if (r.name === name && r.type === '已讀留言') read[r.lesson] = 1; });
  const notes = last < 2 ? [] : sh.getRange(2, 1, last - 1, 5).getValues().filter(v => String(v[2]) === name)
    .map(v => ({ id: String(v[0]), t: v[1] instanceof Date ? v[1].getTime() : 0, from: String(v[3]), text: String(v[4]), read: !!read[String(v[0])] }));
  return { ok: true, notes: notes.slice(-30) };
}
function notesAll_(p) {
  if (!teacherOk_(p.key)) return { ok: false, error: 'key' };
  const sh = noteSheet_(), last = sh.getLastRow(), read = {};
  readLogFull_().forEach(r => { if (r.type === '已讀留言') read[r.name + '|' + r.lesson] = r.ts ? r.ts.getTime() : 1; });
  const out = {};
  if (last > 1) sh.getRange(2, 1, last - 1, 5).getValues().forEach(v => {
    const n = String(v[2]); (out[n] = out[n] || []).push({ id: String(v[0]), t: v[1] instanceof Date ? v[1].getTime() : 0, from: String(v[3]), text: String(v[4]), read: read[n + '|' + v[0]] || 0 });
  });
  return { ok: true, notes: out };
}

// ===================== 每日課表（給 LINE 與週報） =====================
const APP_URL = 'https://shuangho-st.github.io/rehab-training/adventure/';
const TEACHER_URL = 'https://shuangho-st.github.io/rehab-training/teacher/';
function workdayIndex_(start, now) {
  const a = new Date(start + 'T00:00:00+08:00'), tz = 'Asia/Taipei';
  const b = new Date(Utilities.formatDate(now, tz, 'yyyy-MM-dd') + 'T00:00:00+08:00');
  if (b < a) return -1;
  let n = 0; const dow = d => Number(Utilities.formatDate(d, tz, 'u')); // 1=一 … 7=日
  for (const t = new Date(a); t < b; t.setDate(t.getDate() + 1)) if (dow(t) <= 5) n++;
  return dow(b) >= 6 ? n - 1 : n;
}
// 每位學員的狀態：開始日、完成的單元、模擬個案、關卡、心情
function learners_() {
  const P = {};
  readLogFull_().forEach(r => {
    if (!r.name) return;
    const u = P[r.name] || (P[r.name] = { role: '', start: '', L: {}, S: {}, G: {}, T: {}, moods: [], alerts: [], last: 0, weekLessons: 0 });
    if (r.role) u.role = r.role;
    const t = r.ts ? r.ts.getTime() : 0; u.last = Math.max(u.last, t);
    if (r.type === '每日課表') u.start = r.note.slice(0, 10);
    if (r.type === '單元完成') { u.L[r.course + '|' + r.lesson] = 1; if (t > Date.now() - 7 * 864e5) u.weekLessons++; }
    if (r.type === '模擬個案' && r.course === '小安的紀錄大冒險' && Number(r.score) > 0) u.G[r.lesson] = Math.max(u.G[r.lesson] || 0, Number(r.score));
    else if (r.type === '模擬個案') u.S[r.course + '|' + r.lesson] = Math.max(u.S[r.course + '|' + r.lesson] || 0, Number(r.score) || 0);
    if (r.type === '自訂任務') u.T[r.lesson] = Number(r.score) !== 0;
    if (r.type === '心情溫度') u.moods.push({ t: t, s: Number(r.score) || 0, note: r.note });
    if (r.type === '求救通知' || r.type === '心情提醒') u.alerts.push({ t: t, type: r.type, title: r.title });
  });
  const C = cfgAll_(); Object.keys(P).forEach(n => { const c = C[n]; if (c) { P[n].cfg = c; if (c.start) P[n].start = c.start; P[n].teachers = c.teachers; } });
  return P;
}
function itemDone_(u, it) {
  const [k, c, id] = it, cn = PLAN_CNAME[c];
  if (k === 'L') return !!u.L[cn + '|' + id];
  if (k === 'T') return !!(u.T && u.T[id]);
  if (k === 'S') return id.split(',').every(s => (u.S[cn + '|' + s] || 0) >= 80);
  return !!u.G[id];
}
function planToday_(u, now) {
  if (!u.start) return null;
  const DAYS = planDaysFor_(u.cfg);
  const i = Math.min(workdayIndex_(u.start, now || new Date()), DAYS.length - 1);
  if (i < 0) return { pre: true };
  const [w, d, items] = DAYS[i];
  const past = DAYS.slice(0, i).reduce((a, x) => a.concat(x[2]), []);
  return { w: w, d: d, items: items, todo: items.filter(x => !itemDone_(u, x)), behind: past.filter(x => !itemDone_(u, x)).length };
}
const itemText_ = it => it[0] === 'T' ? '📌 ' + it[3] : (it[0] === 'G' ? '🎮 小安關卡' : (PLAN_SHORT[it[1]] || it[1])) + '｜' + it[3];

// ===================== LINE 提醒 =====================
// 指令碼屬性 LINE_TOKEN＝LINE 官方帳號 Messaging API 的 channel access token
function lineSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName('LINE綁定');
  if (!sh) { sh = ss.insertSheet('LINE綁定'); sh.getRange(1, 1, 1, 3).setValues([['學員', 'LINE userId', '綁定時間']]).setFontWeight('bold'); sh.setFrozenRows(1); }
  return sh;
}
function lineUsers_() {
  const sh = lineSheet_(), last = sh.getLastRow(), m = {};
  if (last > 1) sh.getRange(2, 1, last - 1, 2).getValues().forEach(v => { if (v[0] && v[1]) m[String(v[0])] = String(v[1]); });
  return m;
}
function lineCall_(path, payload) {
  const token = PropertiesService.getScriptProperties().getProperty('LINE_TOKEN');
  if (!token) return;
  UrlFetchApp.fetch('https://api.line.me/v2/bot/message/' + path, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + token }, payload: JSON.stringify(payload)
  });
}
function linePushName_(name, text) { const id = lineUsers_()[name]; if (id) lineCall_('push', { to: id, messages: [{ type: 'text', text: text.slice(0, 4900) }] }); }
// LINE 的 webhook：學員在官方帳號傳「綁定 123456」（6 位數字是小安 App 裡產生的綁定碼）
function lineWebhook_(body) {
  (body.events || []).forEach(ev => {
    if (ev.type !== 'message' || !ev.message || ev.message.type !== 'text') {
      if (ev.type === 'follow') lineCall_('reply', { replyToken: ev.replyToken, messages: [{ type: 'text', text: '歡迎！請打開小安 App →「📱 LINE 提醒」，把畫面上的綁定碼傳給我，例如：綁定 123456' }] });
      return;
    }
    const txt = String(ev.message.text).trim(), uid = ev.source && ev.source.userId;
    const m = txt.match(/綁定\s*(\d{6})/);
    let reply;
    if (m && uid) {
      const since = Date.now() - 2 * 864e5; let name = '';
      readLogFull_().forEach(r => { if (r.type === 'LINE綁定碼' && r.note === m[1] && r.ts && r.ts.getTime() > since) name = r.name; });
      if (name) {
        const sh = lineSheet_(), users = lineUsers_();
        if (users[name]) { const last = sh.getLastRow(); const v = sh.getRange(2, 1, last - 1, 1).getValues(); v.forEach((x, i) => { if (String(x[0]) === name) sh.getRange(i + 2, 2, 1, 2).setValues([[uid, new Date()]]); }); }
        else sh.appendRow([name, uid, new Date()]);
        reply = `綁定完成！${name}，之後每個上班日早上 7:30 會傳今天的課表給你，傍晚 6 點提醒你記心情溫度。\n傳「今天」可以隨時查今天的課表；傳「取消」可以停止提醒。`;
      } else reply = '找不到這個綁定碼，或已經過期。請在小安 App 重新產生一次。';
    } else if (/^取消/.test(txt) && uid) {
      const sh = lineSheet_(), last = sh.getLastRow();
      if (last > 1) sh.getRange(2, 1, last - 1, 2).getValues().forEach((v, i) => { if (String(v[1]) === uid) sh.getRange(i + 2, 2).setValue(''); });
      reply = '已停止提醒。想再開啟，在小安 App 重新綁定就可以。';
    } else if (/今天|課表/.test(txt) && uid) {
      const name = Object.keys(lineUsers_()).find(n => lineUsers_()[n] === uid);
      reply = name ? morningText_(name, learners_()[name] || {}) : '還沒綁定喔。請在小安 App →「📱 LINE 提醒」取得綁定碼。';
    } else reply = '我是小安的提醒小幫手 🐰\n傳「今天」看今天的課表；需要幫忙請直接打開 App 按「🆘 求救」。';
    lineCall_('reply', { replyToken: ev.replyToken, messages: [{ type: 'text', text: reply }] });
  });
  return { ok: true };
}
function morningText_(name, u) {
  const p = planToday_(u);
  if (!p) return `早安 ${name}！你還沒在小安 App 設定實習開始日，設定後就會排出每天的課表。\n${APP_URL}`;
  if (p.pre) return `早安 ${name}！實習還沒開始，先好好休息。`;
  const lines = [`早安 ${name} ☀️ 今天是第 ${p.w} 週第 ${p.d} 天`];
  const sl = (u.cfg && u.cfg.slots) || [], wd = Number(Utilities.formatDate(new Date(), 'Asia/Taipei', 'u')) - 1;
  if (wd >= 0 && wd < 5 && (sl[wd * 2] || sl[wd * 2 + 1])) lines.push(`🏥 上午：${sl[wd * 2] || '—'}　下午：${sl[wd * 2 + 1] || '—'}`);
  if (p.todo.length) { lines.push('今天要完成：'); p.todo.forEach(x => lines.push('⬜ ' + itemText_(x))); }
  else lines.push('今天的進度已經完成了，好厲害！');
  if (p.behind) lines.push(`之前還有 ${p.behind} 個沒完成，有空再補就好。`);
  lines.push('', '👉 ' + APP_URL);
  return lines.join('\n');
}
const isWeekday_ = () => Number(Utilities.formatDate(new Date(), 'Asia/Taipei', 'u')) <= 5;
// 觸發器：每天 7–8 點（只在週一到週五送）
function lineMorning() {
  if (!isWeekday_()) return;
  const P = learners_(), U = lineUsers_();
  Object.keys(U).forEach(n => lineCall_('push', { to: U[n], messages: [{ type: 'text', text: morningText_(n, P[n] || {}) }] }));
}
// 觸發器：每天 18–19 點，今天還沒記心情的才提醒
function lineEvening() {
  if (!isWeekday_()) return;
  const P = learners_(), U = lineUsers_(), today = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd');
  Object.keys(U).forEach(n => {
    const u = P[n] || { moods: [] };
    if (u.moods.some(m => Utilities.formatDate(new Date(m.t), 'Asia/Taipei', 'yyyy-MM-dd') === today)) return;
    lineCall_('push', { to: U[n], messages: [{ type: 'text', text: `${n}，今天辛苦了 🍵\n花 10 秒記一下今天的心情溫度吧，鹿鹿老師會看見。\n${APP_URL}` }] });
  });
}

// ===================== 給老師的週報 =====================
// 觸發器：每週一 8–9 點。收件者：指令碼屬性 DIGEST_EMAILS（沒設就用 ALERT_EMAILS）
function weeklyDigest() {
  const props = PropertiesService.getScriptProperties();
  const to = String(props.getProperty('DIGEST_EMAILS') || props.getProperty('ALERT_EMAILS') || '').trim();
  if (!to) return;
  const P = learners_(), wk = Date.now() - 7 * 864e5, MOOD = ['', '很低落', '有點累', '普通', '不錯', '很有活力'];
  const names = Object.keys(P).filter(n => /實習/.test(P[n].role)).sort();
  const out = [`學員每週近況（${Utilities.formatDate(new Date(), 'Asia/Taipei', 'M/d')}）`, ''];
  names.forEach(n => {
    const u = P[n], p = planToday_(u), m = u.moods.filter(x => x.t > wk), al = u.alerts.filter(x => x.t > wk);
    const flags = [];
    if (al.some(a => a.type === '求救通知')) flags.push('⚠️ 這週按過求救');
    if (m.some(x => x.s === 1)) flags.push('⚠️ 有一天很低落');
    if (!u.last || u.last < Date.now() - 5 * 864e5) flags.push('⚠️ 5 天以上沒使用');
    if (p && p.behind > 10) flags.push(`⚠️ 課表落後 ${p.behind} 個`);
    out.push(`■ ${n}${u.teachers && u.teachers.length ? '（' + u.teachers.join('、') + '）' : ''}${flags.length ? '　' + flags.join('、') : '　目前沒有警訊'}`);
    out.push(`心情（7 天）：${m.length ? m.map(x => Utilities.formatDate(new Date(x.t), 'Asia/Taipei', 'M/d') + ' ' + MOOD[x.s] + (x.note ? `（${x.note.slice(0, 30)}）` : '')).join('；') : '沒有記錄'}`);
    if (al.length) out.push(`求救／提醒：${al.map(a => Utilities.formatDate(new Date(a.t), 'Asia/Taipei', 'M/d') + ' ' + a.type + (a.title ? '・' + a.title : '')).join('；')}`);
    out.push(`這週讀完 ${u.weekLessons} 個單元${p && !p.pre ? `；課表在第 ${p.w} 週，之前還有 ${p.behind} 個沒完成` : '；還沒設定開始日'}`);
    out.push(`小安關卡通過 ${Object.keys(u.G).length} / 8 關`, '');
  });
  if (!names.length) out.push('這週沒有實習生的紀錄。', '');
  out.push('完整資料請看教師總覽：' + TEACHER_URL, '這封信由課程紀錄系統每週一自動寄出。');
  MailApp.sendEmail({ to: to, subject: '【學員每週近況】' + names.join('、'), body: out.join('\n') });
}

// 第一次設定：在編輯器選 setupTriggers 執行一次（會先清掉舊的同名觸發器）
function setupTriggers() {
  const names = ['lineMorning', 'lineEvening', 'weeklyDigest'];
  ScriptApp.getProjectTriggers().filter(t => names.indexOf(t.getHandlerFunction()) >= 0).forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('lineMorning').timeBased().everyDays(1).atHour(7).nearMinute(30).inTimezone('Asia/Taipei').create();
  ScriptApp.newTrigger('lineEvening').timeBased().everyDays(1).atHour(18).inTimezone('Asia/Taipei').create();
  ScriptApp.newTrigger('weeklyDigest').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(8).inTimezone('Asia/Taipei').create();
}

// ===================== 師生配對與個人課表 =====================
// 「個人設定」表：學員｜帶的老師（逗號分隔）｜開始日｜每週課程 JSON｜自訂任務 JSON｜更新時間｜每週臨床時段 JSON（週一上午…週五下午共 10 格）
const SHEET_CFG = '個人設定';
function cfgSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_CFG);
  if (!sh) { sh = ss.insertSheet(SHEET_CFG); sh.getRange(1, 1, 1, 7).setValues([['學員', '帶的老師', '開始日', '每週課程', '自訂任務', '更新時間', '每週臨床時段']]).setFontWeight('bold'); sh.setFrozenRows(1); }
  return sh;
}
function cfgAll_() {
  const sh = cfgSheet_(), last = sh.getLastRow(), out = {};
  if (last > 1) sh.getRange(2, 1, last - 1, 7).getValues().forEach(v => {
    const j = s => { try { return s ? JSON.parse(String(s)) : null; } catch (e) { return null; } };
    if (v[0]) out[String(v[0])] = { teachers: String(v[1] || '').split(/[,，、]/).map(x => x.trim()).filter(Boolean), start: v[2] instanceof Date ? Utilities.formatDate(v[2], 'Asia/Taipei', 'yyyy-MM-dd') : String(v[2] || ''), weeks: j(v[3]), tasks: j(v[4]) || [], slots: j(v[6]) || [] };
  });
  return out;
}
// 老師在教師總覽存設定（要教師密碼）；沒給的欄位保持原樣
function setCfg_(b) {
  if (!teacherOk_(b.key)) return { ok: false, error: 'key' };
  const name = clean_(b.name); if (!name) return { ok: false, error: 'name' };
  const sh = cfgSheet_(), last = sh.getLastRow();
  let row = 0;
  if (last > 1) sh.getRange(2, 1, last - 1, 1).getValues().forEach((v, i) => { if (String(v[0]) === name) row = i + 2; });
  if (!row) { sh.appendRow([name, '', '', '', '', new Date(), '']); row = sh.getLastRow(); sh.getRange(row, 3).setNumberFormat('@'); }
  const cur = sh.getRange(row, 1, 1, 7).getValues()[0];
  if (b.teachers !== undefined) cur[1] = (Array.isArray(b.teachers) ? b.teachers : String(b.teachers).split(/[,，、]/)).map(x => clean_(x)).filter(Boolean).join(',');
  if (b.start !== undefined) cur[2] = /^\d{4}-\d{2}-\d{2}$/.test(String(b.start)) ? String(b.start) : '';
  if (b.weeks !== undefined) cur[3] = b.weeks ? JSON.stringify(b.weeks).slice(0, 20000) : '';
  if (b.tasks !== undefined) cur[4] = JSON.stringify((b.tasks || []).slice(0, 200).map(t => ({ id: clean_(t.id) || 't' + Date.now().toString(36), w: Number(t.w) || 1, d: Math.min(5, Math.max(1, Number(t.d) || 1)), t: String(t.t || '').slice(0, 120) }))).slice(0, 20000);
  if (b.slots !== undefined) cur[6] = JSON.stringify((b.slots || []).slice(0, 10).map(x => String(x || '').slice(0, 40)));
  sh.getRange(row, 1, 1, 7).setValues([[cur[0], cur[1], cur[2], cur[3], cur[4], new Date(), cur[6]]]);
  return { ok: true, cfg: cfgAll_()[name] };
}
// 學員 App 讀自己的課表設定與已完成的自訂任務
function myPlan_(name) {
  name = clean_(name); const c = cfgAll_()[name] || {};
  const done = {}; readLogFull_().forEach(r => { if (r.name === name && r.type === '自訂任務') done[r.lesson] = Number(r.score) === 0 ? 0 : 1; });
  return { ok: true, start: c.start || '', weeks: c.weeks || null, tasks: c.tasks || [], teachers: c.teachers || [], slots: c.slots || [], done: Object.keys(done).filter(k => done[k]) };
}
// 依個人設定展開每天的項目（與 App 的算法相同）
function planDaysFor_(cfg) {
  const weeks = (cfg && cfg.weeks) || PLAN_DEFAULT, tasks = (cfg && cfg.tasks) || [];
  if (!(cfg && (cfg.weeks || tasks.length))) return PLAN_DAYS;
  const days = [], used = {};
  weeks.forEach(([w, cs]) => {
    const items = [];
    cs.forEach(id => {
      const c = PLAN_LES[id]; if (!c) return; used[id] = (used[id] || 0) + 1;
      const share = weeks.filter(x => x[1].indexOf(id) >= 0).length, k = used[id], per = Math.ceil(c.L.length / share);
      c.L.slice((k - 1) * per, k * per).forEach(([lid, t]) => items.push(['L', id, lid, t]));
      if (k === share && c.C.length) items.push(['S', id, c.C.join(','), '完成模擬個案']);
    });
    PLAN_STAGES.filter(s => s[2] === w).forEach(s => items.push(['G', '', s[0], s[1]]));
    for (let d = 0; d < 5; d++) {
      const a = Math.floor(items.length * d / 5), b = Math.floor(items.length * (d + 1) / 5);
      const its = items.slice(a, b);
      tasks.filter(t => t.w === w && t.d === d + 1).forEach(t => its.push(['T', '', t.id, t.t]));
      days.push([w, d + 1, its]);
    }
  });
  return days;
}

// PLAN_DATA_START（由 tools/gen_plan_gs.js 產生，不要手改）
const PLAN_DAYS = [[1,1,[["L","foundations","a1","病人辨識與病人安全"],["L","foundations","a2","感染控制：手部衛生與隔離"]]],[1,2,[["L","foundations","a3","病房安全與緊急狀況"],["L","foundations","b1","常用醫學縮寫"],["L","foundations","b2","會診流程與會診單"]]],[1,3,[["L","foundations","b3","SOAP 紀錄怎麼寫"],["L","foundations","b4","交班與跨團隊溝通"],["L","foundations","c1","ICF 架構與以人為中心"]]],[1,4,[["L","foundations","c2","專業倫理與隱私"],["L","foundations","c3","與病人和家屬溝通"],["L","foundations","d1","實證臨床入門"]]],[1,5,[["L","foundations","d2","SNAPPS：個案報告的方法"],["L","foundations","d3","觀察日誌與反思"],["S","foundations","s1,s2,s3","完成模擬個案"]]],[2,1,[["L","dysphagia","a1","正常吞嚥：四期與六道瓣膜"],["L","dysphagia","a2","神經控制與不同病灶的表現"],["L","dysphagia","a3","吞嚥與呼吸的協調"]]],[2,2,[["L","dysphagia","b1","接到會診：病歷要看什麼"],["L","dysphagia","b2","進病房前：安全與感控"],["L","dysphagia","b3","與護理師、家屬的溝通"],["L","dysphagia","b4","紀錄與建議的寫法"]]],[2,3,[["L","dysphagia","c1","篩檢工具與它們的限制"],["L","dysphagia","c2","口腔動作與腦神經檢查"],["L","dysphagia","c3","試餵流程與停止標準"],["L","dysphagia","c4","IDDSI 質地分級"]]],[2,4,[["L","dysphagia","c5","代償策略"],["L","dysphagia","d1","靜默吸入與高風險族群"],["L","dysphagia","d2","何時安排儀器檢查"],["L","dysphagia","d3","把評估變成建議"]]],[2,5,[["S","dysphagia","s1,s2,s3","完成模擬個案"],["G","","au1","床邊吞嚥評估｜左側中風第 5 天"],["G","","au2","床邊吞嚥評估｜巴金森氏症、吸入性肺炎後"],["G","","au3","床邊吞嚥評估｜腦幹中風、氣切"]]],[3,1,[["L","dysphagia-tx","a1","代償策略與復健訓練"],["L","dysphagia-tx","a2","神經可塑性與運動劑量"],["L","dysphagia-tx","a3","目標設定與成效指標"]]],[3,2,[["L","dysphagia-tx","b1","依生理問題選擇治療"],["L","dysphagia-tx","b2","舌與咽部的訓練"],["L","dysphagia-tx","b3","舌骨喉部上抬與環咽開口"],["L","dysphagia-tx","b4","氣道保護手法與呼氣肌力訓練"]]],[3,3,[["L","dysphagia-tx","c1","神經肌肉電刺激（NMES）"],["L","dysphagia-tx","c2","生物回饋與其他刺激方法"],["L","dysphagia-tx","c3","以進食為核心的結構化療程"],["L","dysphagia-tx","d1","中風後吞嚥治療與管路移除"]]],[3,4,[["L","dysphagia-tx","d2","頭頸癌病人的吞嚥治療"],["L","dysphagia-tx","d3","衰弱與失智長者：照護目標與共享決策"],["L","dysphagia-tx","d4","氣切病人的吞嚥與說話瓣膜"],["L","dysphagia-tx","d5","家屬衛教與居家練習"]]],[3,5,[["S","dysphagia-tx","s1,s2,s3","完成模擬個案"],["G","","w1","吞嚥｜水嗆咳後還能不能練喝水"],["G","","w2","吞嚥｜意識不佳、氣切病人的口腔刺激"],["G","","w5","吞嚥運動｜高齡、急性咽炎"]]],[4,1,[["L","instrumental","a1","VFSS 與 FEES 的比較"],["L","instrumental","a2","檢查前的準備與流程"]]],[4,2,[["L","instrumental","a3","安全與團隊合作"],["L","instrumental","b1","看什麼：各期的觀察重點"]]],[4,3,[["L","instrumental","b2","吸入的時機與機轉"],["L","instrumental","b3","殘留的判讀與量表"]]],[4,4,[["L","instrumental","c1","報告的寫法"],["L","instrumental","c2","從檢查到治療計畫"]]],[4,5,[["L","instrumental","c3","常見的判讀陷阱"],["S","instrumental","s1,s2","完成模擬個案"]]],[5,1,[["L","aphasia","a1","語言優勢半球與語言網絡"],["L","aphasia","a2","關鍵構造與對應症狀"]]],[5,2,[["L","aphasia","a3","血管分佈與常見病灶型態"],["L","aphasia","a4","雙流模型與進行性失語的病灶"]]],[5,3,[["L","aphasia","b1","流暢度：怎麼判斷才不會錯"],["L","aphasia","b2","聽理解障礙的層次"]]],[5,4,[["L","aphasia","b3","複誦與錯語的種類"],["L","aphasia","b4","命名困難與重要鑑別"]]],[5,5,[["L","aphasia","c1","八型總表"],["L","aphasia","c2","三問決策流程（互動練習）"],["L","aphasia","c3","皮質下失語與其他特殊情況"]]],[6,1,[["L","aphasia","d1","評估前：個案史與影響因素"],["L","aphasia","d2","自發言語樣本：收集與分析"],["L","aphasia","d3","理解與複誦的探測設計"]]],[6,2,[["L","aphasia","d4","命名探測與提示階層"],["L","aphasia","d5","功能性溝通與評估摘要"],["L","aphasia","e0","失語症治療原則"],["L","aphasia","e1","從測驗結果到問題清單"]]],[6,3,[["L","aphasia","e2","治療取向與方法選擇"],["L","aphasia","e3","提示階層與治療中的回饋"],["L","aphasia","e4","治療目標的寫法"],["L","aphasia","e5","劑量、成效與家屬"]]],[6,4,[["L","strategy-goal","a1","從表現找線索"],["L","strategy-goal","a2","提示階層與記錄"],["L","strategy-goal","b1","從他人提醒到自行覺察"],["L","strategy-goal","b2","語誤出現時怎麼回應"]]],[6,5,[["L","strategy-goal","c1","治療目的比動作標準重要"],["L","strategy-goal","c2","SOVT 與吞嚥安全"],["S","strategy-goal","s1,s2,s3","完成模擬個案"],["G","","w3","失語症｜詞彙提取策略課"]]],[7,1,[["L","motor-speech","a1","言語產生的運動控制"],["L","motor-speech","a2","Mayo 分類（一）：弛緩型、痙攣型、單側上運動神經元型"],["L","motor-speech","a3","Mayo 分類（二）：運動失調型、運動不足型、運動過度型、混合型"]]],[7,2,[["L","motor-speech","a4","言語失用（AOS）"],["L","motor-speech","b1","評估前與口腔周邊檢查"],["L","motor-speech","b2","言語作業：持續發聲、交替運動與朗讀"]]],[7,3,[["L","motor-speech","b3","聽知覺判讀：怎麼從聲音找出類型"],["L","motor-speech","b4","可理解度與溝通功能"],["L","motor-speech","b5","評估摘要與鑑別診斷"],["L","motor-speech","c1","動作學習原則"]]],[7,4,[["L","motor-speech","c2","構音障礙治療：依次系統"],["L","motor-speech","c3","言語失用治療"],["L","motor-speech","c4","輔助溝通與溝通夥伴訓練"]]],[7,5,[["L","motor-speech","d1","病房床邊的言語評估"],["L","motor-speech","d2","目標設定與治療計畫"],["S","motor-speech","s1,s2,s3","完成模擬個案"],["G","","w4","右腦中風｜呼吸與發聲課"]]],[8,1,[["L","dysarthria-plan","a1","評估前準備"],["L","dysarthria-plan","a2","評估流程與時間分配"],["L","dysarthria-plan","a3","聽知覺評分：用評分表記錄"],["L","dysarthria-plan","a4","計算可理解度與溝通效率"]]],[8,2,[["L","dysarthria-plan","b1","整理發現：哪個問題影響最大"],["L","dysarthria-plan","b2","寫評估摘要"],["L","dysarthria-plan","c1","問題清單與優先順序"],["L","dysarthria-plan","c2","可刺激性測試：先試再決定"]]],[8,3,[["L","dysarthria-plan","c3","寫治療目標"],["L","dysarthria-plan","c4","設計每一次治療"],["L","dysarthria-plan","c5","追蹤成效與調整計畫"],["S","dysarthria-plan","s1,s2,s3","完成模擬個案"],["L","neurogenic-fluency","a1","什麼是後天神經性不流暢"]]],[8,4,[["L","neurogenic-fluency","a2","和其他不流暢的鑑別"],["L","neurogenic-fluency","a3","心因性不流暢的辨認與態度"],["L","neurogenic-fluency","b1","個案史與評估前準備"],["L","neurogenic-fluency","b2","言語樣本的收集與分析"]]],[8,5,[["L","neurogenic-fluency","b3","鑑別與評估摘要"],["L","neurogenic-fluency","c1","治療取向與策略"],["L","neurogenic-fluency","c2","撰寫治療目標"],["L","neurogenic-fluency","c3","每次治療的安排與成效追蹤"],["S","neurogenic-fluency","s1,s2,s3","完成模擬個案"]]],[9,1,[["L","aphasia-aac","a1","為什麼失語症病人需要溝通輔具"],["L","aphasia-aac","a2","失語症病人的輔具類型"]]],[9,2,[["L","aphasia-aac","a3","設計原則"],["L","aphasia-aac","b1","要評估的能力"]]],[9,3,[["L","aphasia-aac","b2","溝通需求詢問表單：要問什麼"],["L","aphasia-aac","b3","溝通需求詢問表單：怎麼設計"]]],[9,4,[["L","aphasia-aac","c1","版面組織的思考模式"],["L","aphasia-aac","c2","符號、格數、字級與色彩"]]],[9,5,[["L","aphasia-aac","c3","建置、訓練與更新"],["S","aphasia-aac","s1,s2","完成模擬個案"]]],[10,1,[["L","head-neck","a1","手術對吞嚥與說話的影響"],["L","head-neck","a2","放射與化學治療的影響"]]],[10,2,[["L","head-neck","a3","生活品質與心理"],["L","head-neck","b1","治療前與治療中：預防"]]],[10,3,[["L","head-neck","b2","術後與治療後的復健"],["L","head-neck","b3","張口困難"]]],[10,4,[["L","head-neck","c1","全喉切除後的發聲方式"],["L","head-neck","c2","口腔術後的構音"]]],[10,5,[["L","head-neck","c3","造口照護與團隊支持"],["S","head-neck","s1,s2","完成模擬個案"]]],[11,1,[["L","tracheostomy","a1","認識氣切管：構造與功能"],["L","tracheostomy","a4","不同種類氣切管的比較"]]],[11,2,[["L","tracheostomy","a2","氣切對溝通的影響"],["L","tracheostomy","a3","氣切對吞嚥的影響"]]],[11,3,[["L","tracheostomy","b1","說話瓣膜的原理與條件"],["L","tracheostomy","b2","試戴流程"]]],[11,4,[["L","tracheostomy","b3","監測與停止標準"],["L","tracheostomy","c1","氣切病人的吞嚥評估"]]],[11,5,[["L","tracheostomy","c2","說話瓣膜與吞嚥"],["L","tracheostomy","c3","拔管的過程與團隊合作"],["S","tracheostomy","s1,s2","完成模擬個案"]]],[12,1,[["L","cognitive-communication","a1","認知與溝通的關係"],["L","cognitive-communication","a2","篩檢與標準化評估"]]],[12,2,[["L","cognitive-communication","a3","功能性評估"],["L","cognitive-communication","b1","右半球損傷的溝通特徵"]]],[12,3,[["L","cognitive-communication","b2","腦外傷的認知溝通"],["L","cognitive-communication","b3","介入：策略訓練與外在輔助"]]],[12,4,[["L","cognitive-communication","c1","失智症的溝通變化"],["L","cognitive-communication","c2","失智症的介入"]]],[12,5,[["L","cognitive-communication","c3","照顧者溝通訓練"],["S","cognitive-communication","s1,s2","完成模擬個案"]]],[13,1,[["L","voice","a1","發聲生理"],["L","voice","a2","嗓音評估流程"]]],[13,2,[["L","voice","a3","聽知覺與簡易測量"],["L","voice","b1","結構性：聲帶結節、息肉與囊腫"]]],[13,3,[["L","voice","b2","神經性：聲帶麻痺與巴金森氏症"],["L","voice","b3","功能性：肌肉緊張性發聲障礙"]]],[13,4,[["L","voice","c1","嗓音衛生與用聲調整"],["L","voice","c2","直接嗓音治療技巧"]]],[13,5,[["L","voice","c3","類化與成效追蹤"],["S","voice","s1,s2","完成模擬個案"]]],[14,1,[["L","aac","a1","輔助溝通的類型"],["L","aac","a2","適用對象"]]],[14,2,[["L","aac","a3","常見迷思"],["L","aac","b1","特徵配對的評估架構"]]],[14,3,[["L","aac","b2","動作與選擇方式"],["L","aac","b3","語言與符號"]]],[14,4,[["L","aac","c1","建置與教學"],["L","aac","c2","溝通夥伴訓練"]]],[14,5,[["L","aac","c3","追蹤與資源"],["S","aac","s1,s2","完成模擬個案"]]],[15,1,[["L","elderly-care","a1","老化與吞嚥"],["L","elderly-care","a2","衰弱與肌少症"]]],[15,2,[["L","elderly-care","a3","多重用藥與吞嚥"],["L","elderly-care","b1","機構住民的吞嚥篩檢與評估"]]],[15,3,[["L","elderly-care","b2","用餐環境與餵食技巧"],["L","elderly-care","b3","口腔照護"]]],[15,4,[["L","elderly-care","c1","舒適進食與照護目標"],["L","elderly-care","c2","共享決策的實作"]]],[15,5,[["L","elderly-care","c3","與機構團隊合作"],["S","elderly-care","s1,s2","完成模擬個案"]]],[16,1,[["L","interprofessional","a1","團隊成員的角色"],["L","interprofessional","a2","跨團隊溝通"]]],[16,2,[["L","interprofessional","a3","團隊會議與家庭會議"],["L","interprofessional","b1","共享決策的概念與步驟"]]],[16,3,[["L","interprofessional","b2","決策輔助工具"],["L","interprofessional","b3","在吞嚥照護中的應用"]]],[16,4,[["L","interprofessional","c1","傳達困難的消息"],["L","interprofessional","c2","拒絕治療與不遵從建議"]]],[16,5,[["L","interprofessional","c3","倫理原則與困境"],["S","interprofessional","s1,s2","完成模擬個案"]]],[17,1,[["L","evidence","a1","從臨床問題到可搜尋的問題"],["L","evidence","a2","搜尋策略"]]],[17,2,[["L","evidence","a3","資料庫與資源"],["L","evidence","b1","證據等級與研究設計"]]],[17,3,[["L","evidence","b2","評讀一篇治療研究"],["L","evidence","b3","把證據用在病人身上"]]],[17,4,[["L","evidence","c1","成效測量與單一個案設計"],["L","evidence","c2","個案報告的寫法"]]],[17,5,[["L","evidence","c3","發表與倫理"],["S","evidence","s1,s2","完成模擬個案"]]],[18,1,[]],[18,2,[["L","capstone","a1","獨立執業需要的能力"]]],[18,3,[]],[18,4,[["L","capstone","a2","總結評核方式"]]],[18,5,[["S","capstone","s1,s2,s3,s4,s5","完成模擬個案"]]]];
const PLAN_CNAME = {"aac":"輔助溝通系統（AAC）","aphasia":"失語症","aphasia-aac":"失語症溝通輔具設計","capstone":"綜合複習與總結評量","cognitive-communication":"成人認知溝通障礙","dysarthria-plan":"吶吃評估與治療計畫設計","dysphagia":"吞嚥","dysphagia-tx":"吞嚥治療","elderly-care":"高齡與護理之家吞嚥照護","evidence":"實證臨床與個案報告","foundations":"臨床基礎與專業規範","head-neck":"頭頸癌的吞嚥與溝通","instrumental":"儀器吞嚥檢查判讀","interprofessional":"跨團隊合作與共享決策","motor-speech":"運動言語","neurogenic-fluency":"神經性不流暢：評估與治療計畫設計","strategy-goal":"選對策略、訂對目標","tracheostomy":"氣切與說話瓣膜","voice":"嗓音障礙"};
const PLAN_SHORT = {"foundations":"臨床基礎與專業規範","dysphagia":"成人吞嚥評估","dysphagia-tx":"成人吞嚥治療","aphasia":"成人失語症","motor-speech":"運動言語障礙","dysarthria-plan":"吶吃評估與治療計畫設計","neurogenic-fluency":"神經性不流暢","aphasia-aac":"失語症溝通輔具設計","aac":"輔助溝通系統","cognitive-communication":"成人認知溝通障礙","voice":"嗓音障礙","tracheostomy":"氣切與說話瓣膜","head-neck":"頭頸癌的吞嚥與溝通","instrumental":"儀器吞嚥檢查判讀","elderly-care":"高齡與護理之家吞嚥照護","evidence":"實證臨床與個案報告","interprofessional":"跨團隊合作與共享決策","strategy-goal":"選對策略、訂對目標","capstone":"綜合複習與總結評量"};
const PLAN_DEFAULT = [[1,["foundations"]],[2,["dysphagia"]],[3,["dysphagia-tx"]],[4,["instrumental"]],[5,["aphasia"]],[6,["aphasia","strategy-goal"]],[7,["motor-speech"]],[8,["dysarthria-plan","neurogenic-fluency"]],[9,["aphasia-aac"]],[10,["head-neck"]],[11,["tracheostomy"]],[12,["cognitive-communication"]],[13,["voice"]],[14,["aac"]],[15,["elderly-care"]],[16,["interprofessional"]],[17,["evidence"]],[18,["capstone"]]];
const PLAN_LES = {"aac":{"L":[["a1","輔助溝通的類型"],["a2","適用對象"],["a3","常見迷思"],["b1","特徵配對的評估架構"],["b2","動作與選擇方式"],["b3","語言與符號"],["c1","建置與教學"],["c2","溝通夥伴訓練"],["c3","追蹤與資源"]],"C":["s1","s2"]},"aphasia":{"L":[["a1","語言優勢半球與語言網絡"],["a2","關鍵構造與對應症狀"],["a3","血管分佈與常見病灶型態"],["a4","雙流模型與進行性失語的病灶"],["b1","流暢度：怎麼判斷才不會錯"],["b2","聽理解障礙的層次"],["b3","複誦與錯語的種類"],["b4","命名困難與重要鑑別"],["c1","八型總表"],["c2","三問決策流程（互動練習）"],["c3","皮質下失語與其他特殊情況"],["d1","評估前：個案史與影響因素"],["d2","自發言語樣本：收集與分析"],["d3","理解與複誦的探測設計"],["d4","命名探測與提示階層"],["d5","功能性溝通與評估摘要"],["e0","失語症治療原則"],["e1","從測驗結果到問題清單"],["e2","治療取向與方法選擇"],["e3","提示階層與治療中的回饋"],["e4","治療目標的寫法"],["e5","劑量、成效與家屬"]],"C":[]},"aphasia-aac":{"L":[["a1","為什麼失語症病人需要溝通輔具"],["a2","失語症病人的輔具類型"],["a3","設計原則"],["b1","要評估的能力"],["b2","溝通需求詢問表單：要問什麼"],["b3","溝通需求詢問表單：怎麼設計"],["c1","版面組織的思考模式"],["c2","符號、格數、字級與色彩"],["c3","建置、訓練與更新"]],"C":["s1","s2"]},"capstone":{"L":[["a1","獨立執業需要的能力"],["a2","總結評核方式"]],"C":["s1","s2","s3","s4","s5"]},"cognitive-communication":{"L":[["a1","認知與溝通的關係"],["a2","篩檢與標準化評估"],["a3","功能性評估"],["b1","右半球損傷的溝通特徵"],["b2","腦外傷的認知溝通"],["b3","介入：策略訓練與外在輔助"],["c1","失智症的溝通變化"],["c2","失智症的介入"],["c3","照顧者溝通訓練"]],"C":["s1","s2"]},"dysarthria-plan":{"L":[["a1","評估前準備"],["a2","評估流程與時間分配"],["a3","聽知覺評分：用評分表記錄"],["a4","計算可理解度與溝通效率"],["b1","整理發現：哪個問題影響最大"],["b2","寫評估摘要"],["c1","問題清單與優先順序"],["c2","可刺激性測試：先試再決定"],["c3","寫治療目標"],["c4","設計每一次治療"],["c5","追蹤成效與調整計畫"]],"C":["s1","s2","s3"]},"dysphagia":{"L":[["a1","正常吞嚥：四期與六道瓣膜"],["a2","神經控制與不同病灶的表現"],["a3","吞嚥與呼吸的協調"],["b1","接到會診：病歷要看什麼"],["b2","進病房前：安全與感控"],["b3","與護理師、家屬的溝通"],["b4","紀錄與建議的寫法"],["c1","篩檢工具與它們的限制"],["c2","口腔動作與腦神經檢查"],["c3","試餵流程與停止標準"],["c4","IDDSI 質地分級"],["c5","代償策略"],["d1","靜默吸入與高風險族群"],["d2","何時安排儀器檢查"],["d3","把評估變成建議"]],"C":["s1","s2","s3"]},"dysphagia-tx":{"L":[["a1","代償策略與復健訓練"],["a2","神經可塑性與運動劑量"],["a3","目標設定與成效指標"],["b1","依生理問題選擇治療"],["b2","舌與咽部的訓練"],["b3","舌骨喉部上抬與環咽開口"],["b4","氣道保護手法與呼氣肌力訓練"],["c1","神經肌肉電刺激（NMES）"],["c2","生物回饋與其他刺激方法"],["c3","以進食為核心的結構化療程"],["d1","中風後吞嚥治療與管路移除"],["d2","頭頸癌病人的吞嚥治療"],["d3","衰弱與失智長者：照護目標與共享決策"],["d4","氣切病人的吞嚥與說話瓣膜"],["d5","家屬衛教與居家練習"]],"C":["s1","s2","s3"]},"elderly-care":{"L":[["a1","老化與吞嚥"],["a2","衰弱與肌少症"],["a3","多重用藥與吞嚥"],["b1","機構住民的吞嚥篩檢與評估"],["b2","用餐環境與餵食技巧"],["b3","口腔照護"],["c1","舒適進食與照護目標"],["c2","共享決策的實作"],["c3","與機構團隊合作"]],"C":["s1","s2"]},"evidence":{"L":[["a1","從臨床問題到可搜尋的問題"],["a2","搜尋策略"],["a3","資料庫與資源"],["b1","證據等級與研究設計"],["b2","評讀一篇治療研究"],["b3","把證據用在病人身上"],["c1","成效測量與單一個案設計"],["c2","個案報告的寫法"],["c3","發表與倫理"]],"C":["s1","s2"]},"foundations":{"L":[["a1","病人辨識與病人安全"],["a2","感染控制：手部衛生與隔離"],["a3","病房安全與緊急狀況"],["b1","常用醫學縮寫"],["b2","會診流程與會診單"],["b3","SOAP 紀錄怎麼寫"],["b4","交班與跨團隊溝通"],["c1","ICF 架構與以人為中心"],["c2","專業倫理與隱私"],["c3","與病人和家屬溝通"],["d1","實證臨床入門"],["d2","SNAPPS：個案報告的方法"],["d3","觀察日誌與反思"]],"C":["s1","s2","s3"]},"head-neck":{"L":[["a1","手術對吞嚥與說話的影響"],["a2","放射與化學治療的影響"],["a3","生活品質與心理"],["b1","治療前與治療中：預防"],["b2","術後與治療後的復健"],["b3","張口困難"],["c1","全喉切除後的發聲方式"],["c2","口腔術後的構音"],["c3","造口照護與團隊支持"]],"C":["s1","s2"]},"instrumental":{"L":[["a1","VFSS 與 FEES 的比較"],["a2","檢查前的準備與流程"],["a3","安全與團隊合作"],["b1","看什麼：各期的觀察重點"],["b2","吸入的時機與機轉"],["b3","殘留的判讀與量表"],["c1","報告的寫法"],["c2","從檢查到治療計畫"],["c3","常見的判讀陷阱"]],"C":["s1","s2"]},"interprofessional":{"L":[["a1","團隊成員的角色"],["a2","跨團隊溝通"],["a3","團隊會議與家庭會議"],["b1","共享決策的概念與步驟"],["b2","決策輔助工具"],["b3","在吞嚥照護中的應用"],["c1","傳達困難的消息"],["c2","拒絕治療與不遵從建議"],["c3","倫理原則與困境"]],"C":["s1","s2"]},"motor-speech":{"L":[["a1","言語產生的運動控制"],["a2","Mayo 分類（一）：弛緩型、痙攣型、單側上運動神經元型"],["a3","Mayo 分類（二）：運動失調型、運動不足型、運動過度型、混合型"],["a4","言語失用（AOS）"],["b1","評估前與口腔周邊檢查"],["b2","言語作業：持續發聲、交替運動與朗讀"],["b3","聽知覺判讀：怎麼從聲音找出類型"],["b4","可理解度與溝通功能"],["b5","評估摘要與鑑別診斷"],["c1","動作學習原則"],["c2","構音障礙治療：依次系統"],["c3","言語失用治療"],["c4","輔助溝通與溝通夥伴訓練"],["d1","病房床邊的言語評估"],["d2","目標設定與治療計畫"]],"C":["s1","s2","s3"]},"neurogenic-fluency":{"L":[["a1","什麼是後天神經性不流暢"],["a2","和其他不流暢的鑑別"],["a3","心因性不流暢的辨認與態度"],["b1","個案史與評估前準備"],["b2","言語樣本的收集與分析"],["b3","鑑別與評估摘要"],["c1","治療取向與策略"],["c2","撰寫治療目標"],["c3","每次治療的安排與成效追蹤"]],"C":["s1","s2","s3"]},"strategy-goal":{"L":[["a1","從表現找線索"],["a2","提示階層與記錄"],["b1","從他人提醒到自行覺察"],["b2","語誤出現時怎麼回應"],["c1","治療目的比動作標準重要"],["c2","SOVT 與吞嚥安全"]],"C":["s1","s2","s3"]},"tracheostomy":{"L":[["a1","認識氣切管：構造與功能"],["a4","不同種類氣切管的比較"],["a2","氣切對溝通的影響"],["a3","氣切對吞嚥的影響"],["b1","說話瓣膜的原理與條件"],["b2","試戴流程"],["b3","監測與停止標準"],["c1","氣切病人的吞嚥評估"],["c2","說話瓣膜與吞嚥"],["c3","拔管的過程與團隊合作"]],"C":["s1","s2"]},"voice":{"L":[["a1","發聲生理"],["a2","嗓音評估流程"],["a3","聽知覺與簡易測量"],["b1","結構性：聲帶結節、息肉與囊腫"],["b2","神經性：聲帶麻痺與巴金森氏症"],["b3","功能性：肌肉緊張性發聲障礙"],["c1","嗓音衛生與用聲調整"],["c2","直接嗓音治療技巧"],["c3","類化與成效追蹤"]],"C":["s1","s2"]}};
const PLAN_STAGES = [["au1","床邊吞嚥評估｜左側中風第 5 天",2],["au2","床邊吞嚥評估｜巴金森氏症、吸入性肺炎後",2],["au3","床邊吞嚥評估｜腦幹中風、氣切",2],["w1","吞嚥｜水嗆咳後還能不能練喝水",3],["w2","吞嚥｜意識不佳、氣切病人的口腔刺激",3],["w5","吞嚥運動｜高齡、急性咽炎",3],["w3","失語症｜詞彙提取策略課",6],["w4","右腦中風｜呼吸與發聲課",7]];
// PLAN_DATA_END
