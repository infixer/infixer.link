import { extractLinks } from '../markup/index.ts';
import { firstImage, HEAD_CHARS } from '../markup/summary.ts';
import { renameLinks } from '../markup/rename.ts';
import { normalizeTitle, titleKey } from '../title.ts';

export type PageRow = {
	id: number;
	key: string;
	title: string;
	body: string;
	rev: string;
	created_at: number;
	updated_at: number;
	/** 本文の最初の画像（NULL はまだ求めていない、'' は画像なし） */
	image: string | null;
};

/** カード表示用の行（head は本文の冒頭、image は pages.image。要約は cards.ts で作る） */
export type CardRow = { title: string; updated_at: number; head: string; image: string | null };

export type TwoHopRows = {
	/** ほかのページからも張られているリンク先なので、いつも行き先がある（reachable） */
	via: { title: string };
	pages: CardRow[];
};

export type PageView = {
	page: PageRow | null;
	/**
	 * このページからのリンク先のうち、行き先があるもののキー。
	 * ページがある、またはほかのページからも張られている（開けば関連ページが並ぶ）もの。
	 * どちらでもない、このページからしか張られていないリンクだけ色を変える
	 */
	reachable: Set<string>;
	backlinks: CardRow[];
	twoHop: TwoHopRows[];
	/** 日付ページのとき、実在する前後の日付ページ */
	prevDaily: string | null;
	nextDaily: string | null;
	/** 日付ページのとき、前の年の同じ日のページ（「n年前の今日」。新しい順） */
	pastDays: (CardRow & { key: string })[];
};

const DAILY_GLOB = '[0-9][0-9][0-9][0-9]/[0-9][0-9]/[0-9][0-9]';
/** 2-hop は 1 グループ 20 件・合わせて 400 行まで（Workers 無料プランの CPU 10ms に収めるため） */
const TWO_HOP_PER_GROUP = 20;
const TWO_HOP_ROWS = 400;
/** カードに要るもの（本文の冒頭と、最初の画像） */
const HEAD = (alias: string) =>
	`substr(${alias}body, 1, ${HEAD_CHARS}) AS head, ${alias}image AS image`;

/**
 * ページ表示に必要なものを 1 往復で取る。
 * pastKeys: 日付ページのとき、前の年の同じ日のキー（「n年前の今日」。キーの一致で引くので索引だけで済む）
 */
export async function getPageView(
	db: D1Database,
	key: string,
	daily: boolean,
	pastKeys: string[] = []
): Promise<PageView> {
	const pageId = '(SELECT id FROM pages WHERE key = ?1)';
	const statements = [
		db.prepare('SELECT * FROM pages WHERE key = ?1').bind(key),
		// 行き先のあるリンク先。ほかのページからのリンクは links_to_key の索引で 1 件見つけたら止まる
		db
			.prepare(
				`SELECT l.to_key AS key FROM links l
				 WHERE l.from_id = ${pageId}
				   AND (EXISTS (SELECT 1 FROM pages p WHERE p.key = l.to_key)
				        OR EXISTS (SELECT 1 FROM links o WHERE o.to_key = l.to_key AND o.from_id != l.from_id))`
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
				        p.title, p.updated_at, ${HEAD('p.')}
				 FROM links l1
				 JOIN links l2 ON l2.to_key = l1.to_key AND l2.from_id != l1.from_id
				 JOIN pages p ON p.id = l2.from_id
				 LEFT JOIN pages v ON v.key = l1.to_key
				 WHERE l1.from_id = ${pageId} AND p.key != ?1
				 ORDER BY p.updated_at DESC LIMIT ${TWO_HOP_ROWS}`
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
			// ':' は '9' の次の文字。上限がないと、次の日付ページがないときに残りの全ページを読む（D1 は読んだ行数で数える）
			db
				.prepare(
					`SELECT title FROM pages
					 WHERE key > ?1 AND key < ':' AND key GLOB '${DAILY_GLOB}' ORDER BY key ASC LIMIT 1`
				)
				.bind(key),
			db
				.prepare(
					`SELECT key, title, updated_at, ${HEAD('')} FROM pages
					 WHERE key IN (SELECT value FROM json_each(?1)) ORDER BY key DESC`
				)
				.bind(JSON.stringify(pastKeys))
		);
	}

	const [pageRes, reachableRes, backRes, twoHopRes, prevRes, nextRes, pastRes] =
		await db.batch(statements);

	const groups = new Map<string, TwoHopRows>();
	for (const row of twoHopRes.results as (CardRow & {
		via_key: string;
		via_title: string;
	})[]) {
		let group = groups.get(row.via_key);
		if (!group) {
			group = { via: { title: row.via_title }, pages: [] };
			groups.set(row.via_key, group);
		}
		if (group.pages.length < TWO_HOP_PER_GROUP) {
			group.pages.push({
				title: row.title,
				updated_at: row.updated_at,
				head: row.head,
				image: row.image
			});
		}
	}

	return {
		page: (pageRes.results[0] as PageRow | undefined) ?? null,
		reachable: new Set((reachableRes.results as { key: string }[]).map((r) => r.key)),
		backlinks: backRes.results as CardRow[],
		twoHop: [...groups.values()],
		prevDaily: (prevRes?.results[0] as { title: string } | undefined)?.title ?? null,
		nextDaily: (nextRes?.results[0] as { title: string } | undefined)?.title ?? null,
		pastDays: (pastRes?.results ?? []) as (CardRow & { key: string })[]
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
				`INSERT INTO pages (key, title, body, rev, created_at, updated_at, image)
				 VALUES (?1, ?2, ?3, ?4, ?5, ?5, ?7)
				 ON CONFLICT (key) DO UPDATE SET
				   body = excluded.body, rev = excluded.rev, updated_at = excluded.updated_at,
				   image = excluded.image
				 WHERE pages.rev = ?6`
			)
			.bind(
				key,
				title,
				input.body,
				rev,
				Date.now(),
				input.baseRev ?? '',
				firstImage(input.body) ?? ''
			),
		...replaceLinks(db, key, rev, input.body)
	]);
	if (upsert.meta.changes === 1) return { ok: true, rev };
	return { ok: false, current: await getSource(db, key) };
}

/**
 * ページを消す（編集側の一覧のカードから）。本文を空にして保存したときと同じく、リンクも消える。
 * 楽観ロックはしない（ほかのタブで開いていても、そのタブの次の保存はページを作り直すので、書いた内容は失われない）。
 * 消したら true、もう無かったら false
 */
export async function deletePage(db: D1Database, key: string): Promise<boolean> {
	const [, del] = await db.batch([
		db.prepare('DELETE FROM links WHERE from_id = (SELECT id FROM pages WHERE key = ?1)').bind(key),
		db.prepare('DELETE FROM pages WHERE key = ?1').bind(key)
	]);
	return del.meta.changes === 1;
}

/** 末尾に追記する（ショートカットなどの入口用）。ページがなければ作る */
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
	// 直後に別の保存が割り込んでいたら、そちらがリンクと画像を更新済み
	if (body !== undefined) {
		await db.batch([
			db
				.prepare('UPDATE pages SET image = ?3 WHERE key = ?1 AND rev = ?2')
				.bind(key, rev, firstImage(body) ?? ''),
			...replaceLinks(db, key, rev, body)
		]);
	}
	return { rev };
}

/**
 * links の張り替え。rev が一致するとき（＝この保存が反映されたとき）だけ効く。
 * 変わったリンクだけを消す・足す（自動保存のたびに全部を書き直すと、D1 の書き込み行数が増えるため）
 */
function replaceLinks(db: D1Database, key: string, rev: string, body: string) {
	const links = extractLinks(body).filter((l) => l.key !== key);
	const json = JSON.stringify(links);
	const page = '(SELECT id FROM pages WHERE key = ?1 AND rev = ?2)';
	return [
		db
			.prepare(
				`DELETE FROM links WHERE from_id = ${page}
				 AND to_key NOT IN (SELECT json_extract(value, '$.key') FROM json_each(?3))`
			)
			.bind(key, rev, json),
		db
			.prepare(
				`INSERT INTO links (from_id, to_key, to_title)
				 SELECT p.id, json_extract(j.value, '$.key'), json_extract(j.value, '$.title')
				 FROM pages p, json_each(?3) j
				 WHERE p.key = ?1 AND p.rev = ?2
				 ON CONFLICT (from_id, to_key) DO UPDATE SET to_title = excluded.to_title
				 WHERE links.to_title != excluded.to_title`
			)
			.bind(key, rev, json)
	];
}

/** base がまだ使われていなければ base、使われていれば base (2), base (3), … のうち空いているもの */
export async function freeTitle(db: D1Database, base: string): Promise<string> {
	const key = titleKey(base);
	const { results } = await db
		.prepare('SELECT key FROM pages WHERE key = ?1 OR key GLOB ?2')
		.bind(key, `${key.replace(/[*?[\]]/g, '[$&]')} ([0-9]*)`)
		.all<{ key: string }>();
	const taken = new Set(results.map((r) => r.key));
	if (!taken.has(key)) return base;
	for (let n = 2; ; n++) {
		if (!taken.has(`${key} (${n})`)) return `${base} (${n})`;
	}
}

export type RenameResult =
	| { ok: true; title: string; rewritten: number }
	| { ok: false; reason: 'exists' | 'conflict' };

/** D1 の 1 つの値の上限（2MB）に収まるよう、書き換えた本文をこの大きさごとにまとめて送る */
const REWRITE_CHUNK_CHARS = 400_000;

/**
 * ページの名前を変え、ほかのページのリンク（[[旧名]] / #旧名）も新しい名前に書き換える。
 * まだ無いページ（未作成リンクの先など）でも、リンクだけは書き換える。
 * 名前を変えたページ自身の rev は変えない（開いているエディタがそのまま保存を続けられるように）。
 * 自分自身へのリンクは、エディタの側で書き換えて保存する。
 * 文の数を参照の数によらず一定にする（D1 の 1 回あたりのクエリ数の上限に当たらないように）。
 */
export async function renamePage(
	db: D1Database,
	input: { from: string; to: string }
): Promise<RenameResult> {
	const to = normalizeTitle(input.to);
	const fromKey = titleKey(input.from);
	const toKey = titleKey(to);

	const [srcRes, dstRes, refRes] = await db.batch([
		db.prepare('SELECT id, rev FROM pages WHERE key = ?1').bind(fromKey),
		db.prepare('SELECT id FROM pages WHERE key = ?1').bind(toKey),
		db
			.prepare(
				`SELECT p.id, p.body, p.rev FROM links l JOIN pages p ON p.id = l.from_id
				 WHERE l.to_key = ?1`
			)
			.bind(fromKey)
	]);
	const src = srcRes.results[0] as { id: number; rev: string } | undefined;
	const dst = dstRes.results[0] as { id: number } | undefined;
	if (dst && dst.id !== src?.id) return { ok: false, reason: 'exists' };

	const refs = (refRes.results as { id: number; body: string; rev: string }[])
		.filter((ref) => ref.id !== src?.id)
		.map((ref) => ({
			id: ref.id,
			base: ref.rev,
			body: renameLinks(ref.body, fromKey, to),
			old: ref.body
		}))
		.filter((ref) => ref.body !== ref.old)
		.map(({ id, base, body }) => ({ id, base, body, rev: crypto.randomUUID() }));

	const statements: D1PreparedStatement[] = [];
	if (src) {
		statements.push(
			db
				.prepare(
					'UPDATE pages SET key = ?2, title = ?3, updated_at = ?4 WHERE id = ?1 AND rev = ?5'
				)
				.bind(src.id, toKey, to, Date.now(), src.rev)
		);
	}
	if (refs.length > 0) {
		// 名前を変えるページが読んだときのまま（＝上の UPDATE が効いた）ときだけ書き換える
		const guard = `(?2 IS NULL OR EXISTS (SELECT 1 FROM pages s WHERE s.id = ?2 AND s.key = ?3 AND s.title = ?4))`;
		for (const chunk of chunkBySize(refs, (ref) => ref.body.length, REWRITE_CHUNK_CHARS)) {
			statements.push(
				db
					.prepare(
						`UPDATE pages SET body = u.body, rev = u.rev
						 FROM (SELECT json_extract(j.value, '$.id') AS id, json_extract(j.value, '$.base') AS base,
						              json_extract(j.value, '$.body') AS body, json_extract(j.value, '$.rev') AS rev
						       FROM json_each(?1) j) AS u
						 WHERE pages.id = u.id AND pages.rev = u.base AND ${guard}`
					)
					.bind(JSON.stringify(chunk), src?.id ?? null, toKey, to)
			);
		}
		// 書き換えが効いたページ（rev が新しくなったもの）のリンクだけ付け替える
		const updated = `(SELECT p.id FROM pages p, json_each(?4) j
		                  WHERE p.id = json_extract(j.value, '$[0]') AND p.rev = json_extract(j.value, '$[1]'))`;
		const pairs = JSON.stringify(refs.map((ref) => [ref.id, ref.rev]));
		statements.push(
			db
				.prepare(
					`UPDATE OR IGNORE links SET to_key = ?2, to_title = ?3
					 WHERE to_key = ?1 AND from_id IN ${updated}`
				)
				.bind(fromKey, toKey, to, pairs)
		);
		if (fromKey !== toKey) {
			// 新旧の両方にリンクしていたページは上の UPDATE が無視されるので、古い方を消す
			statements.push(
				db
					.prepare(
						`DELETE FROM links WHERE to_key = ?1 AND from_id IN ${updated.replaceAll('?4', '?2')}`
					)
					.bind(fromKey, pairs)
			);
		}
	}
	if (statements.length === 0) return { ok: true, title: to, rewritten: 0 };

	const [first] = await db.batch(statements);
	if (src && first.meta.changes !== 1) return { ok: false, reason: 'conflict' };
	return { ok: true, title: to, rewritten: refs.length };
}

function chunkBySize<T>(items: T[], size: (item: T) => number, max: number): T[][] {
	const chunks: T[][] = [];
	let current: T[] = [];
	let total = 0;
	for (const item of items) {
		if (current.length > 0 && total + size(item) > max) {
			chunks.push(current);
			current = [];
			total = 0;
		}
		current.push(item);
		total += size(item);
	}
	if (current.length > 0) chunks.push(current);
	return chunks;
}

export type SyncRow = Pick<PageRow, 'id' | 'title' | 'body' | 'rev' | 'updated_at'>;

/** 手元の vault へ書き出す用。全ページを id の順に limit 件ずつ */
export async function listPagesAfter(
	db: D1Database,
	after: number,
	limit: number
): Promise<SyncRow[]> {
	const { results } = await db
		.prepare(
			'SELECT id, title, body, rev, updated_at FROM pages WHERE id > ?1 ORDER BY id LIMIT ?2'
		)
		.bind(after, limit)
		.all<SyncRow>();
	return results;
}

export async function getSource(
	db: D1Database,
	key: string
): Promise<{ title: string; body: string; rev: string } | null> {
	return db.prepare('SELECT title, body, rev FROM pages WHERE key = ?1').bind(key).first();
}

/**
 * トップのカード。ピン留めしたものはピンした順に先頭（1 ページ目だけ）、残りは更新が新しい順。
 * 残りは 1 件多く取って次のページがあるかを知る。1 往復で取る
 */
export async function listCards(
	db: D1Database,
	{ limit, offset }: { limit: number; offset: number }
): Promise<{ pinned: CardRow[]; rows: CardRow[]; hasMore: boolean }> {
	const rest = db
		.prepare(
			`SELECT title, updated_at, ${HEAD('')} FROM pages WHERE pinned_at IS NULL
			 ORDER BY updated_at DESC LIMIT ?1 OFFSET ?2`
		)
		.bind(limit + 1, offset);
	if (offset > 0) {
		const { results } = await rest.all<CardRow>();
		return { pinned: [], rows: results.slice(0, limit), hasMore: results.length > limit };
	}
	const [pinnedRes, restRes] = await db.batch<CardRow>([
		db.prepare(
			`SELECT title, updated_at, ${HEAD('')} FROM pages WHERE pinned_at IS NOT NULL
			 ORDER BY pinned_at, id`
		),
		rest
	]);
	return {
		pinned: pinnedRes.results,
		rows: restRes.results.slice(0, limit),
		hasMore: restRes.results.length > limit
	};
}

export type NewPageRow = Pick<PageRow, 'id' | 'title' | 'created_at'> & { head: string };

/**
 * 新しく作ったページを、作った順の新しいほうから（RSS 用）。日付ページは除く。
 * created_at は保存しても名前を変えても変わらないので、更新しただけのページは上がってこない。
 * until: この時刻（unix ms）までに作ったものだけ
 */
export async function listNewPages(
	db: D1Database,
	{ until, limit }: { until: number; limit: number }
): Promise<NewPageRow[]> {
	const { results } = await db
		.prepare(
			`SELECT id, title, created_at, substr(body, 1, ${HEAD_CHARS}) AS head FROM pages
			 WHERE created_at <= ?1 AND key NOT GLOB '${DAILY_GLOB}'
			 ORDER BY created_at DESC, id DESC LIMIT ?2`
		)
		.bind(until, limit)
		.all<NewPageRow>();
	return results;
}

/**
 * ピン留めする・外す。もうピン留めしているページをもう一度ピン留めしても順番は変わらない。
 * 本文は変えないので、更新日時と rev はそのまま。ページがなければ false
 */
export async function setPinned(db: D1Database, key: string, pinned: boolean): Promise<boolean> {
	const result = await db
		.prepare(
			`UPDATE pages SET pinned_at = CASE WHEN ?2 THEN coalesce(pinned_at, ?3) ELSE NULL END
			 WHERE key = ?1`
		)
		.bind(key, pinned ? 1 : 0, Date.now())
		.run();
	return result.meta.changes > 0;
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
