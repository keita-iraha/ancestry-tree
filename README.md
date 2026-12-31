# ancestry-tree（家系図 Web アプリ）

Google Drive（Google スプレッドシート）を DB 正本、GAS（Google Apps Script）を API ミドルウェア、GitHub Pages をフロント公開先とした **24 時間稼働・サーバーレス構成** の家系図 Web アプリです。

詳細仕様は [SPEC.md](./SPEC.md) を参照してください。

---

## アーキテクチャ

```text
[ブラウザ / iPhone PWA]
   │  HTTPS（固定 URL: GitHub Pages）
   ▼
[GitHub Pages]  React + TypeScript + Vite + Tailwind CSS + React Flow
   │  fetch（GET / POST text/plain）
   ▼
[Google Apps Script (GAS Web アプリ)]  gas/Code.gs
   │  SpreadsheetApp
   ▼
[Google Drive / Google スプレッドシート]  正本 DB（`一覧` シート）
```

### 主な特徴
- **24 時間稼働・PC 電源オフでも利用可能**: ローカルサーバーやトンネルの常時起動は不要。
- **コンパクト夫婦カード & 系統タブ**: 夫婦を 1 枚にまとめて横幅を圧縮し、PC でもスマホでも見やすい家系図を描画。
- **3 ビュー切替**: ツリー表示／マトリクス表示（お年玉小計・合計付き）／一覧表表示。
- **iPhone PWA 対応**: Safari の「ホーム画面に追加」でアプリのようにフルスクリーン起動可能。
- **安全な編集保護**: デフォルトは完全閲覧専用。GAS に `EDIT_TOKEN` を設定した場合のみパスコード解除で Web 編集＋自動バックアップ（`_backup_日時` シート）が可能。

---

## 抜け漏れなし・完全セットアップ手順

### Step 1: Google Drive の DB（スプレッドシート）準備
1. 元となる Excel ファイル（`.xlsx`）を Google Drive にアップロードして開く。
2. Excel 形式（Office 互換モード、URL に `rtpof=true` が付く状態）のままでは GAS から直接開けないため、上部メニューの **「ファイル」→「Google スプレッドシートとして保存」** を実行する。
3. 変換後の Google スプレッドシートで `一覧` シートを開き、以下を確認する：
   - 5 行目がヘッダ行（`＃`, `グループ`, `1世代`〜`4世代`, `世代`, `氏`, `名`, `生まれ年`, `年齢`, `属性`, `お年玉金額`, `マスタF`, `Concatinate`）であること
   - 数式列（`年齢`・`属性`・`お年玉金額`・`Concatinate`）が `#REF!` や `#NAME?` にならず正常に計算されていること

---

### Step 2: GAS（ミドルウェア API）のデプロイ
変換後の Google スプレッドシートのタブ上で以下を行う：

1. メニューの **「拡張機能」→「Apps Script」** を開く。
2. エディタ内の `コード.gs` の中身をすべて削除し、本リポジトリの [`gas/Code.gs`](./gas/Code.gs) の内容をすべてコピー＆ペーストして保存（`Ctrl + S`）。
3. 右上の **「デプロイ」→「新しいデプロイ」** をクリック。
4. 種類の選択（歯車アイコン）で **「ウェブアプリ」** を選び、以下を設定して **「デプロイ」** をクリック：
   - **説明**: `ancestry-tree API v1`
   - **次のユーザーとして実行**: **自分**
   - **アクセスできるユーザー**: **全員**
5. **初回権限承認の通過方法**:
   - 「アクセスを承認」→ 自分の Google アカウントを選択
   - 「このアプリは Google で確認されていません」と表示されたら、左下の **「詳細」** → **「（プロジェクト名）に移動（安全ではないページ）」** → **「許可」** をクリック
6. 表示された **ウェブアプリ URL**（`https://script.google.com/macros/s/AKfycb.../exec`）をコピーする。
7. **単体疎通テスト（必須）**:
   - コピーした `/exec` URL をそのままブラウザの新しいタブで開き、メンバー一覧の JSON（`"members":[...]`）がエラーなく返ってくることを確認する。

#### （任意）Web 画面からの編集を有効にする場合
デフォルトは第三者から書き換えられない **完全閲覧専用** です。Web からも編集したい場合は、Apps Script 左メニューの **「プロジェクトの設定（歯車）」→「スクリプト プロパティ」** に以下を追加してください：
- **プロパティ**: `EDIT_TOKEN`
- **値**: 管理者だけが知る任意の合言葉（パスコード）

> **将来 `Code.gs` を修正したときの注意**
> コードを保存しただけでは本番 URL に反映されません。**「デプロイ」→「デプロイを管理」→ 右上の鉛筆アイコン → バージョンを「新バージョン」に変更 →「デプロイ」** を実行してください（これにより `/exec` URL を変えずに更新できます）。

---

### Step 3: GitHub リポジトリ作成 & GitHub Pages 公開

> **個人情報保護と公開設定の注意**
> - GitHub Free プランで GitHub Pages を公開するには、リポジトリを **Public** にする必要があります（Pro プランは Private 可）。
> - 本リポジトリにはアプリコードのみを格納し、個人情報を含む `*.xlsx`・`~$*`・`backups/` は [`.gitignore`](./.gitignore) で除外しています。コミット前に必ず `git status` で `.xlsx` が含まれていないことを確認してください。

1. **GitHub へソースコードをプッシュ**
   ```powershell
   git init
   git branch -M main
   git status   # *.xlsx が含まれていないことを必ず確認
   git add .
   git commit -m "Initial commit: ancestry-tree"
   git remote add origin https://github.com/<ユーザー名>/<リポジトリ名>.git
   git push -u origin main
   ```
2. **GAS URL を GitHub Actions Variable に登録**
   - リポジトリの **Settings → Secrets and variables → Actions** を開く
   - **`Variables`** タブ（`Secrets` ではない）→ **`New repository variable`** をクリック
   - **Name**: `VITE_GAS_API_URL`
   - **Value**: Step 2 でコピーした GAS の `/exec` URL
   - **`Add variable`** をクリック
3. **GitHub Pages の配信方式を GitHub Actions に設定**
   - **Settings → Pages → Build and deployment → Source** を **`GitHub Actions`** に変更
4. **自動デプロイの実行・確認**
   - 上部 **`Actions`** タブ → **`Deploy to GitHub Pages`** を開く
   - プッシュ後に Variable や Pages を設定した場合は、右側の **`Run workflow`**（`main` ブランチ）を 1 回手動実行する
   - 緑のチェック（✅）になれば、`https://<ユーザー名>.github.io/<リポジトリ名>/` で公開完了！

---

### Step 4: iPhone にアプリとして登録（PWA）
1. 公開された URL（`https://<ユーザー名>.github.io/<リポジトリ名>/`）を iPhone の **Safari** で開く。
2. 画面下部の **共有ボタン（`□↑`）** → **「ホーム画面に追加」** → **「追加」** をタップ。
3. ホーム画面のアイコンから、アドレスバーなしのアプリ画面でいつでも開けます。

---

## 日常の運用方法
- **データを更新する**: Google Drive 上の Google スプレッドシート（`一覧` シート）を PC またはスマホアプリから編集するだけ。Web アプリ側は再読み込み（画面右上の「更新」ボタン）で即時反映されます。
- **Web から編集する（`EDIT_TOKEN` 設定時）**: 画面右上の「閲覧専用」ボタンからパスコードを入力すると編集モードになり、保存時に隠しバックアップシート（`_backup_YYYYMMDD_HHmmss`、最新 5 世代保持）が自動作成されたうえで書き戻されます。
- **フロントコードを改修する**: `web/` を修正して `main` ブランチへ `git push` するだけで、GitHub Actions が自動で再ビルド＆公開します。

---

## ローカル開発（フロントエンド単体確認）
```powershell
cd web
npm install
# .env.local に VITE_GAS_API_URL=https://script.google.com/macros/s/.../exec を記載（または画面から入力）
npm run dev
```

---

## トラブルシューティング
| 症状 | 原因と対処 |
|---|---|
| GAS の URL を開くとエラー「スプレッドシートを開けませんでした」 | 元ファイルが `.xlsx` のままです。Step 1 の「Google スプレッドシートとして保存」を行い、変換後シートの「拡張機能 → Apps Script」からデプロイしてください。 |
| Web 画面で「JSON 以外の応答が返されました」 | GAS デプロイのアクセス権が「全員」になっていないか、URL が `/dev`（テスト用）になっています。`/exec` の URL とアクセス権を確認してください。 |
| 画面に「GAS ウェブアプリ URL を接続」と出る | GitHub の `Variables` に `VITE_GAS_API_URL` を登録する前にビルドが走っています。Variables 登録後に Actions から `Run workflow` を再実行するか、画面の入力欄に `/exec` URL を直接貼って接続してください。 |
| `Code.gs` を直したのに挙動が変わらない | Apps Script で「デプロイ → デプロイを管理 → 編集 → 新バージョン → デプロイ」を実行してください。 |
