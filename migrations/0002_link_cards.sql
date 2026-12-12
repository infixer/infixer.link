-- URL だけの行を描くリンクカードの中身（ページを取りに行って作る派生データ。消しても取り直せる）
-- url は markdown-it が整えた形（markup/index.ts の cardKey）
CREATE TABLE link_cards (
	url TEXT PRIMARY KEY,
	title TEXT NOT NULL DEFAULT '',
	description TEXT NOT NULL DEFAULT '',
	image TEXT NOT NULL DEFAULT '',
	site TEXT NOT NULL DEFAULT '',
	ok INTEGER NOT NULL,            -- 1: 取れた / 0: 取れなかった（しばらく取り直さない）
	fetched_at INTEGER NOT NULL     -- unix ms
) WITHOUT ROWID;
