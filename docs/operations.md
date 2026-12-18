# 運用

鍵・ショートカット・手元への同期など、手で動かすものの手順。

## 編集ホストの保護（Cloudflare Access）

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

全ページと画像を手元の vault（`~/infixer.link`）に書き出す（Obsidian で読む・書く、AI に読ませる）。設計は [local-sync.md](local-sync.md)。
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
- プラグインと plist は、このリポジトリの場所（`/Users/katsuseryo/project/infixer.link`）を書き込んでいる。リポジトリを動かしたら、
  `obsidian-plugin/main.js` の `REPO` と plist の `WorkingDirectory` を直し、両方を入れ直す
- 同時に 2 つは動かない（`.sync/lock`）。後から動いた方は何もせずに終わる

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
