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
  try { const b0 = JSON.parse(e.postData.contents || '{}'); if (b0.action === 'coach') return json_(coach_(b0)); if (b0.action === 'gen') return json_(gen_(b0)); } catch (err) { if (String(e.postData && e.postData.contents || '').indexOf('"action"') >= 0) return json_({ ok: false, error: String(err) }); }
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
    const u = people[r.name] || (people[r.name] = { role: '', last: null, moods: [], alerts: [], game: [], tasks: {}, coach: [], start: '', courses: {}, logs: 0, sec: 0 });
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
    if (r.type === '單元完成' || (r.type === '模擬個案' && r.course !== '小安的紀錄大冒險')) {
      const c = u.courses[r.course] || (u.courses[r.course] = { L: {}, S: {}, last: 0 });
      if (r.type === '單元完成') { c.L[r.lesson] = 1; u.sec += Number(r.sec) || 0; } else c.S[r.lesson] = Math.max(c.S[r.lesson] || 0, Number(r.score) || 0);
      c.last = Math.max(c.last, t);
    }
  });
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
