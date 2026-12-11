# 平帳 SplitLedger — 讓朋友共用與上架 Apple App Store 完整指南

本指南說明如何把 `/home/antigravity/split-ledger` 從開發專案部署到雲端，並以符合 **Apple App Store 審查規範**的標準上架 iOS App Store，讓所有朋友都能在 iPhone 下載使用。

---

## 第一階段：部署全端伺服器（先讓朋友能透過網址或加入主畫面使用）

因為多人協作、帳號登入、資料庫與 SSE 即時同步需要一台 24 小時運行的 HTTPS 伺服器，推薦使用支援 **Docker + Persistent Volume（持久磁碟）** 的平台（例如 **Railway**、**Fly.io** 或 **Render**）：

1. 將 `/home/antigravity/split-ledger` 推送到你的 GitHub 儲存庫。
2. 在 Railway / Render / Fly.io 建立新服務，選擇該儲存庫（專案根目錄已內建 `Dockerfile`）。
3. 掛載一個持久磁碟到 `/app/data`，並設定環境變數（參考 `.env.example`）：
   - `NEXT_PUBLIC_APP_URL=https://你的正式網域`
   - `DATABASE_PATH=/app/data/split-ledger.db`
4. **設定第三方登入（選用但建議開啟）**：
   - **Google OAuth**：至 [Google Cloud Console](https://console.cloud.google.com/) 建立 OAuth Client，將回呼網址設為 `https://你的網域/api/auth/oauth/google/callback`，填入 `GOOGLE_CLIENT_ID` 與 `GOOGLE_CLIENT_SECRET`。
   - **Sign in with Apple（App Store 強制要求！）**：依據 **Apple 審查規範 4.8**，只要 App 提供 Google 等第三方登入，就**必須同時提供 Sign in with Apple**。至 Apple Developer Portal 建立 Services ID 與 Sign in with Apple Key，設定回呼網址 `https://你的網域/api/auth/oauth/apple/callback`，填入 `APPLE_CLIENT_ID` 與 `APPLE_CLIENT_SECRET`。

> 完成第一階段後，朋友其實已經可以直接用 iPhone Safari 打開網址，點「分享 → 加入主畫面」立刻像 App 一樣使用！

---

## 第二階段：打包成原生 iOS App 並上架 App Store

要上架 App Store，必須具備：
- 一台 **Mac 電腦**（安裝最新版 **Xcode**）
- **Apple Developer Program 會員**（年費 US\$99）

### 步驟 1：使用 Capacitor 產生 iOS Xcode 專案
在 Mac 的專案目錄執行：

```bash
npm install @capacitor/core @capacitor/ios @capacitor/haptics @capacitor/status-bar @capacitor/share
npm install -D @capacitor/cli
npx cap add ios
npx cap sync ios
npx cap open ios
```

專案已預先建好 `capacitor.config.ts`，將裡面的 `server.url` 改成你第一階段的正式 HTTPS 網域。

### 步驟 2：在 Xcode 內完成 iOS 原生設定
1. **Signing & Capabilities**：
   - 選擇你的 Apple Developer Team 與 Bundle Identifier（如 `com.yourname.splitledger`）。
   - 點擊 `+ Capability` 加入 **Sign in with Apple** 與 **Associated Domains**（`applinks:你的網域`，讓 LINE 裡的邀請連結點下去直接喚醒 App！）。
2. **Info.plist 權限說明（必填，否則審核會退件）**：
   - `NSPhotoLibraryUsageDescription`：「用於選取照片作為個人頭像」
   - `NSCameraUsageDescription`：「用於拍攝照片作為個人頭像」
3. **App Icon 與啟動畫面**：
   - 在 Xcode `Assets.xcassets/AppIcon` 放入 `1024×1024` 無透明背景的 PNG 圖示。

### 步驟 3：先透過 TestFlight 免費邀請朋友內測（推薦！）
1. 在 Xcode 選擇 `Any iOS Device (arm64)` → `Product → Archive` → `Distribute App → App Store Connect`。
2. 登入 [App Store Connect](https://appstoreconnect.apple.com/)，在 **TestFlight** 頁籤建立外部測試群組並產生公開連結，傳到 LINE 群組讓朋友搶先安裝試用！

### 步驟 4：送審 Apple App Store（避雷檢查清單）
本專案已預先針對 Apple 最常退件的條款做好合規實作：

| App Store 審查條款 | 要求內容 | 本專案實作狀態 |
|---|---|---|
| **Guideline 4.8** | 提供第三方登入（Google）時必須同時提供 Sign in with Apple | 已內建 Apple 登入按鈕與 `/api/auth/oauth/apple` |
| **Guideline 5.1.1(v)** | 支援建立帳號的 App 必須提供「App 內永久刪除帳號」 | 已內建 `DELETE /api/auth/account` 與個人檔案「永久刪除帳號」 |
| **Guideline 5.1.1(i)** | 必須提供可存取的隱私權政策與服務條款網址 | 已內建 `/privacy` 與 `/terms` 頁面 |
| **Guideline 4.2** | 不得僅為單純網頁套殼，須具備良好原生體驗 | 已依 iOS HIG 設計底部 Tab Bar、Bottom Sheet、Safe Area、深淺色適配 |
| **審核測試帳號** | 若有登入牆須在 App Store Connect 提供一組測試帳密 | 建議註冊一組專屬審核帳號（如 `reviewer@yourdomain.com`）填寫於審核備註 |
