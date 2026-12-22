/** 公開ホストの RSS。新しく作ったページだけを載せる（更新しただけのページは載せない） */
import { FEED_PATH, SITE_DESCRIPTION, SITE_NAME } from '../config.ts';
import { summarize } from '../markup/summary.ts';
import { isUntitled, titleToPath } from '../title.ts';
import { rssDate } from './date.ts';
import { listNewPages, type NewPageRow } from './db.ts';

const FEED_ITEMS = 30;

/** 作ってから載せるまでの間。ページは書きはじめたときに作られるので、書きかけの名前や本文を配らないように待つ */
const SETTLE_MS = 60 * 60 * 1000;

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** XML に入れる文字。制御文字は XML に書けず、1 つでも混ざるとフィード全体が読めなくなるので空白にする */
function xml(text: string): string {
	return text.replace(/[\p{Cc}\uFFFE\uFFFF]/gu, ' ').replace(/[&<>"]/g, (c) => ENTITIES[c]);
}

export async function loadFeed(db: D1Database, origin: string): Promise<string> {
	const rows = await listNewPages(db, { until: Date.now() - SETTLE_MS, limit: FEED_ITEMS });
	return renderFeed(rows, origin);
}

export function renderFeed(rows: NewPageRow[], origin: string): string {
	// 仮の名前（無題 …）のページは、名前が付いたら載る
	const items = rows.filter((row) => !isUntitled(row.title)).map((row) => renderItem(row, origin));
	return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>${xml(SITE_NAME)}</title>
<link>${xml(origin)}/</link>
<description>${xml(SITE_DESCRIPTION)}</description>
<language>ja</language>
<atom:link href="${xml(origin + FEED_PATH)}" rel="self" type="application/rss+xml"/>
${items.join('\n')}
</channel>
</rss>
`;
}

function renderItem(row: NewPageRow, origin: string): string {
	const { text } = summarize(row.head);
	return `<item>
<title>${xml(row.title)}</title>
<link>${xml(origin + titleToPath(row.title))}</link>
<guid isPermaLink="false">${itemId(row)}</guid>
<pubDate>${rssDate(row.created_at)}</pubDate>${text ? `\n<description>${xml(text)}</description>` : ''}
</item>`;
}

/**
 * リーダーが既読を見分ける ID。URL にすると、名前を変えたときに新しいページとしてもう一度出てしまう。
 * 最後のページを消すと次のページが同じ id になる（AUTOINCREMENT ではない）ので、作った時刻も入れる
 */
function itemId(row: NewPageRow): string {
	return `tag:infixer.link,2026:page/${row.id}-${row.created_at}`;
}
