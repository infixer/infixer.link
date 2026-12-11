import { extractLinks } from '../markup/index.ts';
import { normalizeTitle, titleKey } from '../title.ts';

export type PageRow = {
	id: number;
	key: string;
	title: string;
	body: string;
	rev: string;
	created_at: number;
	updated_at: number;
};

/** カード表示用の行（head は本文の冒頭。要約は cards.ts で作る） */
export type CardRow = { title: string; updated_at: number; head: string };

export type TwoHopRows = {
	via: { title: string; exists: boolean };
	pages: CardRow[];
};

export type PageView = {
	page: PageRow | null;
	/** このページからのリンク先のうち、実在するもののキー */
	existing: Set<string>;
	backlinks: CardRow[];
	twoHop: TwoHopRows[];
	/** 日付ページのとき、実在する前後の日付ページ */
	prevDaily: string | null;
	nextDaily: string | null;
};

const DAILY_GLOB = '[0-9][0-9][0-9][0-9]/[0-9][0-9]/[0-9][0-9]';
const TWO_HOP_PER_GROUP = 30;
/** カードの要約に使う本文の冒頭（画像を拾えるよう少し長めに取る） */
const HEAD = (alias: string) => `substr(${alias}body, 1, 600) AS head`;

/** ページ表示に必要なものを 1 往復で取る */
export async function getPageView(db: D1Database, key: string, daily: boolean): Promise<PageView> {
	const pageId = '(SELECT id FROM pages WHERE key = ?1)';
	const statements = [
		db.prepare('SELECT * FROM pages WHERE key = ?1').bind(key),
		db
			.prepare(
				`SELECT p.key FROM links l JOIN pages p ON p.key = l.to_key WHERE l.from_id = ${pageId}`
			)
			.bind(key),
		db
			.prepare(
				`SELECT p.title, p.updated_at, ${HEAD('p.')} FROM links l JOIN pages p ON p.id = l.from_id
				 WHERE l.to_key = ?1 AND p.key != ?1
				 ORDER BY p.updated_at DESC LIMIT 300`
			)
			.bind(key),
		db
			.prepare(
				`SELECT l1.to_key AS via_key, COALESCE(v.title, l1.to_title) AS via_title,
				        v.id IS NOT NULL AS via_exists, p.title, p.updated_at, ${HEAD('p.')}
				 FROM links l1
				 JOIN links l2 ON l2.to_key = l1.to_key AND l2.from_id != l1.from_id
				 JOIN pages p ON p.id = l2.from_id
				 LEFT JOIN pages v ON v.key = l1.to_key
				 WHERE l1.from_id = ${pageId} AND p.key != ?1
				 ORDER BY p.updated_at DESC LIMIT 1000`
			)
			.bind(key)
	];
	if (daily) {
		statements.push(
			db
				.prepare(
					`SELECT title FROM pages WHERE key < ?1 AND key GLOB '${DAILY_GLOB}' ORDER BY key DESC LIMIT 1`
				)
				.bind(key),
			db
				.prepare(
					`SELECT title FROM pages WHERE key > ?1 AND key GLOB '${DAILY_GLOB}' ORDER BY key ASC LIMIT 1`
				)
				.bind(key)
		);
	}

	const [pageRes, existingRes, backRes, twoHopRes, prevRes, nextRes] = await db.batch(statements);

	const groups = new Map<string, TwoHopRows>();
	for (const row of twoHopRes.results as (CardRow & {
		via_key: string;
		via_title: string;
		via_exists: number;
	})[]) {
		let group = groups.get(row.via_key);
		if (!group) {
			group = { via: { title: row.via_title, exists: row.via_exists === 1 }, pages: [] };
			groups.set(row.via_key, group);
		}
		if (group.pages.length < TWO_HOP_PER_GROUP) {
			group.pages.push({ title: row.title, updated_at: row.updated_at, head: row.head });
		}
	}

	return {
		page: (pageRes.results[0] as PageRow | undefined) ?? null,
		existing: new Set((existingRes.results as { key: string }[]).map((r) => r.key)),
		backlinks: backRes.results as CardRow[],
		twoHop: [...groups.values()],
		prevDaily: (prevRes?.results[0] as { title: string } | undefined)?.title ?? null,
		nextDaily: (nextRes?.results[0] as { title: string } | undefined)?.title ?? null
	};
}

export type SaveResult =
	| { ok: true; rev: string | null }
	| { ok: false; current: { body: string; rev: string } | null };

/**
 * ページを保存する。baseRev が現在の rev と一致するときだけ書き込む（楽観ロック）。
 * 新規作成は baseRev = null。本文が空ならページを削除する（Cosense と同じ）。
 */
export async function savePage(
	db: D1Database,
	input: { title: string; body: string; baseRev: string | null }
): Promise<SaveResult> {
	const title = normalizeTitle(input.title);
	const key = titleKey(title);

	if (input.body.trim() === '') {
		if (!input.baseRev) return { ok: true, rev: null };
		const [, del] = await db.batch([
			db
				.prepare(
					'DELETE FROM links WHERE from_id = (SELECT id FROM pages WHERE key = ?1 AND rev = ?2)'
				)
				.bind(key, input.baseRev),
			db.prepare('DELETE FROM pages WHERE key = ?1 AND rev = ?2').bind(key, input.baseRev)
		]);
		if (del.meta.changes === 1) return { ok: true, rev: null };
		return { ok: false, current: await getSource(db, key) };
	}

	const rev = crypto.randomUUID();
	const [upsert] = await db.batch([
		db
			.prepare(
				`INSERT INTO pages (key, title, body, rev, created_at, updated_at)
				 VALUES (?1, ?2, ?3, ?4, ?5, ?5)
				 ON CONFLICT (key) DO UPDATE SET
				   body = excluded.body, rev = excluded.rev, updated_at = excluded.updated_at
				 WHERE pages.rev = ?6`
			)
			.bind(key, title, input.body, rev, Date.now(), input.baseRev ?? ''),
		...replaceLinks(db, key, rev, input.body)
	]);
	if (upsert.meta.changes === 1) return { ok: true, rev };
	return { ok: false, current: await getSource(db, key) };
}

/** 末尾に追記する（RSS・ショートカットなどの入口用）。ページがなければ作る */
export async function appendToPage(
	db: D1Database,
	input: { title: string; text: string }
): Promise<{ rev: string }> {
	const title = normalizeTitle(input.title);
	const key = titleKey(title);
	const text = input.text.replace(/\s+$/, '');
	const rev = crypto.randomUUID();

	const [, selected] = await db.batch([
		db
			.prepare(
				`INSERT INTO pages (key, title, body, rev, created_at, updated_at)
				 VALUES (?1, ?2, ?3, ?4, ?5, ?5)
				 ON CONFLICT (key) DO UPDATE SET
				   body = CASE WHEN trim(pages.body) = '' THEN excluded.body
				               ELSE rtrim(pages.body, char(10)) || char(10) || excluded.body END,
				   rev = excluded.rev, updated_at = excluded.updated_at`
			)
			.bind(key, title, text, rev, Date.now()),
		db.prepare('SELECT body FROM pages WHERE key = ?1 AND rev = ?2').bind(key, rev)
	]);
	const body = (selected.results[0] as { body: string } | undefined)?.body;
	// 直後に別の保存が割り込んでいたら、そちらがリンクを更新済み
	if (body !== undefined) await db.batch(replaceLinks(db, key, rev, body));
	return { rev };
}

/** links の張り替え。rev が一致するとき（＝この保存が反映されたとき）だけ効く */
function replaceLinks(db: D1Database, key: string, rev: string, body: string) {
	const links = extractLinks(body).filter((l) => l.key !== key);
	return [
		db
			.prepare(
				'DELETE FROM links WHERE from_id = (SELECT id FROM pages WHERE key = ?1 AND rev = ?2)'
			)
			.bind(key, rev),
		db
			.prepare(
				`INSERT INTO links (from_id, to_key, to_title)
				 SELECT p.id, json_extract(j.value, '$.key'), json_extract(j.value, '$.title')
				 FROM pages p, json_each(?3) j
				 WHERE p.key = ?1 AND p.rev = ?2`
			)
			.bind(key, rev, JSON.stringify(links))
	];
}

export async function getSource(
	db: D1Database,
	key: string
): Promise<{ title: string; body: string; rev: string } | null> {
	return db.prepare('SELECT title, body, rev FROM pages WHERE key = ?1').bind(key).first();
}

/** 更新が新しい順のカード（1 件多く取って次のページがあるかを知る） */
export async function listCards(
	db: D1Database,
	{ limit, offset }: { limit: number; offset: number }
): Promise<{ rows: CardRow[]; hasMore: boolean }> {
	const { results } = await db
		.prepare(
			`SELECT title, updated_at, ${HEAD('')} FROM pages ORDER BY updated_at DESC LIMIT ?1 OFFSET ?2`
		)
		.bind(limit + 1, offset)
		.all<CardRow>();
	return { rows: results.slice(0, limit), hasMore: results.length > limit };
}

/** from〜to（どちらも YYYY/MM/DD、両端を含む）の日付ページ */
export async function listDailyRange(db: D1Database, from: string, to: string): Promise<CardRow[]> {
	const { results } = await db
		.prepare(
			`SELECT title, updated_at, ${HEAD('')} FROM pages
			 WHERE key >= ?1 AND key <= ?2 AND key GLOB '${DAILY_GLOB}'`
		)
		.bind(from, to)
		.all<CardRow>();
	return results;
}

export type SearchRow = {
	title: string;
	updated_at: number;
	/** 最初に見つかった語のまわりの本文 */
	snippet: string;
	/** snippet が本文の途中から始まるか */
	cut: number;
	/** タイトルがクエリと完全一致 */
	exact: number;
	/** タイトルだけで全部の語を含む */
	title_hit: number;
};

const MAX_WORDS = 5;
/** LIKE のパターン（%, _, \\ をエスケープして部分一致に） */
const likeParam = (i: number) => `?${i + 1}`;
const likePattern = (word: string) => `%${word.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
const SNIPPET_BEFORE = 30;
const SNIPPET_CHARS = 140;

/** 空白区切りの語でクエリを分ける（重複なし・最大 5 語） */
export function searchWords(query: string): string[] {
	return [...new Set(normalizeTitle(query).split(' ').filter(Boolean))].slice(0, MAX_WORDS);
}

/**
 * キーワード検索（すべての語をタイトルか本文に含むページ）。
 * 完全一致 → タイトルに含む → 更新が新しい順。
 * LIKE の大文字小文字無視は ASCII だけ（SQLite の仕様）。ページが増えて遅くなったら FTS5（trigram）に移す。
 */
export async function searchPages(
	db: D1Database,
	query: string,
	limit: number
): Promise<SearchRow[]> {
	const words = searchWords(query);
	if (words.length === 0) return [];
	const n = words.length;
	// ?1..?n: LIKE パターン、?n+1..?2n: 生の語（本文中の位置探し）、?2n+1: 完全一致キー、?2n+2: 件数
	const raw = (i: number) => `?${n + i + 1}`; // n を使うので関数内に置く
	const all = words.map(
		(_, i) => `(title LIKE ${likeParam(i)} ESCAPE '\\' OR body LIKE ${likeParam(i)} ESCAPE '\\')`
	);
	const inTitle = words.map((_, i) => `title LIKE ${likeParam(i)} ESCAPE '\\'`);
	const pos = words.map((_, i) => `nullif(instr(lower(body), lower(${raw(i)})), 0)`);
	const sql = `
		SELECT title, updated_at, exact, title_hit,
		       substr(body, max(1, pos - ${SNIPPET_BEFORE}), ${SNIPPET_CHARS}) AS snippet,
		       pos > ${SNIPPET_BEFORE + 1} AS cut
		FROM (
			SELECT title, updated_at, body,
			       key = ?${2 * n + 1} AS exact,
			       (${inTitle.join(' AND ')}) AS title_hit,
			       coalesce(${[...pos, '1'].join(', ')}) AS pos
			FROM pages WHERE ${all.join(' AND ')}
			ORDER BY exact DESC, title_hit DESC, updated_at DESC
			LIMIT ?${2 * n + 2}
		)`;
	const { results } = await db
		.prepare(sql)
		.bind(...words.map(likePattern), ...words, titleKey(query), limit)
		.all<SearchRow>();
	return results;
}

/** タイトル補完用。前方一致を優先 */
export async function searchTitles(db: D1Database, query: string, limit = 20): Promise<string[]> {
	const q = titleKey(query).replace(/[\\%_]/g, (c) => `\\${c}`);
	const { results } = await db
		.prepare(
			`SELECT title FROM pages WHERE key LIKE ?1 ESCAPE '\\'
			 ORDER BY key LIKE ?2 ESCAPE '\\' DESC, updated_at DESC LIMIT ?3`
		)
		.bind(`%${q}%`, `${q}%`, limit)
		.all<{ title: string }>();
	return results.map((r) => r.title);
}
