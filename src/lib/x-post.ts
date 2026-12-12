/**
 * X（Twitter）のポスト。
 * 本文には埋め込み（X の JS）ではなく、引用ブロックとして中身をそのまま残す（Cosense から移したものと同じ形）:
 *
 *   > [@handle](https://x.com/handle/status/123): 本文の 1 行目
 *   > 2 行目
 *   > ![](https://pbs.twimg.com/media/….jpg)
 *
 * 表示側（markup/syntax.ts）はこの形の引用を X のカードとして描く。
 * 中身は X の埋め込みウィジェットが使う syndication の JSON から取る（認証なしで読める）。
 */

import { CARD_USER_AGENT } from './config.ts';

export type XPost = {
	url: string;
	handle: string;
	name: string;
	text: string;
	images: string[];
	/** ISO 8601 */
	created: string;
};

/** ポストの URL（x.com / twitter.com、/photo/1 などが後ろに付いてもよい） */
const STATUS_URL =
	/^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})\/status(?:es)?\/(\d{1,25})(?:[/?#]\S*)?$/;

export function parseStatusUrl(url: string): { handle: string; id: string } | null {
	const m = STATUS_URL.exec(url.trim());
	return m ? { handle: m[1], id: m[2] } : null;
}

/** 引用ブロックの 1 行目の印（[@handle](ポストの URL):） */
export const POST_HEADER =
	/^\[@([A-Za-z0-9_]{1,15})\]\((https:\/\/(?:x|twitter)\.com\/[A-Za-z0-9_]{1,15}\/status\/\d+)\):/;

/** syndication の token（react-tweet と同じ計算。ID から決まる） */
function syndicationToken(id: string): string {
	return ((Number(id) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, '');
}

export function syndicationUrl(id: string): string {
	return `https://cdn.syndication.twimg.com/tweet-result?id=${id}&token=${syndicationToken(id)}&lang=ja`;
}

type Syndication = {
	id_str?: string;
	text?: string;
	created_at?: string;
	user?: { screen_name?: string; name?: string };
	entities?: {
		urls?: { url: string; expanded_url: string }[];
		media?: { url: string }[];
	};
	mediaDetails?: { media_url_https?: string }[];
};

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" };

/** syndication の JSON をポストにする（t.co を元の URL に戻し、画像の t.co は消す） */
export function toXPost(json: unknown): XPost | null {
	const data = json as Syndication;
	const handle = data.user?.screen_name;
	if (!data.id_str || !handle || typeof data.text !== 'string') return null;
	let text = data.text;
	for (const u of data.entities?.urls ?? []) text = text.replaceAll(u.url, u.expanded_url);
	for (const m of data.entities?.media ?? []) text = text.replaceAll(m.url, '');
	text = text.replaceAll(/&(amp|lt|gt|quot|#39);/g, (_, name: string) => ENTITIES[name]).trim();
	return {
		url: `https://x.com/${handle}/status/${data.id_str}`,
		handle,
		name: data.user?.name ?? handle,
		text,
		images: (data.mediaDetails ?? []).flatMap((m) =>
			m.media_url_https ? [m.media_url_https] : []
		),
		created: data.created_at ?? ''
	};
}

export async function fetchXPost(
	url: string,
	fetcher: typeof fetch = fetch
): Promise<XPost | null> {
	const status = parseStatusUrl(url);
	if (!status) return null;
	try {
		const res = await fetcher(syndicationUrl(status.id), {
			headers: { 'user-agent': CARD_USER_AGENT, accept: 'application/json' },
			signal: AbortSignal.timeout(6000)
		});
		if (!res.ok) return null;
		return toXPost(await res.json());
	} catch {
		return null;
	}
}

const URL_IN_TEXT = /https?:\/\/[^\s<>"'`]+/g;

/** 本文の記法として読まれないように（URL の中はそのまま） */
function escapeText(text: string): string {
	let out = '';
	let last = 0;
	for (const m of text.matchAll(URL_IN_TEXT)) {
		out += escapePlain(text.slice(last, m.index)) + m[0];
		last = m.index + m[0].length;
	}
	return out + escapePlain(text.slice(last));
}

function escapePlain(text: string): string {
	return (
		text
			.replaceAll(/[\\`*_[\]<~|]/g, '\\$&')
			// #タグ にしない（行頭か空白の直後の #）
			.replaceAll(/(^|\s)#/g, '$1\\#')
	);
}

/**
 * ポストを引用ブロックの Markdown にする。
 * prefix はリストの中に置くときの行頭（"- " など）。2 行目以降は同じ幅だけ字下げする
 */
export function xPostMarkdown(post: XPost, prefix = ''): string {
	const indent = ' '.repeat(prefix.length);
	const lines = escapeText(post.text).split(/\r?\n/);
	const body = [
		`[@${post.handle}](${post.url}): ${lines[0] ?? ''}`.trimEnd(),
		...lines.slice(1),
		...post.images.map((src) => `![](${src})`)
	];
	return body
		.map((line, i) => `${i === 0 ? prefix : indent}${line ? `> ${line}` : '>'}`)
		.join('\n');
}
