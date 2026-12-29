# infixer.link

自分用の第二の脳みそ。Cosense のようにバックリンクでたどれて、すぐ書けて、日付ページに何でも追記できる。

- 公開（読み取り専用）: `infixer.link` … JavaScript なし。HTML と CSS だけ
- 編集（自分だけ）: `edit.infixer.link` … Cloudflare Access で保護

しくみの全体は [infixer.linkを支える技術](https://infixer.link/infixer.linkを支える技術)（図つき）。

## 構成

|                            |                                                                                                 |
| -------------------------- | ----------------------------------------------------------------------------------------------- |
| ランタイム                 | Cloudflare Workers（SvelteKit + adapter-cloudflare v10、`cf` CLI）                              |
| API                        | Hono（`/api/*`、編集ホストのみ）                                                                |
| DB                         | D1（`pages` が一次データ、`links` は本文から作る派生データ、`link_cards` はリンクカードの中身） |
| 画像                       | R2（`infixer-link-media`）。本文の画像は `files/…` に置き、`files.infixer.link` から配る        |
| エディタ                   | CodeMirror 6（編集ホストだけで読み込む）。カーソル行だけ記法を見せるライブプレビュー            |
| 日付                       | Temporal（Workers はネイティブ、Node の開発サーバーとテストだけポリフィル）                     |
| CSS                        | 素の CSS。`@layer` とトークンで管理（ルールは `src/app.css` の先頭）                            |
| Lint / Format / 型チェック | [rsvelte](https://baseballyama.github.io/rsvelte/)（oxlint・oxfmt・tsrs ベース。実験的）        |

```
src/
  hooks.ts             編集ホストなら /__edit/* に振り分け（reroute）
  hooks.server.ts      公開ホストからの API・編集ルートを遮断、編集ホストで Access JWT を検証、テーマのクッキー
  lib/markup/          記法（Markdown + [[リンク]] + #タグ）。記法の知識はここだけ（summary.ts はカードの要約）
  lib/editor/live.ts   編集画面のライブプレビュー（記法の表示用の近似。リンクカードも）
  lib/editor/paste.ts  貼り付け・ドロップ・選んだ画像（画像を送る、X のポストを引用ブロックにする）
  lib/slides/          スライドモード（本文 → スライドの変換・文字の大きさ・テンプレート。画面は components/SlideMode.svelte）
  lib/unfurl.ts        リンクカードの中身を取る（OGP・oEmbed・X）
  lib/x-post.ts        X のポスト（syndication・FxTwitter・VxTwitter の JSON → 引用ブロックの Markdown）
  lib/title.ts         タイトル ⇄ URL
  lib/theme.ts         テーマ（ライト・ダーク・システムに従う）
  lib/sync/vault.ts    手元の vault への書き出し（ページ ⇄ ファイル、何を書く・消すかを決める）
  lib/server/date.ts   日付とカレンダー（Temporal。サーバー専用）
  lib/server/db.ts     D1 アクセス（保存・追記・バックリンク・2-hop・検索）
  lib/server/views.ts  トップ・検索・カレンダーの画面データ（公開・編集で共通）
  lib/server/feed.ts   RSS（新しく作ったページだけ。`/rss.xml`）
  lib/server/api.ts    Hono の API
  routes/(public)/     公開ページ（csr = false）
  routes/__edit/       編集ページ
migrations/            D1 のスキーマ
scripts/               手元で動かすコマンド（移行・リンクカードのまとめて作成・アイコン・vault への同期）
obsidian-plugin/       Obsidian から vault への同期を動かすプラグイン
docs/                  仕様（spec.md）・運用（operations.md）・同期の設計（local-sync.md）
```

## 開発

```sh
pnpm install
pnpm db:migrate   # 手元の D1 にスキーマを当てる（.cloudflare/state に入る）
pnpm dev          # 公開 http://localhost:5173 ・ 編集 http://edit.localhost:5173（手元のときだけ認証なし）
```

```sh
pnpm lint     # rsvelte format lint --check
pnpm format   # rsvelte format
pnpm check    # cf workers types → svelte-kit sync → rsvelte typecheck
pnpm test     # vitest
```

- Cloudflare の操作は [`cf` CLI](https://developers.cloudflare.com/cf/)（Wrangler は使わない）。設定は `cloudflare.config.ts`
- rsvelte は Svelte 5 の runes モード専用。`export let` や `$:` などの legacy 構文は書かない
- 手元のデータを消したいときは `.cloudflare/state` を消して `pnpm db:migrate`

## デプロイ

main に入ると GitHub Actions（`.github/workflows/deploy.yml`）が lint・型チェック・テスト・ビルドのあと本番へ反映する（プルリクエストでは予行演習まで）。
鍵はリポジトリのシークレット `CLOUDFLARE_API_TOKEN` と `CLOUDFLARE_ACCOUNT_ID`。
D1 のマイグレーションも自動で当たるので、列や表を消すような戻せない変更は、コードが使わなくなってから別に出す。

手元から反映するとき：

```sh
pnpm exec cf auth login   # 初回のみ
pnpm db:migrate:remote    # migrations/ を足したとき（コードより先に）
pnpm build && pnpm deploy
```

Worker は `infixer-link`（独自ドメイン `infixer.link` / `edit.infixer.link`。workers.dev は無効）。

## 決めごと

- 公開側に JavaScript を送らない（`csr = false`）
- Workers の無料プラン（1 リクエスト CPU 10ms）に収める。重い処理はブラウザでする
- 記法の知識は `src/lib/markup/` だけに置く
- 日付は Temporal。サーバーだけで使い、クライアントには送らない
- 本文の画像は `/files/…` で書く（ドメインを入れない）。R2 に置くときは `content-type` を付ける
- `owner-only`（Access のポリシー）は infixer.net の Diary アプリと共用なので触らない

## ドキュメント

- [docs/spec.md](docs/spec.md) … 画面と操作・記法・OGP・本文の画像・API・アクセシビリティ
- [docs/operations.md](docs/operations.md) … 編集ホストの保護と鍵・iOS ショートカット・手元の vault への同期・Cosense からの移行
- [docs/local-sync.md](docs/local-sync.md) … 手元との同期の設計（書き戻しはまだ）
