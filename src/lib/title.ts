/** 表示用タイトルの正規化（前後空白除去・連続空白を1つに） */
export function normalizeTitle(input: string): string {
	return input.normalize('NFC').trim().replace(/\s+/g, ' ');
}

/**
 * 一意性とリンク照合に使うキー。
 * Cosense と同じく大文字小文字を区別せず、空白と `_` を同一視する。
 */
export function titleKey(title: string): string {
	return normalizeTitle(title).replace(/_/g, ' ').replace(/ +/g, ' ').toLowerCase();
}

/** タイトル → URL パス。空白は `_`、`/` はパス区切りのまま残す（日付ページを /2026/12/11 にするため） */
export function titleToPath(title: string): string {
	return (
		'/' +
		normalizeTitle(title)
			.split('/')
			.map((seg) => encodeURIComponent(seg.replace(/ /g, '_')))
			.join('/')
	);
}

/** URL パス（デコード済みの rest パラメータ）→ タイトル */
export function pathToTitle(rest: string): string {
	return normalizeTitle(rest.replace(/_/g, ' '));
}

// ---- 被リンクから、リンク元の「リンクしている箇所」へ飛ぶ ----

const ANCHOR_PREFIX = 'ref-';

/** 本文中で、key のページへの最初のリンクに付ける id。キーの空白は `_` にする（id に空白は使えない） */
export function linkAnchor(key: string): string {
	return ANCHOR_PREFIX + key.replace(/ /g, '_');
}

/** fromTitle のページの、toKey のページへリンクしている箇所の URL（被リンク・2-hop のカードの飛び先） */
export function linkHref(fromTitle: string, toKey: string): string {
	return `${titleToPath(fromTitle)}#${encodeURIComponent(linkAnchor(toKey))}`;
}

/** URL のハッシュ（#ref-…）→ リンク先のキー。linkAnchor の形でなければ null */
export function anchorKey(hash: string): string | null {
	let id: string;
	try {
		id = decodeURIComponent(hash.replace(/^#/, ''));
	} catch {
		return null;
	}
	if (!id.startsWith(ANCHOR_PREFIX)) return null;
	const key = id.slice(ANCHOR_PREFIX.length).replace(/_/g, ' ');
	return key.trim() ? key : null;
}

// ---- 名前を付ける・変えるとき ----

/**
 * URL の先頭がこれだと画面用のルートとぶつかる。
 * private は手元の vault で公開しないメモを置くフォルダ（docs/local-sync.md）なので、公開側のページには使わせない
 */
const RESERVED_FIRST_SEGMENTS = new Set([
	'calendar',
	'og',
	'files',
	'api',
	'__edit',
	'_app',
	'private'
]);
const RESERVED_TITLES = new Set(['search', '_speculation.json']);

/** タイトルとして使えないときは理由を返す */
export function titleProblem(input: string): string | null {
	const title = normalizeTitle(input);
	if (!title) return 'タイトルが空です';
	if (title.length > 200) return 'タイトルが長すぎます（200 文字まで）';
	if (/[[\]|]/.test(title)) return '[ ] | はタイトルに使えません';
	const segments = title.split('/');
	if (segments.some((s) => s.trim() === '')) return '/ の前後には文字が必要です';
	const first = segments[0].toLowerCase();
	if (RESERVED_FIRST_SEGMENTS.has(first) || RESERVED_TITLES.has(title.toLowerCase())) {
		return `「${segments[0]}」で始まるタイトルは使えません`;
	}
	return null;
}

/** タイトルなしで作ったページの仮の名前（無題 2026-12-11 20:30） */
export const UNTITLED_PREFIX = '無題 ';
const UNTITLED_RE = /^無題 \d{4}-\d{2}-\d{2} \d{2}:\d{2}( \(\d+\))?$/;

export function isUntitled(title: string): boolean {
	return UNTITLED_RE.test(title);
}
