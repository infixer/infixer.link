/** 検索語の位置で文字列を分ける（<mark> で囲むため。{@html} を使わずに済む） */
export function splitByWords(text: string, words: string[]): { text: string; hit: boolean }[] {
	const terms = words.filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
	if (terms.length === 0) return [{ text, hit: false }];
	const parts: { text: string; hit: boolean }[] = [];
	let last = 0;
	for (const m of text.matchAll(new RegExp(terms.join('|'), 'gi'))) {
		if (m.index > last) parts.push({ text: text.slice(last, m.index), hit: false });
		parts.push({ text: m[0], hit: true });
		last = m.index + m[0].length;
	}
	if (last < text.length) parts.push({ text: text.slice(last), hit: false });
	return parts;
}
