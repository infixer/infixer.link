import type { LinkCard } from '../unfurl.ts';
import { unfurl } from '../unfurl.ts';

type Row = LinkCard & { ok: number; fetched_at: number };

/** 取れなかった URL を取り直すまでの間 */
const RETRY_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
/** 1 回のリクエストで取りに行く数（Workers の無料プランのサブリクエスト 50・CPU 10ms に収める） */
export const MAX_FETCH = 6;

/** ?1: [{ url, title, description, image, site, ok }] の JSON、?2: 取った時刻（scripts/link-cards.ts も使う） */
export const UPSERT_CARDS = `INSERT INTO link_cards (url, title, description, image, site, ok, fetched_at)
	SELECT json_extract(j.value, '$.url'), json_extract(j.value, '$.title'),
	       json_extract(j.value, '$.description'), json_extract(j.value, '$.image'),
	       json_extract(j.value, '$.site'), json_extract(j.value, '$.ok'), CAST(?2 AS INTEGER)
	FROM json_each(?1) j WHERE true
	ON CONFLICT (url) DO UPDATE SET title = excluded.title, description = excluded.description,
	  image = excluded.image, site = excluded.site, ok = excluded.ok, fetched_at = excluded.fetched_at`;

const SELECT = `SELECT url, title, description, image, site, ok, fetched_at FROM link_cards
	WHERE url IN (SELECT value FROM json_each(?1))`;

async function select(db: D1Database, urls: string[]): Promise<Map<string, Row>> {
	if (urls.length === 0) return new Map();
	const { results } = await db.prepare(SELECT).bind(JSON.stringify(urls)).all<Row>();
	return new Map(results.map((r) => [r.url, r]));
}

const toCard = ({ url, title, description, image, site }: Row): LinkCard => ({
	url,
	title,
	description,
	image,
	site
});

/** 表示用：保存してあるカードだけを引く（取りに行かない） */
export async function getLinkCards(db: D1Database, urls: string[]): Promise<Map<string, LinkCard>> {
	const rows = await select(db, urls);
	return new Map([...rows].filter(([, r]) => r.ok === 1).map(([url, r]) => [url, toCard(r)]));
}

/**
 * 編集側：無いもの（と、前に取れずしばらく経ったもの）を取りに行って保存し、分かっているものを返す。
 * 取れなかったものは null（しばらくは取りに行かない）
 */
export async function ensureLinkCards(
	db: D1Database,
	urls: string[],
	now = Date.now()
): Promise<Map<string, LinkCard | null>> {
	const rows = await select(db, urls);
	const stale = urls
		.filter((u) => {
			const row = rows.get(u);
			return !row || (row.ok === 0 && now - row.fetched_at > RETRY_AFTER_MS);
		})
		.slice(0, MAX_FETCH);

	const fetched = await Promise.all(stale.map(async (url) => ({ url, card: await unfurl(url) })));
	if (fetched.length > 0) {
		const values = fetched.map(({ url, card }) => ({
			...(card ?? emptyCard(url)),
			ok: card ? 1 : 0
		}));
		await db.prepare(UPSERT_CARDS).bind(JSON.stringify(values), String(now)).run();
		for (const v of values) rows.set(v.url, { ...v, fetched_at: now });
	}

	// まだ取りに行っていないもの（1 回の上限を超えた分）は入れない。呼ぶ側はあとでもう一度聞く
	return new Map(
		urls.flatMap((url) => {
			const row = rows.get(url);
			return row ? [[url, row.ok === 1 ? toCard(row) : null] as const] : [];
		})
	);
}

function emptyCard(url: string): LinkCard {
	return { url, title: '', description: '', image: '', site: '' };
}
