# 訪客統計驗收紀錄

日期：2026-12-06。基準首頁 commit：d6c04e14fed115f1a317322d360fa2f41df1b279。

## 最新需求：自動記錄造訪

依使用者最新指示移除「統計設定」連結與同意視窗，改為自動記錄；此要求取代初版手動允許／拒絕流程。自動模式不表示訪客曾主動點選同意。除訪客統計元件外，森林與原有操作程式未修改。

- 更新後 npm test 仍為 11 組全部通過。API 不再要求 consent 欄位，舊版偏好 cookie 不會阻擋新模式；仍驗證同源、CSRF、signed visitor、UUID、機器人排除、工作階段、重試與權限。
- 在全新的本機來源與隔離 libSQL 資料庫實際開啟頁面，不做任何點擊，累計由 0 自動成為 1；重整與另開同來源分頁後仍為 1。
- 人次卡沒有 button、a 或 dialog；祝福文字保留 14px 單行。390px 手機寬度沒有頁面水平溢出。
- 已核對來源設定的 AWS 東京區域標記，以及 Turso 官方 AWS Cloud 同區 S3 與持續備份說明，伺服器資料位置告知同步補齊；詳細來源見維護手冊。
- 正式啟用狀態可透過 `/api/visitors/policy` 的 enabled、collectionMode=automatic 即時查核；啟用後不以人工 track 請求建立正式測試訪客。

以下保留初版的驗收證據；其中手動允許／拒絕情境及當時尚未啟用狀態，不代表最新自動模式。

## 初版隔離測試與修改範圍

- 使用提供的設定名稱連接 Turso，首次 introspection 無應用資料表；正式 migration 前已建立空庫唯讀備份，未寫入測試訪客。
- npm test：11 組全部通過；本機隔離 libSQL，單元與 API 整合測試涵蓋下表。不代表遠端 Turso 並發已實測。
- 原首頁移除新增 loader 後，與基準內容逐字一致。森林 JS、CSS、角色及健康功能程式未修改。
- 建置公開檔案清單不含 lib、SQL、env、api、node_modules。Service worker 測試確認 API／admin 只從網路取得，不進入離線快取。
- 實際瀏覽器：未允許時累計 0；拒絕不新增；允許後累計 1；重整仍 1；原心情面板正常開啟，新卡自動避讓。
- 人次卡尺寸驗收：320×640、390×844、768×1024、1024×768、1440×900、667×375，均無頁面水平溢出，卡片與底部功能列矩形不重疊。手機告知可讀取及操作。
- 本機後台登入成功，總覽、趨勢、地區、裝置、軟體、來源、明細、設定／稽核均讀取實際本機測試紀錄。390px 後台無頁面水平溢出；資料表個別橫向捲動。
- 瀏覽器下載每日彙總 CSV 成功，實際內容為 1 人次，非畫面示意數。fixture 及測試帳號只用於隔離測試。

## 自動測試範圍

| 規格情境 | 證據範圍 |
| --- | --- |
| T01–T06 | 首次、重整、多分頁等效同 ID、閒置、同 IP 不同 ID、並發請求、同 request_id、交易中途回滾、模擬 commit 已成功但回應遺失 |
| T07–T13 | IPv4／IPv6、可信／偽造 IP、地理缺失／歧義、官方 22 縣市、iPhone LINE、Android 代碼、Pixel、未知型號率與未知桶；UA／hints 為 fixture，非真機 |
| T14–T16 | 低樣本合併、超出明細期限 422、RBAC、CSRF、跨站、SQL 注入、鹽化密碼、加密封包竄改、IP 到期、禁止未授權 IP 解密 |
| T17–T19 | 拒絕不建 ID、清理重試不歸零、migration 重跑、伺服器環境隔離、登入過期 |
| T20–T22 | 六尺寸瀏覽器、卡片避讓、API 故障安全回應、CSV formula 防護、日期／分頁／排序／報表真實計數 |
| T23–T24 | 原首頁比對、原面板開啟、無假歷史數、舊表不相容中止且原資料保留 |

## 待完成或未驗證

- 遠端隔離 Turso 的多連線／跨 function 並發、實際 Vercel commit timeout／edge Geo，尚未驗證；本機檔案庫不能等同遠端實測。
- 實機 iOS、Android、LINE WebView、瀏海 Safe Area、弱網／背景長時間與 UA-CH 權限 timeout，未宣稱通過。已實作降級及非阻塞流程，仍需實機驗收。
- 正式 Turso／備份所在地尚待管理者確認，資料權利信箱已指定 vinnyhuang.enfj@gmail.com。
- 個別造訪蒐集尚未啟用；真實排程執行結果待每日 Cron 首次觸發後查核。清理 API 已以授權請求驗證。
- 首次設定未偵測到舊 V2 資料。實際舊 V2 schema 的相容性遷移未執行；程式會中止而非覆蓋。

正式人次無歷史基準，從 0 開始；不使用規格或截圖中的 12,586。正式上線與現場驗收結果見下節。

## 正式部署與現場驗收（2026-12-06 09:35 台灣時間）

使用者回覆「請繼續」後，已建立正式 schema、初始管理帳號及加密的 server-only Vercel 設定。未移入本機測試資料，完整 IP 與個別造訪蒐集維持關閉。正式機密與登入資訊留在被忽略的本機檔案，未提交至 GitHub，也不在公開資產中。

- 功能版本：`d32ee59f6229765b93b868eb4c21f6e5d72a7fec`，GitHub main 與 Vercel production 對應相同版本。
- Vercel 正式部署：`dpl_CrfVhPFz8stcUvrKdiUgXbAzBotg`，READY；已透過正式公開 alias 驗證。
- 正式前台：https://sdgs-mindful-healing.vercel.app/
- 正式後台：https://sdgs-mindful-healing.vercel.app/admin/visitors
- API 路由已改為 `api/analytics.js` 加明確 rewrite；先前 catch-all 在預覽回覆平台 404，修正後預覽 policy 回覆 JSON 200、管理頁 200。Preview 未配置 DB，因此 count 503 符合預期，不偽造人次。臨時自動化預覽存取金鑰已撤銷，Vercel 原部署保護不變。
- 正式公開 count 200，只有 totalVisits=0、updatedAt；policy 200，正確回覆 enabled=false、rawIpEnabled=false 及指定聯絡信箱。
- 未登入管理報表 401，未授權清理 401；蒐集關閉時 session 請求 503，未建立訪客識別碼或造訪紀錄。
- 正式管理員登入 200；總覽、日週月趨勢、地區、裝置、軟體、來源、明細、篩選、設定、稽核、管理帳號等 13 個讀取端點均 200，真實計數／明細為 0。
- 正式 CSV 200、UTF-8 BOM 與時區正確；登出後 me 回覆 401。管理 API 與公開統計 API 均 private, no-store。
- 授權清理 200，刪除 logs=0；不是以正式訪客測試計數。排程預定每日台灣時間 03:25。
- `.env.analytics.production` 與 `/lib/analytics/config.js` 公開請求均 404。
- 瀏覽器正式前台顯示真實 0 人次，森林正常；統計告知顯示指定 Email、所在地未確認狀態，允許按鈕 disabled。正式後台登入頁可開啟。

正式計數與管理資料存取已由部署實際連接 Turso 驗證。遠端高並發與真機未測項目仍依上表保留，不宣稱全面驗收完成。啟用個別造訪蒐集前，仍須補齊 Turso 資料庫與備份所在地告知。
