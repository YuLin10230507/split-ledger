# 平帳 SplitLedger

專為**朋友聚餐**、**團體旅遊**與**室友／情侶日常固定開銷**設計的全端多人協作分帳網頁應用程式。

## 核心功能

- **三大使用情境**：聚餐活動（`dining`）、團體旅遊（`travel`）、室友與日常（`living`）
- **五種精準分攤模式**（底層採整數分位＋最大餘數法，杜絕浮點數誤差）：
  - 平均分攤（`equal`）
  - 指定金額（`exact`）
  - 百分比分攤（`percent`）
  - 份數 / 權重分攤（`shares`）
  - 依品項勾選分攤（`itemized`，支援附加服務費／稅率按比例分攤）
- **智慧結算演算法**：先配對剛好互抵的債權與債務，再以貪婪最大對沖最小化轉帳次數，並支援一鍵「標記已還款」或手動部分還款。
- **多幣別與鎖定匯率**：支援 TWD、JPY、USD、EUR、KRW、HKD、THB 等 11 種幣別，可於群組層級鎖定常用匯率或在單筆帳目自訂匯率，統一換算主幣別結算。
- **固定開銷模板**：支援每週／每月／每季固定帳單（如房租 55/45、水電網路、串流訂閱），一鍵產生本期支出並推進下期日期。
- **消費統計圖表**：互動式分類圓餅圖、個人代墊與實際消費比較、每日／月度消費趨勢、多幣別統計。
- **即時協作與匯出**：透過 `/g/[shareCode]` 協作連結與 Server-Sent Events（SSE）即時同步多裝置變更；支援一鍵複製 LINE 結算摘要、UTF-8 BOM CSV（Excel 不亂碼）與 JSON 匯出。

## 技術架構

- **Frontend / Backend**：Next.js（App Router + TypeScript + Vanilla CSS）
- **Database**：SQLite（Node.js 22 內建 `node:sqlite`，WAL 模式，零原生編譯依賴）
- **Realtime**：Server-Sent Events（`/api/groups/[groupId]/events`）
- **Testing**：Vitest（`npm test`）

## 本機開發與部署

需要 Node.js 22 以上版本：

```bash
npm install
npm run dev
```

開啟 `http://localhost:3000` 即可使用（首次啟動會自動建立三個範例帳本）。

### 執行測試與建置

```bash
npm test
npm run build
npm start
```

### 環境變數

- `DATABASE_PATH`：SQLite 資料庫檔案路徑（預設為 `./data/split-ledger.db`）

### Docker 部署

```bash
docker build -t split-ledger .
docker run -p 3000:3000 -v split_data:/app/data -e DATABASE_PATH=/app/data/split-ledger.db split-ledger
```
