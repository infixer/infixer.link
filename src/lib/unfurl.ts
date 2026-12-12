/**
 * リンクカードの中身（タイトル・説明・画像・サイト名）をページから取る。
 * Worker（編集側の API）と Node（scripts/link-cards.ts）の両方で使うので、fetch と文字列処理だけで書く。
 *
 * - 読むのは <head> まで（最大 256KB）。Workers の CPU 10ms に収めるため、正規表現で必要なタグだけ拾う
 * - X のポストは HTML に中身が無いので、syndication の JSON から作る
 * - YouTube・Spotify は公式の oEmbed から作る（HTML を続けて取りに行くと YouTube は機械からのアクセスとして止める）
 * - PDF はファイル名のカードにする
 */
import { fetchXPost, parseStatusUrl } from './x-post.ts';

export type LinkCard = {
	url: string;
	title: string;
	description: string;
	/** https の画像。無ければ空 */
	image: string;
	site: string;
};

export const CARD_USER_AGENT = 'Mozilla/5.0 (compatible; infixer.link/1.0; +https://infixer.link)';

const MAX_HEAD_BYTES = 256 * 1024;
const TIMEOUT_MS = 6000;
const MAX_TITLE = 200;
const MAX_DESCRIPTION = 300;

/** oEmbed を使うサイト */
const OEMBED: { hosts: RegExp; endpoint: string; site: string }[] = [
	{
		hosts: /^(?:(?:www|m|music)\.)?youtube\.com$|^youtu\.be$/,
		endpoint: 'https://www.youtube.com/oembed',
		site: 'YouTube'
	},
	{ hosts: /^open\.spotify\.com$/, endpoint: 'https://open.spotify.com/oembed', site: 'Spotify' }
];

async function unfurlOembed(
	url: string,
	provider: (typeof OEMBED)[number],
	fetcher: typeof fetch
): Promise<LinkCard | null> {
	try {
		const res = await fetcher(`${provider.endpoint}?url=${encodeURIComponent(url)}&format=json`, {
			headers: { 'user-agent': CARD_USER_AGENT, accept: 'application/json' },
			signal: AbortSignal.timeout(TIMEOUT_MS)
		});
		if (!res.ok) return null;
		const data = (await res.json()) as {
			title?: string;
			author_name?: string;
			thumbnail_url?: string;
		};
		if (!data.title) return null;
		return {
			url,
			title: clip(clean(data.title), MAX_TITLE),
			description: clean(data.author_name),
			image: httpsUrl(data.thumbnail_url ?? '', url),
			site: provider.site
		};
	} catch {
		return null;
	}
}

export async function unfurl(url: string, fetcher: typeof fetch = fetch): Promise<LinkCard | null> {
	let host = '';
	try {
		host = new URL(url).hostname;
	} catch {
		return null;
	}
	const provider = OEMBED.find((p) => p.hosts.test(host));
	if (provider) return unfurlOembed(url, provider, fetcher);
	if (parseStatusUrl(url)) {
		const post = await fetchXPost(url, fetcher);
		return post
			? {
					url,
					title: `${post.name} (@${post.handle})`,
					description: clip(post.text.replaceAll(/\s+/g, ' '), MAX_DESCRIPTION),
					image: post.images[0] ?? '',
					site: 'X'
				}
			: null;
	}

	let res: Response;
	try {
		res = await fetcher(url, {
			headers: { 'user-agent': CARD_USER_AGENT, accept: 'text/html,application/xhtml+xml' },
			redirect: 'follow',
			signal: AbortSignal.timeout(TIMEOUT_MS)
		});
	} catch {
		return null;
	}
	const type = res.headers.get('content-type') ?? '';
	if (res.ok && /application\/pdf/i.test(type)) {
		await res.body?.cancel();
		return pdfCard(url, host);
	}
	if (!res.ok || !res.body || !/html/i.test(type)) {
		await res.body?.cancel();
		return null;
	}
	const bytes = await readHead(res.body);
	const charset = /charset=["']?([\w-]+)/i.exec(type)?.[1] ?? sniffCharset(bytes) ?? 'utf-8';
	const meta = parseHead(decode(bytes, charset), res.url || url);
	return meta.title ? { url, ...meta } : null;
}

function pdfCard(url: string, host: string): LinkCard {
	const name = new URL(url).pathname.split('/').pop() ?? '';
	let title = name;
	try {
		title = decodeURIComponent(name);
	} catch {
		// そのまま
	}
	return {
		url,
		title: title || url,
		description: 'PDF',
		image: '',
		site: host.replace(/^www\./, '')
	};
}

/** </head> が来るか上限までだけ読んで、残りは捨てる */
async function readHead(body: ReadableStream<Uint8Array>): Promise<Uint8Array> {
	const reader = body.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	try {
		while (total < MAX_HEAD_BYTES) {
			const { done, value } = await reader.read();
			if (done) break;
			chunks.push(value);
			total += value.byteLength;
			if (latin1(value).search(/<\/head|<body/i) >= 0) break;
		}
	} finally {
		await reader.cancel().catch(() => {});
	}
	const bytes = new Uint8Array(Math.min(total, MAX_HEAD_BYTES));
	let offset = 0;
	for (const chunk of chunks) {
		const part = chunk.subarray(0, bytes.length - offset);
		bytes.set(part, offset);
		offset += part.length;
		if (offset >= bytes.length) break;
	}
	return bytes;
}

function latin1(bytes: Uint8Array): string {
	let s = '';
	for (let i = 0; i < bytes.length; i += 0x8000) {
		s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	}
	return s;
}

function sniffCharset(bytes: Uint8Array): string | null {
	return /<meta[^>]+charset=["']?([\w-]+)/i.exec(latin1(bytes.subarray(0, 4096)))?.[1] ?? null;
}

function decode(bytes: Uint8Array, charset: string): string {
	try {
		return new TextDecoder(charset).decode(bytes);
	} catch {
		return new TextDecoder().decode(bytes);
	}
}

const NAMED: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: ' ',
	hellip: '…',
	mdash: '—',
	ndash: '–',
	laquo: '«',
	raquo: '»',
	copy: '©'
};

function decodeEntities(text: string): string {
	return text.replaceAll(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, ref: string) => {
		if (ref[0] === '#') {
			const code =
				ref[1] === 'x' || ref[1] === 'X' ? parseInt(ref.slice(2), 16) : Number(ref.slice(1));
			return Number.isFinite(code) && code > 0 && code < 0x110000
				? String.fromCodePoint(code)
				: whole;
		}
		return NAMED[ref.toLowerCase()] ?? whole;
	});
}

function clean(text: string | undefined): string {
	return decodeEntities(text ?? '')
		.replaceAll(/\s+/g, ' ')
		.trim();
}

function clip(text: string, max: number): string {
	return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

const META_TAG = /<meta\b([^>]*)>/gi;
const ATTR = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;

/** <head> の中から OGP・Twitter カード・<title> を拾う（base は相対 URL の基準） */
export function parseHead(html: string, base: string): Omit<LinkCard, 'url'> {
	const end = html.search(/<\/head>/i);
	const head = end >= 0 ? html.slice(0, end) : html;
	const meta = new Map<string, string>();
	for (const tag of head.matchAll(META_TAG)) {
		const attrs = new Map<string, string>();
		for (const a of tag[1].matchAll(ATTR))
			attrs.set(a[1].toLowerCase(), a[2] ?? a[3] ?? a[4] ?? '');
		const name = (attrs.get('property') ?? attrs.get('name') ?? '').toLowerCase();
		const content = attrs.get('content');
		if (name && content !== undefined && !meta.has(name)) meta.set(name, content);
	}
	const pick = (...names: string[]) => names.map((n) => clean(meta.get(n))).find(Boolean) ?? '';
	const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1];

	const title = pick('og:title', 'twitter:title') || clean(titleTag);
	const description = pick('og:description', 'twitter:description', 'description');
	const imageRaw = pick(
		'og:image:secure_url',
		'og:image:url',
		'og:image',
		'twitter:image',
		'twitter:image:src'
	);
	let host = '';
	try {
		host = new URL(base).hostname.replace(/^www\./, '');
	} catch {
		// base が URL でないときはサイト名なし
	}
	return {
		title: clip(title, MAX_TITLE),
		description: clip(description, MAX_DESCRIPTION),
		image: httpsUrl(imageRaw, base),
		site: clip(pick('og:site_name', 'application-name') || host, 60)
	};
}

/** 画像の URL を絶対 URL にする。http は https にする（https のページから http の画像は読めない） */
function httpsUrl(src: string, base: string): string {
	if (!src) return '';
	try {
		const url = new URL(src, base);
		if (url.protocol === 'http:') url.protocol = 'https:';
		return url.protocol === 'https:' ? url.href : '';
	} catch {
		return '';
	}
}
