# 語言治療師面試預約（獨立 Apps Script）

公開的面試預約網頁，附屬於「面試預約（組長專用）」試算表。應徵者自己選日期，每個時段滿 2 人就額滿。

- `Code.gs`：時段 `SLOTS`、人數上限 `CAPACITY`、截止時間 `DEADLINE` 改這裡
- `Index.html`：預約頁面
- 預約紀錄在試算表「預約」分頁；同一個 Email 再預約一次會把舊的標成「已改期」
- 合併到 `main` 時，`.github/workflows/deploy-interview-booking.yml` 會推送程式並更新同一個部署，網址不變
