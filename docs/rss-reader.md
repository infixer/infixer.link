# RSS リーダー（設計）

まだ作っていない。自分用の RSS リーダーを作り、記事を「拾う」と、その記事の**公開日の日付ページ**にリンクカードが入る、までの設計。

## 結論：別のリポジトリ・別の Worker にする

庭（このリポジトリ）とは分けて、`infixer/rss`（仮）として作る。庭とは API 1 本だけでつなぐ。

| 比べるところ     | 庭                                     | RSS リーダー                                      |
| ---------------- | -------------------------------------- | ------------------------------------------------- |
| データの寿命     | ずっと残す（書いたもの）               | 読んだら要らない（古い記事は消してよい）          |
| 書き込み         | 人が書いたときだけ                     | 定期的に機械が大量に書く                          |
| 画面             | 公開側は JS なし。速さが一番           | 既読・未読の切り替えなど JS で動く画面が自然      |
| 動き方           | リクエストが来たときだけ               | Cron で定期的に外へ取りに行く                     |
| 失敗したときの害 | 公開ページが見えなくなる（避けたい）   | 新しい記事が来ないだけ                            |
| 無料枠           | D1 の行数の上限はアカウント全体で 1 つ | 同じ上限を分け合う（D1 を分けても上限は増えない） |

分ける理由は、**寿命と書き込みの性質がまったく違う**こと。同じ D1 に入れると、記事の掃除や大量の書き込みが庭の表・索引・バックアップ（将来の手元同期）に混ざる。
Cron の不具合で庭のデプロイが止まる、庭の変更で取りに行く処理が壊れる、ということも起きなくなる。

### 同じリポジトリでやる場合

SvelteKit の Worker に `scheduled` を足して取りに行き、画面は編集ホストの `/rss` に置く、という形もできる。

- よいところ：Access・デプロイ・`link_cards` をそのまま使える。「拾う」は関数を呼ぶだけ
- 困るところ：上の表の違いをすべて 1 つの Worker・1 つの D1 に抱える。SvelteKit のアダプターが作る Worker に `scheduled` を足すには、出力をもう一度包む一手間が要る。記事の表が庭の D1 で一番大きくなる

最初の数週間だけ試すならこちらでもよいが、続けるなら分けたほうが後で楽。

## 全体の形

```
rss.infixer.link（Cloudflare Access の内側）
  ├─ Worker：画面と API（SvelteKit でも Hono だけでもよい）
  ├─ Cron：15 分おきに、いくつかのフィードを順番に取りに行く
  └─ D1（rss）：feeds・items
        │
        │ 「拾う」
        ▼
edit.infixer.link  POST /api/clip（庭に足す。Access の Service Token で呼ぶ）
  └─ 記事の公開日（日本時間）の日付ページの末尾に、URL だけの行（＝リンクカード）を足す
```

## データ（rss の D1）

```sql
CREATE TABLE feeds (
  id            INTEGER PRIMARY KEY,
  url           TEXT NOT NULL UNIQUE,     -- フィードの URL
  title         TEXT NOT NULL,
  site_url      TEXT NOT NULL DEFAULT '',
  etag          TEXT,                      -- 条件付き GET 用
  last_modified TEXT,
  next_fetch_at INTEGER NOT NULL DEFAULT 0, -- 次に取りに行く時刻（失敗が続いたら間を延ばす）
  failures      INTEGER NOT NULL DEFAULT 0,
  created_at    INTEGER NOT NULL
);

CREATE TABLE items (
  id           INTEGER PRIMARY KEY,
  feed_id      INTEGER NOT NULL REFERENCES feeds(id) ON DELETE CASCADE,
  guid         TEXT NOT NULL,              -- <guid> / <id>、なければ link
  url          TEXT NOT NULL,
  title        TEXT NOT NULL,
  summary      TEXT NOT NULL DEFAULT '',   -- 抜粋（HTML は落として 300 字ほど）
  image        TEXT NOT NULL DEFAULT '',   -- media:thumbnail / enclosure など
  published_at INTEGER NOT NULL,           -- 無ければ見つけた時刻
  read_at      INTEGER,                    -- 既読
  clipped_at   INTEGER,                    -- 庭に拾った
  UNIQUE (feed_id, guid)
);
CREATE INDEX items_unread ON items (published_at DESC) WHERE read_at IS NULL;
```

- 掃除：既読で 30 日より古く、拾っていない記事は Cron のついでに消す
- 拾った記事も、庭の側に残るので rss の側では消してよい（`clipped_at` は「拾った」印を出すためだけ）

## 取りに行く（Cron）

Workers Free は 1 回の実行で CPU 10ms・外へのリクエスト 50 回まで。全部を一度に取りに行かず、**1 回に数件ずつ順番に**取りに行く。

1. `next_fetch_at <= now` のフィードを古い順に 5 件ほど選ぶ
2. `If-None-Match` / `If-Modified-Since` を付けて取りに行く。304 なら何もしない（ほとんどはこれで終わる）
3. 本文は 512KB までしか読まない。RSS 2.0・Atom・JSON Feed を、正規表現ベースの軽いパーサーで読む
   （DOM のパーサーは重いので使わない。必要なのは guid・link・title・日付・抜粋・画像だけ）
4. `INSERT … ON CONFLICT (feed_id, guid) DO NOTHING` で新しい記事だけ入れる（json_each で 1 文にまとめる）
5. 成功したら `next_fetch_at = now + 30 分`、失敗したら `failures` を増やして間を延ばす（30 分 → 1 時間 → … → 1 日）

15 分おきに 5 件ずつなら、1 日に延べ 480 フィード分取りに行ける。100 フィードなら、それぞれ 30 分〜1 時間おきに更新される。
CPU が足りないフィード（巨大な XML）は、`failures` が増えて自然に間が延びる。それでも困るものは、庭の
link-cards と同じく手元のコマンドで取る、という逃げ道を残す。

## 読む画面

- 未読の一覧（新しい順・フィードごとの絞り込み）。開いたら既読。`j` / `k` で移動、`o` で開く、`s` で拾う
- 抜粋と画像だけを出し、本文は元のサイトで読む（全文を取り込むと保存量も CPU も増える）
- OPML の読み込み・書き出し（いま使っているリーダーから移すため）
- 自分しか見ないので、JS を使ってよい。ただし庭と同じく素の CSS で、見た目は庭のリンクカードに揃える

## 庭とのつなぎ：「拾う」

庭に `POST /api/clip` を 1 本足す（このリポジトリ側の変更はこれだけ）。

```jsonc
// POST https://edit.infixer.link/api/clip
{
	"url": "https://example.com/post",
	"published": "2026-12-10T09:30:00Z", // 日本時間の日付ページに入れる（無ければ今日）
	"card": { "title": "…", "description": "…", "image": "https://…", "site": "example.com" }
}
```

- 日付ページの末尾に `<url>` の 1 行を足す（今の `appendToPage` を使う）。URL だけの行なので、公開側でリンクカードになる
- `card` を `link_cards` に入れておく。庭の側でその記事を取りに行かずに済み、フィードの情報（サイトが OGP を持っていなくても）でカードが出る
- 同じ URL がもうそのページにあれば足さない（2 回拾っても 1 枚）
- 認証は Cloudflare Access の **Service Token**。edit.infixer.link の Access アプリに「Service Auth」のポリシーを 1 つ足し、
  `verifyAccess` が Service Token の JWT も通すようにする。iOS ショートカットからの追記や手元の同期と**同じ鍵の仕組み**なので、1 回作れば 3 つで使える
  （鍵は用途ごとに別に発行し、漏れたらそれだけ止められるようにする）
- 別の案：同じアカウントの Worker どうしなら Service Binding で直接呼べ、インターネットにも Access にも出ない。
  ただし SvelteKit が作る Worker に別の入り口を足す必要があるので、まずは Service Token で作り、必要なら移す

## 無料枠の見積もり（100 フィード・1 日 300 記事の場合）

| 項目                | 1 日あたり                                                           | 無料枠   |
| ------------------- | -------------------------------------------------------------------- | -------- |
| Worker のリクエスト | Cron 96 回＋画面 数百回                                              | 10 万回  |
| D1 の書き込み       | 記事 300 件 × 表と索引で 3〜4 行 ＋ フィードの更新 480 回 ≒ 1,700 行 | 10 万行  |
| D1 の読み取り       | 一覧の表示（索引で未読だけ）で数千〜数万行                           | 500 万行 |
| D1 の容量           | 30 日で消すので数 MB                                                 | 5GB      |

庭と合わせても余裕がある。

## 作る順番

1. フィードの登録・Cron で取りに行く・未読の一覧（ここで 1〜2 週間使ってみる）
2. 「拾う」（庭の `POST /api/clip` と Service Token）
3. OPML、キーボード操作、掃除
4. 必要なら：あとで読む、キーワードでの絞り込み、新着の通知

## 決めること

- リポジトリ名とドメイン（`infixer/rss`・`rss.infixer.link` を仮にしている）
- 拾った記事を入れるのは**公開日**のページか、**拾った日**のページか（最初の要件は公開日。古い記事を拾うと昔の日付ページに入る）
- 拾うときに一言メモを付けられるようにするか（付けるなら `> メモ` を URL の下に足す）
- いま使っている RSS リーダーと、移すフィードの数
- 画面を SvelteKit にするか（庭と揃う）、Hono＋素の HTML にするか（小さく済む）
