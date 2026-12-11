-- ページ本体。body（ソーステキスト）だけが一次データ
CREATE TABLE pages (
	id INTEGER PRIMARY KEY,
	key TEXT NOT NULL UNIQUE,      -- titleKey(title)
	title TEXT NOT NULL,
	body TEXT NOT NULL,
	rev TEXT NOT NULL,             -- 保存ごとに変わるトークン（楽観ロック用）
	created_at INTEGER NOT NULL,   -- unix ms
	updated_at INTEGER NOT NULL
);
CREATE INDEX pages_updated_at ON pages (updated_at DESC);

-- body から作る派生データ。宛先はキーで持つので、存在しないページへのリンクも保持できる
CREATE TABLE links (
	from_id INTEGER NOT NULL REFERENCES pages (id) ON DELETE CASCADE,
	to_key TEXT NOT NULL,
	to_title TEXT NOT NULL,
	PRIMARY KEY (from_id, to_key)
) WITHOUT ROWID;
CREATE INDEX links_to_key ON links (to_key, from_id);
