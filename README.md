# infixer.link

自分用のデジタルガーデン。Cosense のようにバックリンクでたどれて、すぐ書けて、日付ページに何でも追記できる。

- 公開（読み取り専用）: `infixer.link` … JavaScript なし。HTML と CSS だけ
- 編集（自分だけ）: `edit.infixer.link` … Cloudflare Access で保護

## 構成

|                            |                                                                                                                   |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| ランタイム                 | Cloudflare Workers（SvelteKit + adapter-cloudflare v10、`cf` CLI）                                                |
| API                        | Hono（`/api/*`、編集ホストのみ）                                                                                  |
| DB                         | D1（`pages` が一次データ、`links` は本文から作る派生データ、`link_cards` はリンクカードの中身）                   |
| 画像                       | R2（`infixer-link-media`）。本文の画像は `files/…`、OGP 画像は `og/…`。本文の画像は `files.infixer.link` から配る |
| エディタ                   | CodeMirror 6（編集ホストだけで読み込む）。カーソル行だけ記法を見せるライブプレビュー                              |
| 日付                       | Temporal（Workers はネイティブ、Node の開発サーバーとテストだけポリフィル）                                       |
| CSS                        | 素の CSS。`@layer` とトークンで管理（ルールは `src/app.css` の先頭）                                              |
| Lint / Format / 型チェック | [rsvelte](https://baseballyama.github.io/rsvelte/)（oxlint・oxfmt・tsrs ベース。実験的）                          |

```
src/
  hooks.ts             編集ホストなら /__edit/* に振り分け（reroute）
  hooks.server.ts      公開ホストからの API・編集ルートを遮断、編集ホストで Access JWT を検証、テーマのクッキー
  lib/markup/          記法（Markdown + [[リンク]] + #タグ）。記法の知識はここだけ（summary.ts はカードの要約）
  lib/editor/live.ts   編集画面のライブプレビュー（記法の表示用の近似。リンクカードも）
  lib/editor/paste.ts  貼り付け・ドロップ（画像を送る、X のポストを引用ブロックにする）
  lib/unfurl.ts        リンクカードの中身を取る（OGP・oEmbed・X）
  lib/x-post.ts        X のポスト（syndication の JSON → 引用ブロックの Markdown）
  lib/title.ts         タイトル ⇄ URL
  lib/theme.ts         テーマ（ライト・ダーク・システムに従う）
  lib/sync/vault.ts    手元の vault への書き出し（ページ ⇄ ファイル、何を書く・消すかを決める）
  lib/server/date.ts   日付とカレンダー（Temporal。サーバー専用）
  lib/server/db.ts     D1 アクセス（保存・追記・バックリンク・2-hop・検索）
  lib/server/views.ts  トップ・検索・カレンダーの画面データ（公開・編集で共通）
  lib/server/api.ts    Hono の API
  routes/(public)/     公開ページ（csr = false）
  routes/__edit/       編集ページ
migrations/            D1 のスキーマ
scripts/               手元で動かすコマンド（移行・OGP 画像とリンクカードのまとめて作成・アイコン・vault への同期）
obsidian-plugin/       Obsidian から vault への同期を動かすプラグイン
docs/                  設計（手元の vault との同期）
```

## アクセシビリティで決めていること

- 文字は背景と 4.5:1 以上、入力欄の枠やアイコンは 3:1 以上（`--color-border-strong` は入力欄の枠用）。色はライト・ダークの両方で確かめる
- 本文のリンクは色だけでなく細い下線でも示す（リンクの青と地の文の差が 3:1 に届かないため）。カードやナビゲーションの中は下線なし
- 薄く見せたいところは `opacity` ではなく `--color-muted` で（半透明だと 2:1 前後まで落ちる）
- カレンダーの今日（塗りつぶした丸）は土日でも曜日の色を使わない。強制カラー（Windows のハイコントラスト）では枠で示す
- 各ページの先頭に「本文へスキップ」（Tab で出る）。ヘッダーの今いる場所には `aria-current`
- 編集画面の保存状態は、保存に失敗したときだけ読み上げる（打つたびに「編集中」「保存中」と読まれないように）
- Cosense のアイコン（`![名前.icon](…)`）の alt は名前だけにする（`.icon` クラスで文字の大きさにする）

## 画面

| URL                                   | 内容                                                                           |
| ------------------------------------- | ------------------------------------------------------------------------------ |
| `/`                                   | 更新順のカード一覧（ピン留めしたものはピンした順に先頭）                       |
| `/calendar`、`/calendar/2026/12(/11)` | 月のカレンダー（日曜始まり）。日付を選ぶと横（狭い画面では下）にその日のページ |
| `/search?q=`                          | キーワード検索（空白区切りで AND）                                             |
| `/ページ名`、`/2026/12/11`            | ページ                                                                         |

- 編集ホストでは、ページそのものをその場で編集する（カーソルのある行だけ記法が見える。ほかの行のリンクはクリックで移動）
- 検索窓は ⌘K。編集ホストでは入力しながら候補が出て、無いページはそのまま作れる
- 新しいページは、編集ホストのトップ先頭の「＋ 新しいページ」カードから。押すとすぐ本文を書きはじめられ、タイトルは仮の名前（`無題 2026-12-11 20:30`）になる。検索窓の「新しく作る」からも作れる。どちらも書きはじめたときに作られ、何も書かずに離れれば残らない
- 本文で Tab を押すと箇条書きになる（Cosense の字下げと同じ感覚）。ふつうの行は `- ` が付き、箇条書きの行は 1 段（空白 2 つ）深くなる。Shift+Tab で浅くなり、いちばん浅い行は `- ` が外れる。下にぶら下がっている行もいっしょに動き、すぐ上の項目より 2 段以上は深くしない（Markdown の入れ子が崩れないように）。コードブロックの中ではふつうの字下げ。キーボードでエディタから出るときは Esc を押してから Tab
- 箇条書きの行で Enter を押すと、次の行も同じ深さの箇条書きになる（番号は 1 つ進み、`- [ ]` も続く）。中身のない項目で Enter を押すと 1 段浅くなり、いちばん浅ければ箇条書きを抜ける。記号を付けずに改行したいときは Shift+Enter（字下げはそのまま）。候補が出ているときの Enter は候補を選ぶ
- 本文で範囲を選んで `[` を押すと、その文字がリンク（`[[…]]`）になる（Cosense と同じ。日本語入力中の「でも同じ）
- 編集画面でタイトルをクリックすると名前を変えられる（Enter で確定、Esc で取り消し）。ほかのページの `[[旧名]]` と `#旧名` も新しい名前に書き換わる（コードの中は除く）。日付のページは変えられない。公開側の古い URL は 404 になる
- `/calendar` `/search` `/og` `/api` `/__edit` で始まるタイトルのページは URL が衝突するので作らない
- ヘッダー右端の太陽・月でテーマを固定できる（infixer.net と同じ 3 状態。どちらも押していなければシステムの設定に従い、押しているほうをもう一度押すと戻る）。選んだものはクッキー `theme`（Domain `infixer.link`、公開・編集で共通、1 年）に入り、サーバーが `<html data-theme>` に書き出す。色は `app.css` のトークンが `light-dark()` で持っているので `color-scheme` を変えるだけ。公開側は JS がないのでただのフォーム（`POST /theme` → 元のページへ 303）で、ページが読み込み直される。編集側はその場で切り替わる
- 編集ホストのトップで、カード右上のピンを押すとピン留めできる（マウスでは触れたときだけ出る）。ピン留めしたカードは公開側でもトップの 1 ページ目の先頭に、ピンした順に並ぶ（2 ページ目以降には出ない）。印（色・枠・「ピン留め」）はトップの一覧だけで、関連ページなどのカードには付かない。中身は `pages.pinned_at`（ピンした時刻）
- 日付ページの下に「n年前の今日」（同じ月日の過去 30 年分のうち、ページがあるもの）
- 画像は本文に貼り付けるかドロップすると、ブラウザで WebP（長い辺 1600px・画質 0.8。GIF はそのまま）にして R2 に送り、`![](/files/img/…)` が入る。名前は中身のハッシュ
- X のポストの URL だけを貼ると、中身を取って引用ブロック（下の「記法」）に置き換わる
- 編集ホストはホーム画面に追加できる（PWA。`static/manifest.webmanifest`）
- ファビコン（`static/favicon.ico`、丸く切り抜いたアバター）と PWA のアイコンは `node scripts/pwa-icons.ts` で `static/avatar.jpg` から作る

## OGP 画像

infixer.net と同じデザイン（暗い背景の中央にタイトル、左下にアバター、右下にドメイン）。

- Workers の無料プランは CPU 10ms までなので、サーバーでは作らない。編集画面でページを保存（または画像のないページを開く）と、ブラウザの Web Worker が satori + resvg で作り、R2 に保存する
- 公開側の `og:image` は `/og/ページ名.png`。まだ画像がなければ共通画像 `static/og.png` に転送
- フォントは Noto Sans JP（Google Fonts からタイトルの文字だけを `/api/og/font` 経由で取得）
- デザインは `src/lib/og/template.ts`。変えたら `OG_VERSION`（`src/lib/og/constants.ts`）を上げると、開いたページから作り直される。共通画像は `pnpm og:default` で作り直す
- まだ開いていないページの分は `node scripts/og-backfill.ts [--local] [--dry-run]` で手元でまとめて作って R2 に置ける（Cosense から移した 2,112 ページ分はこれで作った）

## 本文の画像

- 本文には `![](/files/…)` と書く（ドメインを入れない）。表示のときに、本番では `https://files.infixer.link/files/…`（R2 の公開ドメイン。Cloudflare のキャッシュから返り、Worker を通らない）に、手元では Worker の `/files/…` ルート（手元の R2）に差し替える
- R2 に置くときは種類（`content-type`）を付ける。付けないと公開ドメインから `application/octet-stream` で返り、URL を直接開くとダウンロードになる
- `/files/` で始まるタイトルのページは作れない

## Cosense からの移行

`scripts/import-cosense.ts` で移した（2026-12-11）。作業用のフォルダに途中経過を置くので、どの段階もやり直せる。

```sh
node scripts/import-cosense.ts fetch   <dir> <project>   # ページの本文を取る
node scripts/import-cosense.ts images  <dir> [--local]   # Cosense のファイルと Gyazo の画像を WebP にして R2 の files/ に移す
node scripts/import-cosense.ts pages   <dir> [--local]   # 変換して D1 に入れる（入れ直しても重ならない）
node scripts/import-cosense.ts relink  <dir> [--local]   # 入れたあとの本文の画像の URL を WebP の方に書き換える
node scripts/import-cosense.ts preview <dir> <title>     # 1 ページの変換結果を見る
```

- 記法の変換は `src/lib/import/cosense.ts`（`[x]` → `[[x]]`、インデント → 箇条書き、`code:` → コードブロック、`[x.icon]` → 小さな画像 など）
- 月のページ（日付ページへのリンクが並ぶだけのもの）はカレンダーで代わるので移していない
- 画像は長い辺 1600px・画質 80 の WebP にした（Gyazo の元画像は平均 2 MB あったため）。元の画像は作業用のフォルダに残る
- X のポストの画像（pbs.twimg.com）はコピーせず、リンクのまま

## 記法

- `[[ページ名]]` / `[[ページ名|表示名]]` … ページリンク（存在しないページへのリンクも可）
- `#タグ` … ページリンクと同じ扱い
- URL だけの行（`<https://…>` も） … リンクカード（タイトル・説明・画像）。中身は `link_cards` にあるものだけを使い、無ければ普通のリンク
- `> [@名前](https://x.com/…/status/…): 本文` で始まる引用 … X のポストのカード（貼り付けると自動でこの形になる）
- それ以外は Markdown（改行はそのまま改行）
- 日付ページのタイトルは `2026/12/11`（URL は `/2026/12/11`）

記法を変えるときは `src/lib/markup/` を差し替えて、全ページの本文を変換し、`links` を作り直す。

### リンクカード

- 中身は編集画面で開いたときに取る（`POST /api/cards`。1 回に 6 件まで取りに行き、残りは画面が続けて聞く）。公開側は外へ取りに行かず、D1 にあるものを出すだけ
- 普通のサイトは `<head>` の OGP（256KB まで）、YouTube・Spotify は oEmbed、X は syndication の JSON、PDF はファイル名
- 取れなかった URL は 7 日たつまで取り直さない
- まだ開いていないページの分は `node scripts/link-cards.ts [--local] [--retry] [--reuse-local]` で手元からまとめて取る（同じサイトには 1 件ずつ間を空ける）。`--reuse-local` は手元の D1 にある結果をそのまま本番に入れる

## API（編集ホスト）

|                              |                                                                                        |
| ---------------------------- | -------------------------------------------------------------------------------------- |
| `GET /api/titles?q=`         | タイトル補完                                                                           |
| `GET /api/search?q=`         | キーワード検索（検索窓の候補）                                                         |
| `PUT /api/og?title=`         | OGP 画像（PNG）を保存                                                                  |
| `PUT /api/files?name=`       | 画像（`<32桁の16進>.webp` など、10MB まで）を R2 の `files/img/` に保存                |
| `POST /api/cards`            | `{ urls }` のリンクカードの中身（無いものは取りに行く）                                |
| `GET /api/x?url=`            | X のポストの中身                                                                       |
| `GET /api/page?title=`       | 本文と rev                                                                             |
| `PUT /api/page`              | `{ title, body, baseRev }` で保存（rev が合わなければ 409）。空の本文は削除            |
| `POST /api/rename`           | `{ from, to }` でページの名前を変える（同じ名前があれば 409）                          |
| `POST /api/pin`              | `{ title, pinned }` でトップの先頭に固定する・外す（本文・更新日時は変えない）         |
| `POST /api/append`           | `{ text, title? }` を末尾に追記（title を省略すると今日の日付ページ）                  |
| `GET /api/sync/pages?after=` | 手元の vault への書き出し用。id の順に本文つきで 200 件ずつ（`next` が null で終わり） |

追記はいつも末尾に入るので、エディタを開いたまま追記されても自動でマージされる。

## ツール

```sh
pnpm lint     # rsvelte format lint --check（CI 用）
pnpm format   # rsvelte format
pnpm check    # cf workers types → svelte-kit sync → rsvelte typecheck
pnpm test     # vitest
```

rsvelte は Svelte 5 の runes モード専用。`export let` や `$:` などの legacy 構文は書かない（型チェックが正しく動かなくなる）。
設定は `.oxlintrc.json`（lint）、`.oxfmtrc.json`（format）。

## ローカル開発

Cloudflare 側の操作はすべて [`cf` CLI](https://developers.cloudflare.com/cf/) で行う（Wrangler は使わない）。設定は `cloudflare.config.ts`。

```sh
pnpm install
pnpm db:migrate   # ローカル D1 にスキーマを適用（.cloudflare/state に保存）
pnpm dev
```

- 公開側: http://localhost:5173
- 編集側: http://edit.localhost:5173 （`vite dev` のときだけ認証なし）

ローカルの D1 は `cloudflare.config.ts` の `LOCAL_D1_ID` で決まる（cf の D1 コマンドは名前でなく ID を要求するため）。
データを消したいときは `.cloudflare/state` を削除して `pnpm db:migrate`。

## デプロイ

```sh
pnpm exec cf auth login   # 初回のみ
pnpm build && pnpm deploy
pnpm db:migrate:remote    # migrations/ を追加したとき
```

- Worker: `infixer-link`（独自ドメイン `infixer.link` / `edit.infixer.link`。workers.dev は無効）
- D1: `infixer-link`（ID は `cloudflare.config.ts` の `PRODUCTION_D1_ID`）
- `pnpm exec cf deploy --dry-run` でアップロードせずに中身（バインディングなど）を確認できる

### 編集ホストの保護（Cloudflare Access）

- Access アプリ「infixer.link edit」（`edit.infixer.link` 全体）。ポリシーは再利用ポリシー `owner-only`（本人のメールのみ許可）
- セッション 2 週間、Cookie は HttpOnly / SameSite=Lax
- Worker 側でも `Cf-Access-Jwt-Assertion` を検証する（`ACCESS_TEAM_DOMAIN` / `ACCESS_AUD`）
- ブラウザ以外（iOS ショートカットなど）から API を呼ぶときは Access の Service Token を使う。
  用途ごとに 1 つ発行し、それだけを通す再利用ポリシー（Service Auth）を作ってアプリに足す。漏れたらそのトークンを消せば止まる（下の表）
- `owner-only` は infixer.net の Diary アプリと共用なので、トークン用のポリシーは別に作る（`owner-only` に足さない）
- Worker の `verifyAccess` は署名・発行元・aud だけを見るので、Service Token で通ったリクエストの JWT もそのまま通る
- PWA の manifest も Access の内側にあるので、`<link rel="manifest" crossorigin="use-credentials">` でクッキー付きで読む
- 手元の同期コマンドの鍵は、`edit.infixer.link/api/sync` だけを守る別の Access アプリ「infixer.link sync」にだけ通す（読み取りしかできない）。
  パスの長い方のアプリが優先される。このアプリの JWT は aud が違うので、Worker は `/api/sync/` でだけ `ACCESS_SYNC_AUD` も受け付ける

| 用途                                  | トークン                 | ポリシー                                                  | 期限       |
| ------------------------------------- | ------------------------ | --------------------------------------------------------- | ---------- |
| iOS ショートカット                    | `infixer-link-shortcuts` | `service-token-shortcuts`                                 | 2027-12-12 |
| 手元の vault への同期（読み取りだけ） | `infixer-link-sync`      | `service-token-sync`（アプリ「infixer.link sync」にだけ） | 2027-12-12 |

## iOS ショートカットから追記

エディタを開かずに、今日の日付ページへ一言足す（`POST /api/append`）。

1. Mac で鍵を取り出す（ユニバーサルクリップボードで iPhone に貼れる。1 つずつ）

   ```sh
   python3 -c "import json,os;print(json.load(open(os.path.expanduser('~/.config/infixer-link/service-token-shortcuts.json')))['client_id'],end='')" | pbcopy
   python3 -c "import json,os;print(json.load(open(os.path.expanduser('~/.config/infixer-link/service-token-shortcuts.json')))['client_secret'],end='')" | pbcopy
   ```

2. ショートカット App で新しいショートカットを作る
   1. 「入力を要求」（テキスト）。共有シートから使うなら代わりに「ショートカットの入力」
   2. 「URL の内容を取得」
      - URL：`https://edit.infixer.link/api/append`
      - 方法：POST
      - ヘッダ：`CF-Access-Client-Id` と `CF-Access-Client-Secret`（1 で取り出した値）
      - 本文を要求：JSON。キー `text`（テキスト）に「提供された入力」。今日以外のページに足すときはキー `title` も
   3. （任意）「通知を表示」
3. 鍵の期限は 2027-12-12。切れる前に `cf zero-trust access service-tokens rotate` で作り直し、ショートカットのヘッダを差し替える

鍵の元は Mac の `~/.config/infixer-link/service-token-shortcuts.json`（本人だけが読める。リポジトリには入れない）。

## 手元の vault（Obsidian）への同期

全ページと画像を手元の vault（`~/infixer.link`）に書き出す（Obsidian で読む・書く、AI に読ませる）。設計は [docs/local-sync.md](docs/local-sync.md)。
同期のプログラムはこのリポジトリにあり（`scripts/sync.ts`・`src/lib/sync/vault.ts`・`obsidian-plugin/`・`scripts/launchd/`）、vault には書き出したファイルしか置かない。
バックアップはしない（`private/` は Mac の中だけ。控えがほしくなったら別のドライブに写す）。

```sh
pnpm sync               # 本番から書き出す
pnpm sync --dry-run     # 何をするかだけ表示
pnpm sync --local       # 開発サーバー（pnpm dev）から。試すときは --vault <別のフォルダ> も
pnpm sync --git         # 書き出したあと vault を git でコミット・push する（vault が git のリポジトリのとき。ふだんは使わない）
```

- 今はサーバー → 手元の一方向。公開ページのファイルは手元では読むだけで、書き換えても次の同期でサーバーの内容に戻る
  （書き換えた内容は `.sync/conflicts/<日時>/` に退避）
- `private/` の下は手元だけのメモ。同期は触らず、サーバーにも送らない。サーバーでは `private/…` というタイトルを作れない
- 1 ページ 1 ファイル（タイトルの `/` はフォルダ）。先頭に `id` と `title` の frontmatter、あとは本文そのまま。
  Obsidian でファイル名に使えない文字（`\ : * ? " < > | # ^`）は全角にする。ファイルの更新日時はページの更新日時
- 本文の画像（`/files/…`）は vault の `files/` に置く（R2 の公開ドメインから。手元に無いものだけ）
- サーバーで消えたページが 20 件を超えたら、何もせずに止まる（`--allow-deletes` で続ける）
- 鍵は `~/.config/infixer-link/service-token-sync.json`
- Obsidian からは、左のリボンのボタンかコマンドパレットの「ガーデンと同期」で動かす。中身は `obsidian-plugin/` の小さなプラグイン
  （`pnpm sync` と同じことをして、結果をお知らせに出す）。vault の `.obsidian/plugins/infixer-sync/` に `manifest.json` と `main.js` を
  コピーし、設定の「コミュニティプラグイン」で有効にする
- 毎週月曜の朝 5 時にも launchd で動かす（`scripts/launchd/link.infixer.sync.plist`。スリープ中だったときは起きたときに。記録は `~/Library/Logs/infixer-link-sync.log`）。
  入れ方と止め方は plist の先頭に書いてある
- 同時に 2 つは動かない（`.sync/lock`）。後から動いた方は何もせずに終わる

## まだ作っていないもの

- 手元の vault からの書き戻し（[docs/local-sync.md](docs/local-sync.md) の 2 段目）
