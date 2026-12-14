/**
 * カード用の要約（冒頭のテキストと最初の画像）。
 * 記法を知っているのは markup/ だけ、という約束はそのままに、
 * クライアントでも使えるよう markdown-it には依存しない（正規表現で記号を剥がすだけ）。
 */
export type Summary = { text: string; image: string | null };

/**
 * カードの要約に使う本文の冒頭の文字数（D1 からは substr でこれだけ取る）。
 * 画像は pages.image（firstImage で保存のたびに作る）を使い、まだ無いページだけ冒頭から探す
 */
export const HEAD_CHARS = 600;

/** アイコン（![名前.icon](…)）。画像としては数えない */
const ICON_MD = /!\[[^\]\n]*\.icon\]\([^)\n]*\)/g;
/** 画像（外部の https と、R2 に置いた /files/ のもの） */
const IMAGE_MD = /!\[[^\]\n]*\]\((https:\/\/[^\s)]+|\/files\/[^\s)]+)\)/;
/** 本文に直に書いた画像の URL */
const IMAGE_URL =
	/https:\/\/[^\s<>()[\]]+?\.(?:png|jpe?g|gif|webp|avif)(?:\?[^\s<>()[\]]*)?(?=$|[\s<>()[\]])/im;

/**
 * 本文のいちばん最初の画像（カードのサムネと OGP の画像）。アイコンは除く。
 * リンクカード（URL だけの行）に出るリンク先の画像は、本文の画像ではないので数えない
 */
export function firstImage(source: string): string | null {
	const text = source.replace(ICON_MD, '');
	const md = IMAGE_MD.exec(text);
	const url = IMAGE_URL.exec(text);
	if (md && (!url || md.index <= url.index)) return md[1];
	return url?.[0] ?? null;
}

export function summarize(source: string, maxChars = 140): Summary {
	const image = firstImage(source);
	const text = source
		.replace(/^[ \t]*(?:```|~~~).*$/gm, '') // コードフェンスの行
		.replace(/!\[[^\]\n]*\]\([^)\n]*\)/g, '') // 画像
		.replace(/\[\[([^[\]\n|]+)\|([^[\]\n]+)\]\]/g, '$2') // [[タイトル|表示名]]
		.replace(/\[\[([^[\]\n]+)\]\]/g, '$1') // [[タイトル]]
		.replace(/\[([^\]\n]+)\]\([^)\n]*\)/g, '$1') // [文字](URL)
		.replace(/<https?:\/\/[^\s>]+>/g, '') // <URL>
		.replace(/https?:\/\/\S+/g, '') // 生の URL
		.replace(/^[ \t]*(?:>[ \t]?)*(?:#{1,6}[ \t]+|[-*+][ \t]+|\d+\.[ \t]+)?/gm, '') // 行頭記号
		.replace(/\*\*|__|~~|`/g, '')
		.replace(/\\([\\`*_{}[\]()#+\-.!~|>])/g, '$1') // エスケープ
		.replace(/\s+/g, ' ')
		.trim();
	return { text: text.length > maxChars ? `${text.slice(0, maxChars)}…` : text, image };
}
