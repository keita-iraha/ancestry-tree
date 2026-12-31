# ancestry-tree（しけいとうま家系図 Webアプリ）

Google Drive（Google スプレッドシート）を DB 正本、GAS（Google Apps Script）を API ミドルウェア、GitHub Pages をフロント公開先とした 24 時間稼働の家系図 Web アプリです。

詳細は [SPEC.md](./SPEC.md) を参照してください。

## 構成
- **DB**: Google スプレッドシート（`一覧` シート・5行目ヘッダ・4桁階層コード）
- **ミドルウェア**: `gas/Code.gs`（GAS ウェブアプリ）
- **フロントエンド**: `web/`（React + TypeScript + Vite + Tailwind CSS + React Flow + iPhone PWA）

## セットアップ概要
1. Google Drive 上の Excel ファイルを **「ファイル → Google スプレッドシートとして保存」** で変換
2. スプレッドシートの **「拡張機能 → Apps Script」** を開き、`gas/Code.gs` を貼り付けて **「デプロイ → 新しいデプロイ → ウェブアプリ（実行ユーザー: 自分 / アクセス権: 全員）」** を実行し、発行された URL をコピー
3. GitHub リポジトリの **Settings → Secrets and variables → Actions → Variables** に `VITE_GAS_API_URL` として GAS URL を登録
4. **Settings → Pages → Source** を **GitHub Actions** に設定して `main` ブランチへプッシュすると、自動ビルド＆公開されます

※ GitHub リポジトリにはソースコードのみを格納し、個人情報を含む Excel ファイル（`*.xlsx`）は `.gitignore` で除外されます。
