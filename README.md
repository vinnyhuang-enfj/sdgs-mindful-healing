# 🏡 家裡客廳・心情溫度計與正念療癒空間

一個可以在瀏覽器中直接開啟的 **3D 互動客廳**。使用者可在溫暖的客廳場景裡，用「心情溫度計（BSRS-5）」覺察自己的情緒，並搭配正念呼吸、西藏頌缽音療與療癒聲景放鬆身心。

- ✅ **主場景免安裝**：森林功能可靜態使用；新增的訪客人次與管理後台需 Vercel API／Turso。
- 📱 **RWD 響應式設計**：手機、平板、桌機，直向與橫向都能操作
- 📲 **PWA 漸進式網頁應用程式**：可「加入主畫面」，像 App 一樣全螢幕開啟，第一次載入後**離線也能使用**

> 線上展示：`https://<你的 GitHub 帳號>.github.io/<儲存庫名稱>/`（部署後替換）

---

## 療癒同行・訪客統計

新增右下角人次卡及獨立管理入口 `/admin/visitors`，自動記錄有效造訪工作階段，不需訪客操作統計設定。心情紀錄仍保留原處理方式，不與造訪統計串接。部署設定、權限、備份及回滾請見 [維護手冊](docs/visitor-analytics.md)；已測項目及待驗項目見 [驗收紀錄](docs/visitor-analytics-validation.md)。

---

## ✨ 功能特色

| 功能 | 說明 |
| --- | --- |
| 🌡️ 心情溫度計 (BSRS-5) | 5 題簡式健康量表＋附加題，自動計分、分級與溫柔關懷提醒；結果即時同步到 3D 電視牆，紀錄存在瀏覽器 `localStorage` |
| 🫧 正念呼吸引導 | 4-7-8、方塊呼吸 4-4-4-4、4-2-6 三種模式，3D 呼吸光球與人物胸口同步起伏 |
| 🔔 頌缽音療 | 以 Tone.js 加法合成非整數泛音的西藏頌缽，可敲擊、繞缽共鳴、定時冥想，牆面示波器即時顯示聲波 |
| 🎧 療癒聲景 | 程序化產生的細雨、微風白噪音、風鈴 |
| 🌤️ 氛圍與家電 | 晨光／午後／黃昏／星夜四種光影；吊扇、立燈、水氧機、掃地機器人可點擊互動 |
| 🐱 角色互動 | 點擊家人與橘貓「慵然」，獲得陪伴對話與正向能量小卡 |
| 📞 求助資源 | 衛福部安心專線 1925、生命線 1995、張老師 1980 |

---

## 📐 RWD 響應式設計

| 裝置情境 | 調整內容 |
| --- | --- |
| 手機直向（< 640px） | 功能面板改為**底部抽屜**（最高 64% 螢幕高），3D 相機自動**放大視角**讓整個客廳入鏡 |
| 超窄螢幕（≤ 380px） | 底部導覽改為「圖示＋小字」直排，標頭按鈕只保留圖示 |
| 手機橫向（高度 ≤ 520px） | 精簡標頭、面板改為貼齊上下的側欄、導覽列靠左，避免彼此遮擋 |
| 平板直向 | 面板加寬到 440px 方便閱讀 |
| 瀏海／動態島／Home 指示條 | 使用 `viewport-fit=cover` 與 `env(safe-area-inset-*)` 避開安全區域 |
| 行動裝置效能 | 自動降低像素比（最高 1.5x）與陰影貼圖解析度、關閉抗鋸齒，維持流暢 |
| 旋轉螢幕 | 監聽 `resize`／`orientationchange`，即時更新相機比例與畫布大小 |
| 無障礙 | 支援 `prefers-reduced-motion`，減少動畫 |

## 📲 PWA 設定

| 檔案 / 功能 | 說明 |
| --- | --- |
| `manifest.webmanifest` | App 名稱、圖示、主題色、`standalone` 全螢幕模式，以及長按圖示的 3 個**捷徑**（心情溫度計／調整呼吸／頌缽音療） |
| `sw.js` | Service Worker：預先快取網站與 Three.js、Tone.js、Tailwind、字型等 CDN 函式庫，**離線可用** |
| 快取策略 | 頁面：網路優先（離線回退快取）；本站檔案：快取優先；CDN：Stale-While-Revalidate |
| 安裝按鈕 | Android／Chrome／Edge 出現「📲 安裝 App」按鈕；iPhone／iPad 顯示「分享 → 加入主畫面」教學 |
| 版本更新提示 | 發佈新版後，使用者會看到「有新版本」對話框，可一鍵更新 |
| 離線提示 | 斷線／恢復連線時顯示提示訊息 |

---

## 📁 專案架構

```
mood-thermometer/            ← GitHub 儲存庫根目錄
├── index.html               ← 首頁（3D 客廳主程式：HTML + CSS + JavaScript）
├── manifest.webmanifest     ← PWA 應用程式資訊清單
├── sw.js                    ← Service Worker（離線快取）
├── icons/
│   ├── favicon.svg          ← 瀏覽器分頁圖示（向量）
│   ├── icon-192.png         ← PWA 圖示 192×192
│   ├── icon-512.png         ← PWA 圖示 512×512
│   ├── icon-maskable-512.png← Android 自適應圖示（maskable）
│   └── apple-touch-icon.png ← iOS 主畫面圖示 180×180
├── .nojekyll                ← 讓 GitHub Pages 直接提供檔案、不經 Jekyll 處理
├── .gitignore
└── README.md                ← 本說明文件
```

### 使用的技術

- [Three.js r128](https://threejs.org/)＋OrbitControls：3D 場景、光影、互動
- [Tone.js 14.8](https://tonejs.github.io/)：頌缽、呼吸提示音、環境聲景的即時音訊合成
- [Tailwind CSS（CDN）](https://tailwindcss.com/)：介面樣式與 RWD 斷點
- [Noto Sans TC](https://fonts.google.com/noto/specimen/Noto+Sans+TC)：繁體中文字型
- Web App Manifest＋Service Worker：PWA

---

## 🚀 上傳 GitHub 並啟用 GitHub Pages

### 方法 A：用 GitHub 網頁上傳（最簡單）

1. 登入 GitHub，點右上角 **＋ → New repository**，命名例如 `mood-thermometer`，設為 **Public**，按 **Create repository**。
2. 在新儲存庫頁面點 **uploading an existing file**，把上方架構中的所有檔案與 `icons` 資料夾**整個拖曳**進去，按 **Commit changes**。
   > 💡 `.nojekyll`、`.gitignore` 這類以點開頭的檔案在 Windows 檔案總管可能被隱藏，請開啟「顯示隱藏的項目」再拖曳。
3. 進入 **Settings → Pages**，在 **Build and deployment** 選 **Deploy from a branch**，Branch 選 `main`、資料夾 `/ (root)`，按 **Save**。
4. 約 1～2 分鐘後，網址會顯示在同一頁：`https://<帳號>.github.io/mood-thermometer/`

### 方法 B：用 Git 指令

```bash
cd 專案資料夾
git init
git add .
git commit -m "首次發佈：3D 心情溫度計（RWD + PWA）"
git branch -M main
git remote add origin https://github.com/<帳號>/mood-thermometer.git
git push -u origin main
```

推送後同樣到 **Settings → Pages** 啟用。

> ⚠️ PWA 的 Service Worker 只在 **HTTPS** 或 `localhost` 下運作；GitHub Pages 預設就是 HTTPS。直接雙擊開啟 `index.html`（`file://`）時網頁仍可使用，但不會啟用離線與安裝功能。

---

## 💻 本機測試

需要用本機伺服器開啟（Service Worker 不支援 `file://`）：

```bash
# 擇一即可
python -m http.server 8080
npx serve .
```

然後開啟 <http://localhost:8080>。

用 Chrome 開發者工具（F12）檢查：

- **Application → Manifest**：確認名稱、圖示、可安裝
- **Application → Service Workers**：確認狀態為 *activated and is running*
- **Network → Offline**：勾選後重新整理，網頁仍可開啟
- **Toggle device toolbar**（Ctrl + Shift + M）：模擬手機、平板與橫向畫面
- **Lighthouse**：執行 PWA／效能檢測

---

## 🔄 發佈新版本

修改 `index.html` 或其他檔案後，**請一併修改 `sw.js` 最上方的版本號**：

```js
const CACHE_VERSION = 'v1.0.1';   // 每次發佈都要遞增
```

這樣已安裝的使用者才會收到「有新版本」提示並更新快取。

如果新增了本站檔案（例如圖片），也要把路徑加入 `sw.js` 的 `APP_SHELL` 陣列；若更換 CDN 函式庫版本，請同步更新 `CDN_ASSETS`。

---

## ⚠️ 使用聲明

- 本專案用於**情緒覺察與心理健康教育**，心情溫度計（BSRS-5）為篩檢參考工具，**不能取代專業醫療診斷**。
- 量測紀錄只存在使用者自己的瀏覽器（`localStorage`），不會上傳到任何伺服器。
- 若您或身邊的人正感到痛苦或有傷害自己的念頭，請立即尋求協助：
  - 衛福部 24 小時安心專線 **1925**
  - 生命線協談專線 **1995**
  - 張老師專線 **1980**
  - 緊急狀況請撥 **119／110**

---

## 📄 授權

可依需求自行選擇授權方式（例如 MIT License），並在儲存庫中加入 `LICENSE` 檔案。
