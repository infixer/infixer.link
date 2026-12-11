import type { MarkdownIt, StateInline } from 'markdown-it';
import type { RenderOptions } from './index.ts';

type Options = {
	href: (title: string) => string;
	key: (title: string) => string;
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

export function syntaxPlugin(md: MarkdownIt, options: Options): void {
	const { escapeHtml } = md.utils;

	md.inline.ruler.before('link', 'wikilink', wikilink);
	md.inline.ruler.before('link', 'hashtag', hashtag);

	const pageLink = (title: string, text: string, env: unknown) => {
		const exists = (env as RenderOptions | undefined)?.exists?.(options.key(title)) ?? true;
		const cls = exists ? 'page-link' : 'page-link is-missing';
		return `<a href="${escapeHtml(options.href(title))}" class="${cls}">${escapeHtml(text)}</a>`;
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

	// 画像は遅延読み込み
	const defaultImage = md.renderer.rules.image!;
	md.renderer.rules.image = (tokens, idx, opts, env, self) => {
		const src = String(tokens[idx].attrGet('src') ?? '');
		const media = (env as RenderOptions | undefined)?.media;
		if (src && media) tokens[idx].attrSet('src', media(src));
		tokens[idx].attrSet('loading', 'lazy');
		tokens[idx].attrSet('decoding', 'async');
		return defaultImage(tokens, idx, opts, env, self);
	};
}
