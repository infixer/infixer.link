/**
 * 記法はこのモジュールだけが知っている。
 * - 保存されるのは常に「ソーステキスト」
 * - links テーブルやカードなどは extractLinks() から作る派生データ（再生成可能）
 * 記法を変えたくなったら、ここを差し替えて「全ページ変換スクリプト + 派生データ再生成」を流す。
 */
import MarkdownIt from 'markdown-it';
import { normalizeTitle, titleKey, titleToPath } from '../title.ts';
import { syntaxPlugin } from './syntax.ts';

export type LinkRef = { key: string; title: string };

export type RenderOptions = {
	/** リンク先ページが存在するか（キーで判定）。未指定ならすべて存在扱い */
	exists?: (key: string) => boolean;
	/** 画像の URL を差し替える（/files/… を R2 の公開ドメインに） */
	media?: (src: string) => string;
};

const md = new MarkdownIt({ html: false, linkify: true, breaks: true });
md.linkify.set({ fuzzyLink: false, fuzzyEmail: false });
md.use(syntaxPlugin, {
	href: (title: string) => titleToPath(title),
	key: (title: string) => titleKey(title)
});

export function renderHtml(source: string, options: RenderOptions = {}): string {
	return md.render(source, options);
}

/** 本文中のページリンク（[[...]] と #タグ）を重複なしで返す。コード内は対象外 */
export function extractLinks(source: string): LinkRef[] {
	const found = new Map<string, LinkRef>();
	for (const block of md.parse(source, {})) {
		for (const token of block.children ?? []) {
			if (token.type === 'wikilink' || token.type === 'hashtag') {
				const title = normalizeTitle(String(token.meta?.title ?? ''));
				const key = titleKey(title);
				if (key && !found.has(key)) found.set(key, { key, title });
			}
		}
	}
	return [...found.values()];
}
