/**
 * 線上課程更新通知（組長專用）
 * GitHub 的 main 有課程更新時，.github/workflows/notify-learners.yml 會把 commit 編號送到這裡。
 * 本程式自己向 GitHub（公開 repo）查這次改了哪些課程，再寄信給「學員名單」裡有勾「啟用」的人。
 * 不收任何外部傳來的信件內容，所以不需要密碼；同一個 commit 只寄一次。
 * commit 訊息含「[不通知]」時不寄。
 */
const REPO = 'shuangho-st/rehab-training';
const TAB_LIST = '學員名單', TAB_LOG = '寄送紀錄', TAB_SET = '設定';
const SKIP_DIRS = ['gas', 'st-portal', 'wish-survey', 'interview-booking', 'tools', 'icons', 'course-notify', '.github', 'roadmap'];
const DEFAULTS = [['課程網址（結尾要有 /）', 'https://shuangho-st.github.io/rehab-training/'], ['寄件人名稱', '語言治療組 線上課程'], ['暫停寄信（填 是 就不寄）', '']];

function onOpen() {
  SpreadsheetApp.getUi().createMenu('課程通知').addItem('第一次使用：建立分頁並授權', 'setup').addItem('寄一封測試信給自己', 'testMail').addToUi();
}

function setup() {
  const ss = SpreadsheetApp.getActive();
  let s = ss.getSheetByName(TAB_LIST);
  if (!s) {
    s = ss.insertSheet(TAB_LIST);
    s.getRange(1, 1, 1, 4).setValues([['姓名', 'Email', '收哪些課程（空白＝全部；可填資料夾名或課名關鍵字，用、分隔）', '啟用']]).setFontWeight('bold');
    s.getRange(2, 4, 199, 1).insertCheckboxes();
    s.setFrozenRows(1); s.setColumnWidth(2, 240); s.setColumnWidth(3, 360);
  }
  if (!ss.getSheetByName(TAB_LOG)) {
    const l = ss.insertSheet(TAB_LOG);
    l.getRange(1, 1, 1, 6).setValues([['時間', 'commit', '更新的課程', '更新說明', '收件人數', '結果']]).setFontWeight('bold');
    l.setFrozenRows(1);
  }
  if (!ss.getSheetByName(TAB_SET)) {
    const t = ss.insertSheet(TAB_SET);
    t.getRange(1, 1, DEFAULTS.length, 2).setValues(DEFAULTS); t.setColumnWidth(1, 220); t.setColumnWidth(2, 380);
  }
  const d = ss.getSheetByName('工作表1') || ss.getSheetByName('Sheet1');
  if (d && ss.getSheets().length > 1) ss.deleteSheet(d);
  UrlFetchApp.fetch('https://api.github.com/repos/' + REPO, { muteHttpExceptions: true });
  MailApp.getRemainingDailyQuota();
}

function testMail() {
  const me = Session.getActiveUser().getEmail();
  MailApp.sendEmail({ to: me, name: setting_('寄件人名稱'), subject: '【測試】線上課程更新通知', body: '這是測試信。正式寄出時，學員會收到更新的課程名稱、更新說明與上課連結。' });
  SpreadsheetApp.getActive().toast('已寄到 ' + me);
}

function doGet() { return json_({ ok: true, service: 'course-notify' }); }

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const sha = String(body.sha || '').replace(/[^0-9a-f]/gi, '');
    const before = String(body.before || '').replace(/[^0-9a-f]/gi, '');
    if (sha.length < 7) return json_({ ok: false, error: 'no sha' });
    const ss = SpreadsheetApp.getActive();
    const log = ss.getSheetByName(TAB_LOG);
    if (!log) return json_({ ok: false, error: '尚未執行 setup' });
    const done = log.getLastRow() > 1 ? log.getRange(2, 2, log.getLastRow() - 1, 1).getValues().map(r => String(r[0])) : [];
    if (done.indexOf(sha) >= 0) return json_({ ok: true, skipped: 'already sent' });

    const info = changes_(sha, before);
    const stamp = new Date();
    if (!info.courses.length) { log.appendRow([stamp, sha, '', info.message, 0, '沒有課程變動，不寄']); return json_({ ok: true, sent: 0 }); }
    if (/\[不通知\]/.test(info.allMessages)) { log.appendRow([stamp, sha, names_(info.courses), info.message, 0, 'commit 標示不通知']); return json_({ ok: true, sent: 0 }); }
    if (setting_('暫停寄信（填 是 就不寄）') === '是') { log.appendRow([stamp, sha, names_(info.courses), info.message, 0, '設定為暫停寄信']); return json_({ ok: true, sent: 0 }); }

    const base = setting_('課程網址（結尾要有 /）') || DEFAULTS[0][1];
    const list = ss.getSheetByName(TAB_LIST);
    const rows = list && list.getLastRow() > 1 ? list.getRange(2, 1, list.getLastRow() - 1, 4).getValues() : [];
    let sent = 0; const fails = [];
    rows.forEach(r => {
      const name = String(r[0]).trim(), to = String(r[1]).trim(), want = String(r[2]).trim(), on = r[3] === true;
      if (!on || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return;
      const keys = want ? want.split(/[、,，\s]+/).filter(Boolean) : [];
      const mine = info.courses.filter(c => !keys.length || keys.some(k => c.dir.indexOf(k) >= 0 || c.title.indexOf(k) >= 0));
      if (!mine.length) return;
      const lines = mine.map(c => '・' + c.title + '\n  ' + base + c.dir + '/');
      try {
        MailApp.sendEmail({
          to: to, name: setting_('寄件人名稱') || DEFAULTS[1][1],
          subject: '【課程更新】' + mine.map(c => c.title).join('、'),
          body: (name ? name + ' 你好：\n\n' : '你好：\n\n') + '線上課程有更新，請找時間上課：\n\n' + lines.join('\n\n') +
            '\n\n更新說明：' + info.message + '\n\n用同一個姓名登錄，進度會自動接回。\n（本信由系統自動寄出）'
        });
        sent++;
      } catch (err) { fails.push(to); }
    });
    log.appendRow([stamp, sha, names_(info.courses), info.message, sent, fails.length ? '失敗：' + fails.join('、') : '已寄出']);
    return json_({ ok: true, sent: sent, failed: fails.length });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

// 向 GitHub 查這次 push 改了哪些課程資料夾，以及 commit 訊息
function changes_(sha, before) {
  const api = 'https://api.github.com/repos/' + REPO;
  const opt = { muteHttpExceptions: true, headers: { Accept: 'application/vnd.github+json' } };
  let files = [], msgs = [];
  if (before && !/^0+$/.test(before)) {
    const r = UrlFetchApp.fetch(api + '/compare/' + before + '...' + sha, opt);
    if (r.getResponseCode() === 200) {
      const j = JSON.parse(r.getContentText());
      files = (j.files || []).map(f => f.filename);
      msgs = (j.commits || []).map(c => c.commit.message);
    }
  }
  if (!msgs.length) {
    const r = UrlFetchApp.fetch(api + '/commits/' + sha, opt);
    if (r.getResponseCode() !== 200) throw new Error('GitHub 查不到 commit ' + sha);
    const j = JSON.parse(r.getContentText());
    files = (j.files || []).map(f => f.filename);
    msgs = [j.commit.message];
  }
  const dirs = [];
  files.forEach(f => { const p = f.split('/'); if (p.length > 1 && SKIP_DIRS.indexOf(p[0]) < 0 && dirs.indexOf(p[0]) < 0) dirs.push(p[0]); });
  const courses = [];
  dirs.forEach(d => {
    const r = UrlFetchApp.fetch('https://raw.githubusercontent.com/' + REPO + '/' + sha + '/' + d + '/index.html', { muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) return;
    const m = r.getContentText().match(/<title>([^<]*)<\/title>/);
    courses.push({ dir: d, title: m ? m[1].split('｜')[0].trim() || d : d });
  });
  const clean = s => String(s).split('\n')[0].replace(/\[不通知\]/g, '').trim();
  return { courses: courses, message: msgs.map(clean).filter(Boolean).join('；').slice(0, 500), allMessages: msgs.join('\n') };
}

function names_(cs) { return cs.map(c => c.title).join('、'); }
function setting_(k) {
  const t = SpreadsheetApp.getActive().getSheetByName(TAB_SET);
  if (!t) return '';
  const v = t.getRange(1, 1, Math.max(t.getLastRow(), 1), 2).getValues().find(r => r[0] === k);
  return v ? String(v[1]).trim() : '';
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
