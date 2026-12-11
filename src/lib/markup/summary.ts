/**
 * カード用の要約（冒頭のテキストと最初の画像）。
 * 記法を知っているのは markup/ だけ、という約束はそのままに、
 * クライアントでも使えるよう markdown-it には依存しない（正規表現で記号を剥がすだけ）。
 */
export type Summary = { text: string; image: string | null };

/** 画像（外部の https と、R2 に置いた /files/ のもの）。アイコン（alt が .icon で終わる）は除く */
const IMAGE_MD = /!\[(?![^\]\n]*\.icon\])[^\]\n]*\]\((https:\/\/[^\s)]+|\/files\/[^\s)]+)\)/;
const IMAGE_URL =
	/https:\/\/[^\s<>()[\]]+?\.(?:png|jpe?g|gif|webp|avif)(?:\?[^\s<>()[\]]*)?(?=$|[\s<>()[\]])/im;

export function summarize(source: string, maxChars = 140): Summary {
	const image = IMAGE_MD.exec(source)?.[1] ?? IMAGE_URL.exec(source)?.[0] ?? null;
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
