# FocusFlow AI（智學導航｜AI 任務拆解與 SDG 學習儀表板）

> **專案代號**：ListFocus  
> **課程名稱**：動態網頁設計期末專題  
> **永續發展目標對應**：SDG 4（優質教育）、SDG 8（尊嚴就業與經濟發展）

---

## 一、 專案簡介

**FocusFlow AI** 是一個結合 **AI 目標拆解**、**蘇格拉底卡關引導**、**番茄鐘專注室** 與 **SDG 學習儀表板** 的全端學習與任務管理網頁應用。

針對學生在面對大型專題或複雜作業時常見的「不知從何開始」、「遇卡關直接抄答案缺乏思考」、「專注時間難以量化追蹤」等痛點，本系統提供以下核心功能：

1. **AI 自然語言目標拆解器**：輸入模糊的大目標（例如：「這周五前要完成動態網頁設計的期末專案」），AI 自動拆解為 3～5 個具認知難度標記、預估分鐘數與技能標籤的可執行微任務，並可一鍵加入任務清單。
2. **任務清單與行事曆視圖**：支援狀態篩選（全部、待處理、進行中、已完成、已逾期）、拖拉排序，以及月曆截止日期總覽。
3. **AI 蘇格拉底卡關引導員**：選定卡關任務並描述瓶頸後，AI 導師不會直接給出完整解答，而是透過引導式反問協助釐清思考盲點，並提供一個 10～15 分鐘內可完成的「破冰微行動」。
4. **番茄鐘專注室**：內建 25 分鐘專注計時器，可綁定特定任務並自動累計實際投入時數。
5. **SDG 4 & SDG 8 學習儀表板**：透過 Chart.js 視覺化呈現「任務狀態分布長條圖」（SDG 4 學習進度追蹤）與「核心職能雷達圖」（SDG 8 職場技能累積）。

---

## 二、 系統架構與資料夾結構

本專案採用前後端分離架構（Vue 3 + Python Flask + SQLite + LLM API），並具備離線與例外保底機制（Fallback）：

```text
ListFocus/
├── ai_services/
│   └── ai_helper.py        # AI 核心模組（串接 Gemini / Groq API，提供目標拆解與蘇格拉底引導）
├── backend/
│   ├── app.py              # Flask RESTful API 伺服器與 SQLite 資料庫初始化
│   └── database.db         # SQLite 資料庫檔案（啟動後端時自動建立）
├── fronted/
│   ├── index.html          # 前端單頁應用主畫面（Tailwind CSS + Vue 3 + Chart.js）
│   └── js/
│       ├── main.js         # 前端狀態管理、API 串接與圖表渲染邏輯
│       └── timer.js        # 番茄鐘計時器模組
└── README.md               # 專案說明文件
```

---

## 三、 環境需求與安裝步驟

### 1. 環境需求
* **Python**：3.10 或以上版本
* **瀏覽器**：Chrome、Edge 或 Firefox（建議使用現代瀏覽器開啟前端頁面）
* **AI API 金鑰**（二選一即可，未設定時系統會自動切換至內建保底模板）：
  * Google Gemini API Key（預設使用 `gemini-3.5-flash-lite`）
  * Groq API Key

### 2. 安裝後端必要套件
開啟終端機（PowerShell 或 Terminal），進入 `backend` 資料夾並安裝所需套件：

```powershell
cd ListFocus\backend
py -m pip install flask flask-cors google-genai
```

---

## 四、 啟動與執行方式

### 步驟 1：設定環境變數並啟動後端伺服器
在 `ListFocus\backend` 目錄下，設定你的 API 金鑰後啟動 `app.py`：

**使用 Google Gemini API（推薦）：**
```powershell
$env:AI_PROVIDER="gemini"
$env:GEMINI_API_KEY="你的_GEMINI_API_KEY"
$env:GEMINI_MODEL="gemini-3.5-flash-lite"
py app.py
```

**或使用 Groq API：**
```powershell
$env:AI_PROVIDER="groq"
$env:GROQ_API_KEY="你的_GROQ_API_KEY"
py app.py
```

成功啟動後，終端機將顯示伺服器運行於 `http://127.0.0.1:5000`，且資料庫 `database.db` 與初始測試資料會自動建立完成。

### 步驟 2：開啟前端網頁
1. 直接以瀏覽器開啟 `ListFocus/fronted/index.html`（或透過 VS Code Live Server 啟動）。
2. 確認網頁右上角狀態標籤顯示綠色的 **「後端 API 已連線」**，即可開始操作所有功能。
3. 若未啟動後端伺服器，前端會自動進入 **「離線預覽模式 (Mock JSON)」**，仍可完整操作介面與預覽圖表效果。

---

## 五、 核心 API 規格一覽

| 方法 | 路由路徑 | 功能說明 |
| :--- | :--- | :--- |
| `GET` | `/api/tasks` | 取得所有任務清單（含認知難度、預估/實際時間與技能標籤） |
| `POST` | `/api/tasks` | 新增單筆任務至資料庫 |
| `PUT` | `/api/tasks/<task_id>` | 更新任務名稱、狀態或截止日期 |
| `DELETE` | `/api/tasks/<task_id>` | 刪除指定任務 |
| `POST` | `/api/schedule/reorder` | 一鍵將逾期（`overdue`）任務重新排程至隔日黃金專注時段 |
| `POST` | `/api/focus-logs` | 寫入番茄鐘專注紀錄並累加任務實際投入分鐘數 |
| `GET` | `/api/analytics/dashboard` | 取得 SDG 4 準時完成率、每週專注時數與 SDG 8 技能雷達圖數據 |
| `POST` | `/api/ai/decompose-goal` | 呼叫 `ai_helper.decompose_goal` 將自然語言目標拆解為子任務陣列 |
| `POST` | `/api/ai/socratic-help` | 呼叫 `ai_helper.socratic_rescue` 產生蘇格拉底引導提問與微行動建議 |

---

## 六、 注意事項

* **安全提醒**：請勿將個人真實的 `GEMINI_API_KEY` 或 `GROQ_API_KEY` 直接寫死在程式碼或上傳至公開儲存庫中，建議統一透過執行階段的環境變數注入。
* **預設模型設定**：若需長期固定使用 `gemini-3.5-flash-lite`，可直接將 `ai_services/ai_helper.py` 中 `model_name` 的預設值更新為 `"gemini-3.5-flash-lite"`。