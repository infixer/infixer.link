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
