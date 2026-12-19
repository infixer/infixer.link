/**
 * X（Twitter）のポスト。
 * 本文には埋め込み（X の JS）ではなく、引用ブロックとして中身をそのまま残す（Cosense から移したものと同じ形）:
 *
 *   > [@handle](https://x.com/handle/status/123): 本文の 1 行目
 *   > 2 行目
 *   > ![](https://pbs.twimg.com/media/….jpg)
 *
 * 表示側（markup/syntax.ts）はこの形の引用を X のカードとして描く。
 * 中身は認証なしで読める JSON から取る。まず X の埋め込みウィジェットが使う syndication を試し、
 * 取れなければ（2026-12 からサーバーからの問い合わせには 403 を返す）FxTwitter、VxTwitter の順に試す。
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

function postUrl(handle: string, id: string): string {
	return `https://x.com/${handle}/status/${id}`;
}

/** 画像の URL を引用ブロックの形にそろえる（pbs.twimg.com の ?name=orig などは外す） */
function imageUrl(src: string): string {
	try {
		const url = new URL(src);
		return url.hostname === 'pbs.twimg.com' ? url.origin + url.pathname : src;
	} catch {
		return src;
	}
}

type Media = { type?: string; url?: string; thumbnail_url?: string | null };

/** 写真はそのもの、動画・GIF はサムネイル（photo は写真の type の名前。サービスごとに違う） */
function mediaImages(media: Media[], photo: string): string[] {
	return media.flatMap((m) => {
		const src = m.type === photo ? m.url : m.thumbnail_url;
		return src ? [imageUrl(src)] : [];
	});
}

/** unix 秒 → ISO 8601（無ければ空） */
function fromEpoch(seconds: unknown): string {
	return typeof seconds === 'number' && Number.isFinite(seconds)
		? new Date(seconds * 1000).toISOString()
		: '';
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
export function fromSyndication(json: unknown): XPost | null {
	const data = json as Syndication;
	const handle = data.user?.screen_name;
	if (!data.id_str || !handle || typeof data.text !== 'string') return null;
	let text = data.text;
	for (const u of data.entities?.urls ?? []) text = text.replaceAll(u.url, u.expanded_url);
	for (const m of data.entities?.media ?? []) text = text.replaceAll(m.url, '');
	text = text.replaceAll(/&(amp|lt|gt|quot|#39);/g, (_, name: string) => ENTITIES[name]).trim();
	return {
		url: postUrl(handle, data.id_str),
		handle,
		name: data.user?.name ?? handle,
		text,
		images: (data.mediaDetails ?? []).flatMap((m) =>
			m.media_url_https ? [imageUrl(m.media_url_https)] : []
		),
		created: data.created_at ?? ''
	};
}

type FxTwitter = {
	status?: {
		id?: string;
		text?: string;
		created_timestamp?: number;
		author?: { screen_name?: string; name?: string };
		media?: { all?: Media[] | null } | null;
	} | null;
};

/**
 * FxTwitter（api.fxtwitter.com/2/status/:id）の JSON をポストにする。
 * 本文の t.co は元の URL に戻してあり、画像の t.co は消してある。&amp; なども戻してある。
 * 消された・鍵のポストは status が null か tombstone（本文も投稿者も無い）なので null
 */
export function fromFxTwitter(json: unknown): XPost | null {
	const status = (json as FxTwitter | null)?.status;
	const handle = status?.author?.screen_name;
	if (!status?.id || !handle || typeof status.text !== 'string') return null;
	return {
		url: postUrl(handle, status.id),
		handle,
		name: status.author?.name || handle,
		text: status.text.trim(),
		images: mediaImages(status.media?.all ?? [], 'photo'),
		created: fromEpoch(status.created_timestamp)
	};
}

type VxTwitter = {
	tweetID?: string;
	text?: string;
	date_epoch?: number;
	user_screen_name?: string;
	user_name?: string;
	media_extended?: Media[] | null;
};

/** VxTwitter（api.vxtwitter.com/Twitter/status/:id）の JSON をポストにする。本文の扱いは FxTwitter と同じ */
export function fromVxTwitter(json: unknown): XPost | null {
	const data = json as VxTwitter | null;
	const handle = data?.user_screen_name;
	if (!data?.tweetID || !handle || typeof data.text !== 'string') return null;
	return {
		url: postUrl(handle, data.tweetID),
		handle,
		name: data.user_name || handle,
		text: data.text.trim(),
		images: mediaImages(data.media_extended ?? [], 'image'),
		created: fromEpoch(data.date_epoch)
	};
}

type Source = { url: (id: string) => string; parse: (json: unknown) => XPost | null };

/** 取りに行く先。上から順に試し、最初に取れたものを使う */
const SOURCES: Source[] = [
	{ url: syndicationUrl, parse: fromSyndication },
	{ url: (id) => `https://api.fxtwitter.com/2/status/${id}`, parse: fromFxTwitter },
	// 見つからないときも 200 で HTML を返す（JSON として読めないので null になる）
	{ url: (id) => `https://api.vxtwitter.com/Twitter/status/${id}`, parse: fromVxTwitter }
];

/** 1 か所あたりの待ち時間（3 か所とも待っても 12 秒） */
const TIMEOUT_MS = 4000;

export async function fetchXPost(
	url: string,
	fetcher: typeof fetch = fetch
): Promise<XPost | null> {
	const status = parseStatusUrl(url);
	if (!status) return null;
	for (const source of SOURCES) {
		const post = await fetchFrom(source, status.id, fetcher);
		if (post) return post;
	}
	return null;
}

async function fetchFrom(source: Source, id: string, fetcher: typeof fetch): Promise<XPost | null> {
	try {
		const res = await fetcher(source.url(id), {
			headers: { 'user-agent': CARD_USER_AGENT, accept: 'application/json' },
			signal: AbortSignal.timeout(TIMEOUT_MS)
		});
		if (!res.ok) {
			await res.body?.cancel();
			return null;
		}
		return source.parse(await res.json());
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
