# 部署共用 Apps Script（給 Claude Code 的操作說明）

目標：建立一份新的 Google 試算表與綁定的 Apps Script（`gas/shared/Code.gs`），部署成「所有人皆可存取（不需登入）」的網頁應用程式，取得 `/exec` 網址，再把網址接到 12 門課程並推上 GitHub。

## 0. 前置（使用者要自己做的事）
- 到 https://script.google.com/home/usersettings 開啟「Google Apps Script API」。
- 使用的 Google 帳號：建議用個人 Gmail（學校網域可能不允許「不需登入」的存取）。

## 1. 安裝與登入 clasp
```
npm install -g @google/clasp
clasp --version
clasp login        # 會開瀏覽器，請使用者登入並同意
```
clasp 2.x 與 3.x 的指令名稱不同（例如 3.x 用 `create-script`、`create-deployment`），請依 `clasp --help` 調整。

## 2. 建立試算表與綁定腳本
在 repo 根目錄：
```
cd gas/shared
clasp create --type sheets --title "UGY實習生線上課程紀錄" --rootDir .
```
- 若 clasp 覆寫了 `appsscript.json` 或 `Code.gs`，用 git 還原這兩個檔案（`git checkout -- appsscript.json Code.gs`），刪除 clasp 產生的其他 .gs（例如 `Code.js` 預設檔）。
- `.clasp.json` 不要 commit（含腳本 ID，加入 .gitignore）。

## 3. 上傳並部署
```
clasp push -f
clasp deploy --description "v1"
```
從輸出取得 deploymentId，網址為：
`https://script.google.com/macros/s/<deploymentId>/exec`

## 4. 第一次授權（使用者要自己點）
```
clasp open    # 或 clasp open-script
```
在編輯器選 `testInsert` → 執行 → 依畫面授權。執行成功後，試算表會出現「紀錄」與「總覽_測試課程」。
確認：用瀏覽器（無痕視窗）開 `/exec` 網址，應看到 `{"ok":true,"service":"st-intern-courses"}`，不需要登入。
若要求登入：在 Apps Script 編輯器「部署 → 管理部署作業」把「誰可以存取」改成「所有人」再部署新版本。

## 5. 把網址接到 12 門課
- 在 `tools/gen_course.py` 把 `MULTI_API = ''` 改成上面的網址，執行：
```
python3 tools/gen_course.py
```
  （會重新產生 11 門課：foundations、instrumental、head-neck、tracheostomy、cognitive-communication、voice、aac、elderly-care、interprofessional、evidence、capstone）
- `motor-speech/index.html`：把 `const API_URL = '';` 那一行改成同一個網址（運動言語課程也改用共用試算表）。
- 檢查：`grep -l "script.google.com/macros/s/" */index.html` 應包含上面 12 門課。

## 6. 推上 GitHub
```
git add -A && git commit -m "接上共用 Apps Script 紀錄網址" && git push origin main
```
完成後告訴使用者：試算表名稱、/exec 網址、已接上的 12 門課。之後若修改 Code.gs，要 `clasp push -f` 後用「管理部署作業 → 編輯 → 新版本」更新，網址才會維持不變（`clasp deploy -i <deploymentId>`）。
