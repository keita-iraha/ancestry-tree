# SPEC.md — ancestry-tree（家系図Webアプリ）

## 1. 目的とスコープ
- 作業フォルダ: `C:\Users\keita\.project\04_ancestry-tree`
- データ正本（SSOT / DB）: **Google Drive 上の Google スプレッドシート**
  - 元ファイル: `しけいとうまメンバー_v0.3.xlsx` を Google Drive にアップロードし、Google スプレッドシート形式へ変換して運用する
  - データベース用シート: `一覧`
  - レイアウト参考用シート（UIをグリッドセル形式に固定しないこと）: `マッピング`
- 目的: Google スプレッドシートの `一覧` シートをマスターデータソース（DB）とし、GAS（Google Apps Script）をミドルウェア（API）、GitHub Pages をフロントエンド公開先として、**ローカルPCの電源に依存せず 24時間365日・固定URL で PC／iPhone（PWA）から閲覧・操作できる家系図 Web アプリ**を構築する。

## 2. アーキテクチャ
```text
[ブラウザ / iPhone PWA]
   │  HTTPS (固定URL)
   ▼
[GitHub Pages]  (フロントエンド: React + TypeScript + Vite + Tailwind CSS)
   │  fetch (GET / POST text/plain)
   ▼
[Google Apps Script (GAS Webアプリ)]  (ミドルウェア / JSON API)
   │  SpreadsheetApp
   ▼
[Google Drive / Google スプレッドシート]  (DB正本: `一覧` シート)
```

- **DB（Google Drive / Google スプレッドシート）**:
  - `一覧` シートを正本として保持。PC・スマホのスプレッドシートアプリから直接更新可能。
  - 更新時に既存の数式列（`＃`, `グループ`, `年齢`, `Concatinate`）を保持する。
- **ミドルウェア（GAS: `gas/`）**:
  - Google Apps Script を「ウェブアプリ」としてデプロイ（実行ユーザー：自分、アクセス権：全員）。
  - `doGet(e)` で `一覧` シートを読み取り、`COLUMN_MAP` に基づいて正規化 JSON（`MembersPayload`）を返却する。
  - `doPost(e)` でメンバー追加・更新を受け付け、書き戻し前にバックアップシート（またはバージョン退避）を作成する（Phase 3）。
  - **CORS 対策**: GAS のリダイレクト挙動に合わせ、`POST` はプリフライト（`OPTIONS`）を発生させない `Content-Type: text/plain;charset=utf-8`（Simple Request）で JSON ボディを送信する。
  - **アクセス・編集制御**: 編集 API（`doPost`）は GAS の `PropertiesService` に設定した編集用パスコード（`EDIT_TOKEN`）による保護を基本とし、第三者による誤編集・上書きを防止する（必要に応じて閲覧パスコードも追加可能）。
- **フロントエンド（GitHub Pages: `web/`）**:
  - React + TypeScript + Vite + Tailwind CSS + React Flow（`@xyflow/react`）+ PWA（iPhone ホーム画面追加対応）。
  - GitHub Actions（`.github/workflows/deploy.yml`）により `main` ブランチへのプッシュで自動ビルド＆GitHub Pages デプロイ。
  - GitHub Pages のサブパス配信（例: `https://<owner>.github.io/<repo>/`）に対応するため、Vite の `base` と PWA アセットパスを相対／サブパス対応にする。
  - **個人情報保護**: GitHub リポジトリにはアプリコードのみを配置し、家系データ（`.xlsx` や実名データ JSON）は一切コミットしない。

## 3. ディレクトリ構成
```text
04_ancestry-tree/
├── SPEC.md
├── .gitignore
├── .github/
│   └── workflows/
│       └── deploy.yml          # GitHub Pages 自動デプロイ
├── gas/                        # Google Apps Script（ミドルウェア）
│   ├── Code.gs                 # doGet / doPost / COLUMN_MAP / パース＆書き戻し
│   └── appsscript.json         # GAS マニフェスト（タイムゾーン・権限）
└── web/                        # フロントエンド（GitHub Pages 公開対象）
    ├── package.json
    ├── vite.config.ts
    ├── public/
    │   ├── manifest.webmanifest
    │   ├── sw.js
    │   └── icons...
    └── src/
        ├── App.tsx
        ├── types.ts
        ├── api/client.ts       # GAS Webアプリ API クライアント
        ├── utils/lineage.ts    # 夫婦ペア階層レイアウト・系譜探索
        └── components/
            ├── CommandBar.tsx
            ├── TreeCanvas.tsx
            ├── MatrixView.tsx
            ├── TableView.tsx
            └── InspectorDrawer.tsx
```

## 4. データ契約とスキーマ設計
`一覧` シートの実ヘッダ（5行目 `B5:Q5`）に合わせ、`gas/Code.gs` に設定可能な `COLUMN_MAP` を定義する。

### 検出された `COLUMN_MAP`（`一覧` シート実構造）
- ヘッダ行: **5行目**（`＃`, `グループ`, `1世代`, `2世代`, `3世代`, `4世代`, `世代`, `氏`, `名`, `生まれ年`, `年齢`, `マスタF`, `Concatinate`）※ `属性`・`お年玉金額` は対象外として除外
- 親子関係（`parentIds`）: 4桁の階層コード（`グループ` = `1世代`〜`4世代`）の末尾非ゼロ桁を `0` にした親グループから導出（例: `1111` → `1110` → `1100` → `1000`）
- 配偶者関係（`spouseIds`）: 同一の `グループ` コードを共有するメンバー同士から導出
- 系統（`branch`）: `2世代` の番号および第2世代グループの代表姓・名から自動導出（`本家 (ルート)`、`1系統 (山内)` 等）

### 型定義
```ts
export interface MemberNode {
  id: string;
  name: string;
  generation?: number | string;
  parentIds: string[];
  spouseIds: string[];
  branch?: string;
  meta: Record<string, string | number | boolean | null>;
}

export interface RelationEdge {
  id: string;
  source: string;
  target: string;
  type: "parent-child" | "spouse";
}

export interface MembersPayload {
  headers: string[];
  members: MemberNode[];
  edges: RelationEdge[];
  warnings: { row: number; code: string; message: string }[];
  lastSyncedAt: string;
  canEdit: boolean;
}
```
- マッピング対象外の列も含め、全列の値をデータ欠損なく `meta` に保持すること。
- 親ID欠損、循環参照、空行（テンプレート行）、プレースホルダー値（`XXX`/`XXXX`）が存在してもクラッシュさせず、`warnings` に記録したうえで孤立ノードを専用エリアに描画すること。

## 5. GAS API 仕様（ミドルウェア）
エンドポイントベース URL: `VITE_GAS_API_URL`（GAS ウェブアプリ URL: `https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec`）

### `GET`（読み取り・同期）
- `GET ?action=health` → `{ ok, spreadsheetName, sheetName, lastSyncedAt, memberCount }`
- `GET ?action=members`（デフォルト） → `MembersPayload`
- `GET ?action=schema` → 適用中の `COLUMN_MAP` と検出ヘッダ一覧

### `POST`（編集・追加・書き戻し：Phase 3）
- リクエスト形式: `Content-Type: text/plain;charset=utf-8`、ボディは JSON 文字列 `{ action, token, ... }`
  - `action: "addMember"` → `一覧` シート末尾（または空テンプレート行）へ追加（数式列を自動補完）、最新の `MembersPayload` を返却
  - `action: "updateMember"` → 指定行の手入力列を更新（更新前に隠しバックアップシート `_backup_日時` を自動作成）、最新の `MembersPayload` を返却
  - `action: "deleteMember"` → 氏名一致による行ズレ防止チェックと隠しバックアップ作成のうえ該当行を削除、最新の `MembersPayload` を返却
- 保護仕様:
  - GAS の `ScriptProperties` に `EDIT_TOKEN` を設定し、一致しない `POST` は `{ ok: false, code: "UNAUTHORIZED" }` を返却して拒否する（未設定時は完全閲覧専用）。
  - 同時書き込み競合を防ぐため、GAS 標準の `LockService.getScriptLock()` を使用する。

## 6. UI / UX 要件
- **コマンドバー（`CommandBar`）**: インクリメンタル検索（氏名／ID／系統／`meta` 全項目）、ビュー切替（`tree` | `matrix` | `table`）、同期ステータス＋手動再読込（GAS から最新スプレッドシートを再取得）、ズームの全体表示／リセット、PNG／SVG エクスポート、警告一覧。
- **ツリーキャンバス（`TreeCanvas`）**: パン／ズーム、ミニマップ（PC表示）、夫婦ペア対応の世代階層レイアウト、ノードクリックによる直系祖先・子孫・配偶者のハイライトと無関係ノードの減光、系統の折りたたみ、孤立ノード専用エリア。
- **マトリクスビュー（`MatrixView`）**: `マッピング` シートのメンタルモデルと互換性のある世代×系統グリッド表示（系統フィルタ付き）。
- **テーブルビュー（`TableView`）**: 全列ソート・検索対応のスプレッドシート互換一覧表示。
- **インスペクタードロワー（`InspectorDrawer`）**: 全属性および `meta` の表示、親・配偶者・子へのクイックジャンプ、「ルートに設定／中央表示」、編集フォーム（Phase 3：編集パスコード認証後のみ表示・GAS 経由でスプレッドシートへ保存）。
- **iPhone / モバイル PWA 対応**: 「ホーム画面に追加」によるフルスクリーン起動、アイコン設定、`100dvh`・セーフエリア対応、入力欄タップ時の自動ズーム防止、スマホ向けシート型ドロワー。

## 7. 実装フェーズと受け入れ基準
1. **Phase 1（Google Drive DB 準備 & GAS ミドルウェア実装）**:
   - `しけいとうまメンバー_v0.3.xlsx` を Google Drive でスプレッドシート化。
   - `gas/Code.gs`（`COLUMN_MAP`、パース、親子・配偶者・系統導出、警告生成、`doGet` API）を作成し、GAS ウェブアプリとしてデプロイ。
   - ブラウザまたは `curl` で `GET ?action=members` が 61名・138エッジの JSON を返すことを確認する。
2. **Phase 2（フロントエンド構築 & GitHub Pages 公開）**:
   - `web/` に 3ペイン UI（`TreeCanvas` / `MatrixView` / `TableView` / `InspectorDrawer` / PWA）を実装し、`VITE_GAS_API_URL` からリアルタイムにスプレッドシートデータを取得して描画する。
   - GitHub Actions（`.github/workflows/deploy.yml`）で GitHub Pages へ公開し、PC・iPhone からコンソールエラー 0 件で閲覧・検索・系譜ハイライトできることを確認する。
3. **Phase 3（GAS 経由の編集＆安全な書き戻し）**:
   - `doPost`（`LockService` 排他制御・`EDIT_TOKEN` パスコード認証・変更前バックアップ）と `InspectorDrawer` の編集フォームを連携させ、Web からの追加・更新が Google スプレッドシートの `一覧` シートへ安全に反映されることを確認する。
