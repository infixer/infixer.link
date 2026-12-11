/**
 * ページの名前を変えたときに、ほかのページのリンク（[[旧名]] / [[旧名|表示名]] / #旧名）を書き換える。
 * コード（``` のブロックと `…`）の中は書き換えない（extractLinks と同じくリンク扱いしないため）。
 */
import { titleKey } from '../title.ts';

const FENCE = /^[ \t]{0,3}(```|~~~)/;

/** #タグにできない名前（空白以外の区切り文字を含む）なら [[ ]] にする */
function tagFor(title: string): string {
	const tag = title.replaceAll(' ', '_');
	return /[\s#[\]]/.test(tag) ? `[[${title}]]` : `#${tag}`;
}

function renameInText(text: string, fromKey: string, to: string): string {
	return text
		.replace(/\[\[([^[\]\n]+)\]\]/g, (match, inner: string) => {
			const bar = inner.indexOf('|');
			const title = (bar < 0 ? inner : inner.slice(0, bar)).trim();
			if (titleKey(title) !== fromKey) return match;
			return bar < 0 ? `[[${to}]]` : `[[${to}|${inner.slice(bar + 1)}]]`;
		})
		.replace(/(^|\s)#([^\s#[\]]+)/g, (match, before: string, tag: string) =>
			titleKey(tag) === fromKey ? before + tagFor(to) : match
		);
}

export function renameLinks(source: string, fromKey: string, to: string): string {
	let fence: string | null = null;
	return source
		.split('\n')
		.map((line) => {
			const marker = FENCE.exec(line)?.[1];
			if (fence) {
				if (marker === fence) fence = null;
				return line;
			}
			if (marker) {
				fence = marker;
				return line;
			}
			// `コード` の部分は奇数番目に入る
			return line
				.split(/(`[^`\n]*`)/)
				.map((part, i) => (i % 2 === 1 ? part : renameInText(part, fromKey, to)))
				.join('');
		})
		.join('\n');
}
