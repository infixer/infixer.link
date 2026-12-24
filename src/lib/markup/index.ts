/**
 * 記法はこのモジュールだけが知っている。
 * - 保存されるのは常に「ソーステキスト」
 * - links テーブルやカードなどは extractLinks() から作る派生データ（再生成可能）
 * 記法を変えたくなったら、ここを差し替えて「全ページ変換スクリプト + 派生データ再生成」を流す。
 */
import MarkdownIt, { type Token } from 'markdown-it';
import type { LinkCard } from '../unfurl.ts';
import { linkAnchor, normalizeTitle, titleKey, titleToPath } from '../title.ts';
import { iconName, syntaxPlugin, type ParseOptions } from './syntax.ts';

export type LinkRef = { key: string; title: string };

export type RenderOptions = {
	/**
	 * リンク先に行き先があるか（キーで判定）。ページがある、またはほかのページからも張られているなら true。
	 * false のリンクは色を変える。未指定ならすべて行き先あり扱い
	 */
	reachable?: (key: string) => boolean;
	/** 画像の URL を差し替える（/files/… を R2 の公開ドメインに） */
	media?: (src: string) => string;
	/** URL だけの行のリンクカードの中身。無ければ普通のリンクで出す */
	cards?: (url: string) => LinkCard | undefined;
	/** false なら、ページへの最初のリンクに id（被リンクからの飛び先）を付けない。既定は付ける */
	anchors?: boolean;
	/** true なら、画像を押すと大きく見せるダイアログを付ける（JS なしで開く。公開側の本文用）。既定は付けない */
	imageDialogs?: boolean;
};

const md = new MarkdownIt({ html: false, linkify: true, breaks: true });
md.linkify.set({ fuzzyLink: false, fuzzyEmail: false });
md.use(syntaxPlugin, {
	href: (title: string) => titleToPath(title),
	key: (title: string) => titleKey(title),
	anchor: linkAnchor
});

export function renderHtml(source: string, options: RenderOptions = {}): string {
	return renderTokens(parseSource(source), options);
}

/** 解析だけ（カードの URL を拾ってから描くとき、解析を 1 回で済ませる） */
export function parseSource(source: string, options: ParseOptions = {}): Token[] {
	return md.parse(source, { ...options });
}

export function renderTokens(tokens: Token[], options: RenderOptions = {}): string {
	const anchored = options.anchors === false ? undefined : new Set<string>();
	const dialogs: string[] = [];
	const html = md.renderer.render(tokens, md.options, { ...options, anchored, dialogs });
	// <dialog> は段落の中に置けない（そこで <p> が閉じてしまう）ので、本文のあとにまとめて置く
	return html + dialogs.join('');
}

/** 行の中身（inline の children）を、記法を外した文字だけにする。アイコンは除く */
export function plainText(children: Token[]): string {
	return children
		.map((t) => {
			if (t.type === 'wikilink') return String(t.meta?.label);
			if (t.type === 'hashtag') return `#${t.meta?.title}`;
			if (t.type === 'softbreak' || t.type === 'hardbreak') return ' ';
			if (t.type === 'image' && iconName(t.content) !== null) return '';
			return t.content;
		})
		.join('')
		.trim();
}

/** リンクカードにする URL（URL だけの行）。重複なし */
export function cardUrls(tokens: Token[]): string[] {
	const urls = new Set<string>();
	for (const t of tokens) if (t.type === 'link_card') urls.add((t.meta as { url: string }).url);
	return [...urls];
}

/** 書かれたままの URL を、カードを引くときのキー（markdown-it が整えた形）にする */
export function cardKey(url: string): string {
	return cardUrls(parseSource(url.trim()))[0] ?? url.trim();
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
