import type { MarkdownIt, StateCore, StateInline, Token } from 'markdown-it';
import type { LinkCard } from '../unfurl.ts';
import { parseStatusUrl } from '../x-post.ts';
import type { RenderOptions } from './index.ts';

type Options = {
	href: (title: string) => string;
	key: (title: string) => string;
	/** ページへの最初のリンクに付ける id（被リンクから飛んできたとき、その箇所まで送る） */
	anchor: (key: string) => string;
};

/**
 * 描くときの env（1 回描くごとに作り直す）。
 * - anchored：id を付け終えたリンク先のキー（同じ先へのリンクは最初の 1 つだけに付ける）
 * - imaged：最初の画像を描き終えた
 * - dialogs：画像を大きく見せるダイアログの HTML（描き終わったあと、本文の後ろに置く）
 */
type RenderEnv = RenderOptions & {
	anchored?: Set<string>;
	imaged?: boolean;
	dialogs?: string[];
};

type InlineRule = (state: StateInline, silent: boolean) => boolean;

const OPEN_BRACKET = 0x5b; // [
const HASH = 0x23; // #

/** [[タイトル]] / [[タイトル|表示名]] */
const wikilink: InlineRule = (state, silent) => {
	const { src, pos } = state;
	if (src.charCodeAt(pos) !== OPEN_BRACKET || src.charCodeAt(pos + 1) !== OPEN_BRACKET) {
		return false;
	}
	const end = src.indexOf(']]', pos + 2);
	if (end < 0) return false;
	const inner = src.slice(pos + 2, end);
	if (inner.includes('\n') || inner.includes('[')) return false;

	const bar = inner.indexOf('|');
	const title = (bar < 0 ? inner : inner.slice(0, bar)).trim();
	const label = bar < 0 ? title : inner.slice(bar + 1).trim() || title;
	if (!title) return false;

	if (!silent) {
		const token = state.push('wikilink', '', 0);
		token.meta = { title, label };
	}
	state.pos = end + 2;
	return true;
};

/** #タグ（行頭か空白の直後のみ。空白まで） */
const hashtag: InlineRule = (state, silent) => {
	const { src, pos } = state;
	if (src.charCodeAt(pos) !== HASH) return false;
	if (pos > 0 && !/\s/.test(src[pos - 1])) return false;

	const match = /^#([^\s#[\]]+)/.exec(src.slice(pos));
	if (!match) return false;

	if (!silent) {
		const token = state.push('hashtag', '', 0);
		token.meta = { title: match[1] };
	}
	state.pos += match[0].length;
	return true;
};

/** 行が URL だけ（自動リンク 1 つだけ）なら、その URL */
function bareUrl(children: Token[]): { url: string; text: string } | null {
	const parts = children.filter((t) => !(t.type === 'text' && t.content.trim() === ''));
	if (parts.length !== 3) return null;
	const [open, text, close] = parts;
	if (open.type !== 'link_open' || text.type !== 'text' || close.type !== 'link_close') return null;
	if (open.markup !== 'linkify' && open.markup !== 'autolink') return null;
	const url = String(open.attrGet('href') ?? '');
	return /^https?:\/\//i.test(url) ? { url, text: text.content } : null;
}

/** 解析するときの env */
export type ParseOptions = {
	/** 文字のすぐ下に書いた、画像だけ・URL だけの行を、別の段落に分ける（スライド用） */
	splitLines?: boolean;
};

/** 画像だけの行（アイコンは文字と同じ扱いなので数えない） */
export function isImageLine(line: Token[]): boolean {
	const parts = line.filter((t) => !(t.type === 'text' && t.content.trim() === ''));
	return parts.length > 0 && parts.every((t) => t.type === 'image' && iconName(t.content) === null);
}

type Line = { kind: 'text' | 'image' | 'url'; children: Token[] };

/** 行ごとに分け、続いた文字の行・続いた画像の行はまとめる */
function groupLines(children: Token[]): Line[] {
	const groups: Line[] = [];
	let line: Token[] = [];
	let lineBreak: Token | null = null;
	const push = () => {
		const kind = isImageLine(line) ? 'image' : bareUrl(line) ? 'url' : 'text';
		const last = groups.at(-1);
		if (last && last.kind === kind && kind !== 'url') {
			last.children.push(...(lineBreak ? [lineBreak] : []), ...line);
		} else {
			groups.push({ kind, children: line });
		}
		line = [];
	};
	for (const token of children) {
		if (token.level === 0 && (token.type === 'softbreak' || token.type === 'hardbreak')) {
			push();
			lineBreak = token;
		} else {
			line.push(token);
		}
	}
	push();
	return groups;
}

/** いちばん外側の段落だけを分ける。URL だけの行は、このあと linkCards がカードにする */
function splitLines(state: StateCore) {
	if (!(state.env as ParseOptions | undefined)?.splitLines) return;
	state.tokens = state.tokens.flatMap((token, i, tokens) => {
		const inParagraph = tokens[i - 1]?.type === 'paragraph_open' && tokens[i - 1].level === 0;
		if (token.type !== 'inline' || !inParagraph) return [token];
		return groupLines(token.children ?? []).flatMap(({ children }, n) => {
			const inline = new state.Token('inline', '', 0);
			Object.assign(inline, { block: true, level: token.level, map: token.map, children });
			inline.content = token.content;
			if (n === 0) return [inline];
			// 前の段落を閉じて、次の段落を開く
			const close = new state.Token('paragraph_close', 'p', -1);
			const open = new state.Token('paragraph_open', 'p', 1);
			for (const t of [close, open]) Object.assign(t, { block: true, map: token.map });
			return [close, open, inline];
		});
	});
}

/** URL だけの段落（リストの項目も）をリンクカードにする。中身は表示のときに env.cards から引く */
function linkCards(state: StateCore) {
	const { tokens } = state;
	for (let i = 0; i + 2 < tokens.length; i++) {
		const [open, inline, close] = [tokens[i], tokens[i + 1], tokens[i + 2]];
		if (open.type !== 'paragraph_open' || inline.type !== 'inline') continue;
		if (close.type !== 'paragraph_close') continue;
		const found = bareUrl(inline.children ?? []);
		if (!found) continue;
		const card = new state.Token('link_card', '', 0);
		card.block = true;
		card.map = open.map;
		card.level = open.level;
		card.hidden = open.hidden;
		card.meta = found;
		tokens.splice(i, 3, card);
	}
}

/**
 * X のポストの引用（> [@handle](ポストの URL): 本文…）に印を付ける。
 * 書いたもの（Cosense から移したもの、エディタに URL を貼って変換したもの）をそのまま X のカードとして描く
 */
function xPosts(state: StateCore) {
	const { tokens } = state;
	for (let i = 0; i + 2 < tokens.length; i++) {
		if (tokens[i].type !== 'blockquote_open' || tokens[i + 1].type !== 'paragraph_open') continue;
		const children = tokens[i + 2].children;
		if (tokens[i + 2].type !== 'inline' || !children) continue;
		const [open, label, close, rest] = children;
		if (open?.type !== 'link_open' || label?.type !== 'text' || close?.type !== 'link_close')
			continue;
		if (!parseStatusUrl(String(open.attrGet('href') ?? '')) || !label.content.startsWith('@')) {
			continue;
		}
		if (rest?.type !== 'text' || !rest.content.startsWith(':')) continue;

		tokens[i].attrJoin('class', 'x-post');
		open.attrJoin('class', 'x-post-author');
		// 「@handle: 本文」→ 名前の行と本文を分ける
		rest.content = rest.content.replace(/^:\s*/, '');
		if (rest.content) children.splice(3, 0, new state.Token('softbreak', 'br', 0));
		else children.splice(3, 1);
	}
}

function linkCardHtml(card: LinkCard, url: string, esc: (s: string) => string): string {
	const desc = card.description
		? `<span class="link-card-desc">${esc(card.description)}</span>`
		: '';
	const image = card.image
		? `<img class="link-card-image" src="${esc(card.image)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
		: '';
	return (
		`<a class="link-card" href="${esc(url)}" rel="noopener noreferrer">` +
		`<span class="link-card-text"><span class="link-card-title">${esc(card.title)}</span>${desc}` +
		`<span class="link-card-site">${esc(card.site)}</span></span>${image}</a>`
	);
}

/**
 * 画像を大きく見せるダイアログ。公開側には JS がないので、commandfor / command（Invoker Commands）で開け閉めする。
 * 外側を押しても閉じるのは CSS で作る（app.css の .image-dialog-close）。編集側の同じものは ImageDialog.svelte
 */
function imageDialogHtml(id: string, src: string, alt: string, esc: (s: string) => string): string {
	return (
		`<dialog id="${id}" class="image-dialog" aria-label="${esc(alt || '画像')}">` +
		`<div class="image-dialog-actions"><button type="button" class="image-dialog-close" commandfor="${id}" command="close">閉じる</button></div>` +
		`<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy" decoding="async" referrerpolicy="no-referrer"></dialog>\n`
	);
}

/** リンクの中か（[![](画像)](URL) の画像。リンクの中にボタンは置けない） */
function insideLink(tokens: Token[], idx: number): boolean {
	const last = tokens.slice(0, idx).findLast((t) => /^link_(open|close)$/.test(t.type));
	return last?.type === 'link_open';
}

export function syntaxPlugin(md: MarkdownIt, options: Options): void {
	const { escapeHtml } = md.utils;

	md.inline.ruler.before('link', 'wikilink', wikilink);
	md.inline.ruler.before('link', 'hashtag', hashtag);
	// 自動リンク（linkify）のあとで見る
	md.core.ruler.after('linkify', 'split_lines', splitLines);
	md.core.ruler.after('split_lines', 'link_card', linkCards);
	md.core.ruler.after('link_card', 'x_post', xPosts);

	md.renderer.rules.link_card = (tokens, idx, _opts, env) => {
		const token = tokens[idx];
		const { url, text } = token.meta as { url: string; text: string };
		const card = (env as RenderOptions | undefined)?.cards?.(url);
		const html = card
			? linkCardHtml(card, url, escapeHtml)
			: `<a href="${escapeHtml(url)}" rel="noopener noreferrer">${escapeHtml(text)}</a>`;
		// リストの中（段落が隠れている）では <p> で包まない
		if (token.hidden) return html;
		return card ? `${html}\n` : `<p>${html}</p>\n`;
	};

	const pageLink = (title: string, text: string, env: unknown) => {
		const { reachable, anchored } = (env ?? {}) as RenderEnv;
		const key = options.key(title);
		const cls = (reachable?.(key) ?? true) ? 'page-link' : 'page-link is-missing';
		let id = '';
		if (anchored && !anchored.has(key)) {
			anchored.add(key);
			id = ` id="${escapeHtml(options.anchor(key))}"`;
		}
		return `<a${id} href="${escapeHtml(options.href(title))}" class="${cls}">${escapeHtml(text)}</a>`;
	};

	type LinkMeta = { title: string; label?: string };

	md.renderer.rules.wikilink = (tokens, idx, _opts, env) => {
		const { title, label } = tokens[idx].meta as LinkMeta;
		return pageLink(title, label ?? title, env);
	};

	md.renderer.rules.hashtag = (tokens, idx, _opts, env) => {
		const { title } = tokens[idx].meta as LinkMeta;
		return pageLink(title, `#${title}`, env);
	};

	// 外部リンクには rel を付ける
	const defaultLinkOpen =
		md.renderer.rules.link_open ??
		((tokens, idx, opts, _env, self) => self.renderToken(tokens, idx, opts));
	md.renderer.rules.link_open = (tokens, idx, opts, env, self) => {
		const href = String(tokens[idx].attrGet('href') ?? '');
		if (/^https?:\/\//i.test(href)) tokens[idx].attrSet('rel', 'noopener noreferrer');
		return defaultLinkOpen(tokens, idx, opts, env, self);
	};

	/*
	 * 画像。最初の 1 枚（アイコンを除く）は開いてすぐ見えることが多く、ページでいちばん大きな
	 * 要素（LCP）になりやすいので、遅延読み込みにせず先に取らせる。ほかは遅延読み込み。
	 * よそのサイトの画像に、どこから見に来たか（Referer）は送らない（リンクカードの画像と同じ）
	 */
	const defaultImage = md.renderer.rules.image!;
	md.renderer.rules.image = (tokens, idx, opts, env, self) => {
		const token = tokens[idx];
		const renderEnv = (env ?? {}) as RenderEnv;
		const src = String(token.attrGet('src') ?? '');
		if (src && renderEnv.media) token.attrSet('src', renderEnv.media(src));
		// Cosense のアイコン（![名前.icon](…)）は、読み上げで「.icon」まで読まれないよう名前だけを alt にする
		const name = iconName(self.renderInlineAsText(token.children ?? [], opts, env));
		const icon = name !== null && token.children?.length === 1;
		if (icon) {
			token.children![0].content = name;
			token.attrJoin('class', 'icon');
		}
		if (!icon && !renderEnv.imaged) {
			renderEnv.imaged = true;
			token.attrSet('fetchpriority', 'high');
		} else {
			token.attrSet('loading', 'lazy');
		}
		token.attrSet('decoding', 'async');
		token.attrSet('referrerpolicy', 'no-referrer');
		const img = defaultImage(tokens, idx, opts, env, self);

		const { imageDialogs, dialogs } = renderEnv;
		if (!imageDialogs || !dialogs || !src || icon || insideLink(tokens, idx)) return img;
		const id = `image-${dialogs.length + 1}`;
		const alt = String(token.attrGet('alt') ?? '');
		dialogs.push(imageDialogHtml(id, String(token.attrGet('src')), alt, escapeHtml));
		const label = alt ? `${alt}（画像を拡大）` : '画像を拡大';
		return `<button type="button" class="image-button" commandfor="${id}" command="show-modal" aria-label="${escapeHtml(label)}">${img}</button>`;
	};
}

/** アイコン（名前.icon）なら名前を返す */
export function iconName(alt: string): string | null {
	return alt.endsWith('.icon') && alt.length > 5 ? alt.slice(0, -5) : null;
}
