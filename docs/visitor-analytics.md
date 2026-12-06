# 療癒同行・維護手冊

## 修改範圍

需求依 Healing_Visitor_Analytics_System_Spec_V3.0.md。既有首頁只增加 load 後非同步載入 `visitor-counter.js`；未改森林、角色、文字、材質、鏡頭或原有 CSS。新卡片使用 Shadow DOM，為純資訊卡，不含連結、按鈕或同意視窗，所有指標事件穿透至原場景。開啟原面板或角色對話時隱藏卡片，關閉後恢復；手機避開底部功能列。主要字級維持 16px；祝福文字依使用者要求為 14px 單行。

依使用者最新要求，訪客統計採自動模式，取代規格初版的手動選擇流程。不讀取舊版 localStorage 允許／拒絕偏好，也不將自動模式描述成訪客曾主動點選同意。原 service worker 僅增加新元件快取、版本更新及 `/api/`、`/admin/` 不快取規則，防止管理資料寫入離線快取或覆蓋首頁。

## 入口

- 正式前台：https://sdgs-mindful-healing.vercel.app/
- 預定正式後台：https://sdgs-mindful-healing.vercel.app/admin/visitors
- 本機前台：http://127.0.0.1:8080/
- 本機後台：http://127.0.0.1:8080/admin/visitors

正式管理入口須完成正式 migration 與部署才可使用。登入頁可公開載入；所有統計 API 均於伺服器端驗證權限。

## 本機隔離驗收

Node.js 24，先 `npm ci`，再 `npm test`。測試只使用本機暫存 libSQL 資料庫。

執行 `npm run build`、`node scripts/preview-local.js` 開啟隔離預覽。資料在被 git 忽略的 `.local/preview.db`，不讀正式設定檔，不連接 Turso。預覽帳號 `preview-admin`、密碼 `Local-preview-only-2026` 僅適用此隔離預覽，禁止移至正式環境。開啟頁面即自動記錄真實的本機測試造訪；程式不預填訪客數。

Windows 的 libSQL 原生 binding 有已知失敗 COMMIT 後未釋放 statement／檔案鎖的限制，見 [上游議題](https://github.com/tursodatabase/libsql-client-ts/issues/361)。本機 client 限制單連線，測試結束以 GC 釋放原生資源。正式 Turso 使用遠端協定；本機並發測試不等於跨伺服器 Turso 壓力驗證。

## 環境設定

來源設定檔由管理者提供，禁止提交或回傳其值：

| 來源設定名稱 | Vercel server-only 名稱 |
| --- | --- |
| sdgs-mindful-healing_TURSO_AUTH_URL | TURSO_DATABASE_URL |
| sdgs-mindful-healing_TURSO_AUTH_TOKEN | TURSO_AUTH_TOKEN |

其他設定見 `.env.example`。`VISITOR_SESSION_SECRET`、`VISITOR_IP_HASH_SECRET` 分別使用至少 32 字元的不同隨機值；`CRON_SECRET` 使用另一個隨機值。不得使用 NEXT_PUBLIC、VITE、PUBLIC 前綴。金鑰不放在程式、URL 或瀏覽器。

`VISITOR_ANALYTICS_ENABLED=false` 為總開關；資料庫 `visitor_settings.collection_enabled` 是第二層開關，兩者都要啟用。金鑰或資料所在地告知未完成時 fail closed。`VISITOR_STORE_RAW_IP=false` 預設不保存完整 IP。管理者另行核准後才可改 true，並配置獨立 32-byte base64 AES 金鑰、版本及最多 30 天保存期限。

`VISITOR_PRIVACY_CONTACT_EMAIL=vinnyhuang.enfj@gmail.com` 為使用者指定的資料權利聯絡信箱。`VISITOR_DATA_REGION_NOTICE` 記錄處理與儲存資訊。本次核對連線設定的 aws-ap-northeast-1 區域標記、Turso 官方區域對照（日本東京）及 AWS Cloud 同區 S3／持續備份架構；Vercel 函式設定為美國維吉尼亞 iad1，另有管理者本機備份。來源：[AWS 區域對照](https://turso.tech/blog/turso-cloud-now-runs-in-singapore-and-frankfurt)、[AWS Cloud 儲存與持續備份](https://turso.tech/blog/how-does-the-turso-cloud-keep-your-data-durable-and-safe)。此為設定與供應商文件核對，非對供應商內部備份的獨立稽核。

環境由 `VERCEL_ENV` 決定，非 Vercel 才使用 `VISITOR_ENVIRONMENT`。正式、預覽、開發優先獨立 DB；共用時所有查詢、主鍵及彙總均隔離 environment。禁止將測試造訪寫入 production。Preview 未提供隔離 Turso 前保持無 DB、蒐集關閉。

## Migration、備份與正式發布

1. 重新唯讀檢查目標資料庫與目前 Git/Vercel 對應，確認沒有其他專案資料。已知首次檢查沒有應用資料表，無可稽核歷史基準，因此從 0 開始。
2. 將設定載入目前 shell 的 server-only 環境，執行 `node scripts/backup.js`。快照在 `.local/backups/`，包含假名化明細時視為敏感資料，限制存取並納入備份保留／刪除政策；不得公開或提交。
3. 在隔離環境執行 migration 與測試。`migrations/001-visitors.sql` 僅新增 16 張 `visitor_` 資料表及索引，不使用 DROP、TRUNCATE、REPLACE 或推測歷史資料。`scripts/migrate.js` 偵測到不相容舊表時中止，需另寫並審核 additive migration。
4. 建立首位管理者：使用 `passwordHash()` 產生 scrypt 雜湊，設定 `VISITOR_ADMIN_USERNAME`、`VISITOR_ADMIN_PASSWORD_HASH`。不得將明文密碼放入 Vercel。這兩項只供 migration 建立初始帳號。
5. 管理者確認正式建表／部署、隱私目的、儲存／備份地區與聯絡管道。規格第 1、11 節明訂正式 migration 及部署須人工確認。
6. 核准後 `node scripts/migrate.js --confirm-additive-schema`，建立 production 設定與初始帳號，蒐集仍關閉。此旗標不代表自行取得核准。
7. 部署經驗收的 commit，等待 Vercel Ready。核對公開 count、登入、權限、CSV、Cache-Control 與既有森林操作。不得以正式訪客造假測試；正式驗收開啟蒐集前先完成畫面檢查；啟用後只唯讀查核，不寫入人工測試訪客。
8. 地區等告知完成後，設定總開關 true，重新部署，再由管理後台啟用。正式人次來自自動模式下的實際造訪，排除已辨識機器人與預載。

`npm run build` 只將明確允許的前台檔案複製到 public。Vercel 從根目錄 api 建置 Node function；lib、SQL、文件、env、測試及 .local 不出現在 public。`.vercelignore` 另外排除本機機密與測試預覽程式。

## 計數與資料流程

頁面前景載入 → 讀取伺服器啟用狀態 → server 簽署獨立 visitor cookie → UUID v4 request_id → write transaction 內重新判斷 session → 寫 log/session/dedup／各彙總 → 回傳真實累計。

工作階段為 30 分鐘無互動。重整、多分頁、同一請求重試不增人次；相同 IP 的不同瀏覽器識別碼分別計數。背景、公開 count 的 60 秒輪詢不更新活動。裝置資料採首次資訊固定，不做稍後補寫造成桶漂移。公開回應不含 IP、識別碼、裝置、個別地區。

交易採有限三次退避；commit 結果未知時重試同 request_id 查核。禁止前端 +1 或將 IP 當 session。API 失敗時維持 — 或上次成功實數並註記，不產生假數字，也不阻擋 3D。

IP 僅在 Vercel server 信任其邊界覆寫的 x-vercel-forwarded-for；開發時不信任客戶端提供的 IP/Geo。標準化後存遮罩與 HMAC。資料來源只保留網域及白名單 UTM；不存完整 referrer URL、UA、GPS、電話或 Email。解析資料可偽造，僅供相容性分析，不作認證用途。

```mermaid
flowchart LR
  A[自動記錄的造訪] --> T[單一寫入交易]
  T --> L[visitor_logs]
  T --> S[visitor_sessions]
  T --> D[visitor_request_dedup]
  T --> C[累計與日/時/地區/裝置/軟體/來源彙總]
  C --> P[公開人次]
  C --> R[授權報表]
  L --> M[授權遮罩明細]
```

所有表以 environment 隔離。彙總無會隨明細清除的外鍵；健康資料完全不參與流程、不共用識別碼、不做 JOIN。

## 辨識限制

臺灣地名對照採中華郵政 [政府資料集 5949](https://data.gov.tw/dataset/5949)／County_h_10906.xml，開放資料授權 v1；版本 10906，2026-12-06 下載，正規化資料與 checksum 位於 `lib/analytics/tw-postal.json`。只有 22 縣市與行政區／郵遞區號／英文名稱，不保留原資料經緯度。此為特定版本對照，未宣稱已核對所有最新行政區變更。

IP 國家不等於國籍／實際居所，VPN 與網路出口會影響準確度。行政區僅在官方對照唯一、資訊不衝突時填入；否則保留未知。

UA parser 1.0.42 搭配白名單 UA-CH（最多等待 400ms）與規則版本。iPhone 只可得系列時顯示具體型號未知；SM- 等代碼不推測商用型號。無資料維持 NULL／未知，不偷偷從分母移除。低於門檻細項合併其他；多個維度不可相加成受益人數。

## 管理操作與權限

| 角色 | 伺服器權限 |
| --- | --- |
| analyst | 僅彙總 |
| reviewer | 彙總、遮罩明細 |
| exporter | 彙總、遮罩明細、CSV |
| admin | 上述＋管理帳號／蒐集開關／清理／IP 查詢與解密 |

沒有公開註冊。登入 cookie HttpOnly、SameSite Strict、HTTPS Secure，有效 8 小時；異動需同源及 CSRF。管理者不能透過此介面降低自己的權限。其他帳號可新增或啟停／改角色，首次密碼至少 16 字；既有帳號不會因儲存而改密碼。密碼遺失需由部署管理者驗證身分後，使用伺服器作業更新 scrypt 雜湊並刪除該帳號工作階段。

IP 查詢／解密需至少 8 字理由並留下稽核。精確查詢只回傳遮罩明細；完整 IP 預設不可用，核准啟用時才在授權畫面顯示 30 秒。不得批次匯出完整 IP。管理端 no-store、noindex、CSP，同源登入／異動與 rate limit。

CSV 預設每日彙總，匯出員以上可另取遮罩明細（最多 10,000 筆）。包含 UTF-8 BOM、時區、日期、條件、口徑、欄位說明及筆數限制；危險試算表公式首字元加單引號。visited_at 為 UTC 毫秒，畫面轉 Asia/Taipei。

跨維度歷史查詢需使用尚未到期的明細；超出期限回覆 422 並說明，不以殘缺資料冒充完整歷史。單一維度歷史可從長期彙總讀取。

## 清理、對帳與回滾

每日 19:25 UTC（台灣 03:25）Vercel Cron 呼叫 `/api/visitors/cleanup`，需 CRON_SECRET Bearer。每批最多清除 5,000 過期 logs，可重入；高流量時需檢查剩餘筆數並重跑，不能視為一次排程已全部清空。

- 完整 IP：最多 30 天，先清除加密封包。
- 明細：90 天。
- sessions／request dedup：24 小時。
- rate limit、管理 sessions：到期清除；稽核 365 天。
- 彙總：長期保留，不隨以上明細清除。

上線後按 environment 對帳：visitor_statistics.total_visits 應等於 daily、hourly、region、device、software、source 各自 SUM(total_visits)；它們是同一批人次的不同視角，不互相加總。logs 超期清除後，logs 筆數不再等於歷史累計。

回滾先將總開關設 false／重部署，必要時停用資料庫開關，再回退程式 commit。保留新增表與彙總，不刪正式紀錄。若變更金鑰，記錄版本與影響；換 session secret 會使 cookie 失效，換 IP HMAC secret 會影響舊 IP 查詢。完整 IP 解密金鑰換版需另做受控資料遷移，不能假裝新金鑰可解舊資料。

正式備份地區與供應商日誌保留須由管理者核實。個資權利請求由指定聯絡信箱受理，不為追查舊紀錄而蒐集新的裝置訊號。管理者可透過總開關或後台暫停統計；已產生彙總不表示能重新識別自然人。
