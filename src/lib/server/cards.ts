import type { Card, SearchResult } from '../cards.ts';
import { summarize } from '../markup/summary.ts';
import type { CardRow, SearchRow } from './db.ts';
import { formatDate } from './date.ts';
import { mediaUrl } from './media.ts';

export function toCard(row: CardRow): Card {
	const { text, image } = summarize(row.head);
	return {
		title: row.title,
		excerpt: text,
		image: image && mediaUrl(image),
		date: formatDate(row.updated_at)
	};
}

export function toSearchResult(row: SearchRow): SearchResult {
	const snippet = row.snippet.replace(/\s+/g, ' ').trim();
	return {
		title: row.title,
		date: formatDate(row.updated_at),
		snippet: row.cut ? `…${snippet}` : snippet,
		titleHit: row.title_hit === 1
	};
}
