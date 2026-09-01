# 個人現金流控制台

這是一個可在兩台筆電與手機共同使用的個人記帳網頁。未登入時資料保存在目前瀏覽器；設定 Firebase 並以指定 Google 帳號登入後，資料會透過 Firestore 跨裝置同步。工具不連接銀行 API。

## 第一次設定（只需做一次）

### 1. 建立 Firebase 專案

1. 前往 Firebase Console，建立一個私人專案。
2. 在「Authentication > Sign-in method」啟用 **Google** 登入。
3. 在「Firestore Database」建立資料庫；正式使用請選 Production mode。
4. 在專案設定新增 Web 應用程式，複製 `firebaseConfig` 各欄位，填入 `firebase-config.js`。
5. `firestore.rules` 已限制為 `yyp0932@gmail.com`；將整份規則貼到 Firestore「Rules」並發布。

不要把 Firestore 規則設成所有人都能讀寫。Firebase Web 的 `apiKey` 是公開的應用程式識別資訊，真正的資料權限由 `firestore.rules` 控制。

### 2. 建立 GitHub 儲存庫並發布

1. 在 GitHub 建立 **Private** 儲存庫並上傳本資料夾全部檔案。
2. 到儲存庫「Settings > Pages」，選擇從 `main` 分支根目錄部署。
3. 若 GitHub 要求 Pages 必須公開，請理解網站程式與 Firebase 設定會公開，但記帳內容仍由 Firestore 規則保護。若不接受程式公開，改用 Firebase Hosting。
4. 回到 Firebase Authentication 的「Settings > Authorized domains」，加入 GitHub Pages 網域（例如 `你的帳號.github.io`）。

## 各裝置使用方式

1. 在個人筆電、機關筆電與手機開啟相同的 GitHub Pages 網址。
2. 點「Google 登入」，三台裝置都登入規則中指定的同一個 Google 帳號。
3. 頁首顯示「已同步」後再開始新增或修改資料。
4. 手機可用瀏覽器的「加到主畫面」功能，像 App 一樣開啟。

機關筆電必須先確認機關資訊安全規範允許登入個人 Google 帳號與使用個人雲端。不要在公用或不受信任的裝置保持登入。

## 備份與衝突

- 建議每月使用「匯出備份」保存一份 JSON。
- 第一次登入時：雲端若已有資料，以雲端為準；若雲端是空的，會上傳目前裝置資料。
- 多台裝置同時修改時，以 Firestore 最後成功寫入的版本為準；避免同時編輯同一筆紀錄。
- 清除瀏覽資料不會刪除已同步的雲端資料，但登入前的純本機資料會消失。

## 本機測試

未填 Firebase 設定時，直接開啟 `index.html` 仍可使用本機模式。Google 登入通常需要透過 `http://localhost` 或已授權的 HTTPS 網址，不能依賴 `file://` 開啟方式。

## 財務提醒

本工具提供個人預算計算，不構成財務或債務清償建議。提前清償任何債務前，請先確認當日清償金額及違約金。
