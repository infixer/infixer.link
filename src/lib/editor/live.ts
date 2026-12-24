/**
 * ページそのものを編集する「ライブプレビュー」。
 * Cosense と同じく、カーソルのある行だけ記法をそのまま見せ、それ以外の行は記号を隠して
 * 見出し・リンク・画像などを表示どおりに描く。リンクはカーソルのない行でクリックすると移動する。
 *
 * アイコン（名前.icon）だけは、カーソルのある行でも絵のまま見せて 1 文字のように扱う。
 *
 * 記法の解釈は公開側（markdown-it + markup/syntax.ts）に合わせた近似。
 * 表示のためだけのものなので、ずれても保存内容には影響しない。
 */
import { StateEffect, StateField, type Range, type Text } from '@codemirror/state';
import {
	Decoration,
	EditorView,
	ViewPlugin,
	WidgetType,
	type DecorationSet,
	type ViewUpdate
} from '@codemirror/view';
import { iconName } from '../markup/syntax.ts';
import { titleKey, titleToPath } from '../title.ts';
import type { LinkCard } from '../unfurl.ts';

// ---- 行き先のあるリンク先（ページがある、またはほかのページからも張られている。リンクの色分け用） ----

export const setReachable = StateEffect.define<Set<string>>();

export const reachableField = StateField.define<Set<string>>({
	create: () => new Set(),
	update(value, tr) {
		for (const e of tr.effects) if (e.is(setReachable)) value = e.value;
		return value;
	}
});

// ---- リンクカードの中身（URL だけの行。null は取れなかったもの） ----

export const setCards = StateEffect.define<Map<string, LinkCard | null>>();

export const cardsField = StateField.define<Map<string, LinkCard | null>>({
	create: () => new Map(),
	update(value, tr) {
		for (const e of tr.effects) if (e.is(setCards)) value = new Map([...value, ...e.value]);
		return value;
	}
});

// ---- 本文中のリンク先（保存後に関連ページを取り直すかの判断用） ----

const WIKILINK = /\[\[([^[\]\n]+)\]\]/g;
const HASHTAG = /(?<=^|\s)#([^\s#[\]]+)/gm;

/** [[ ]] と #タグ のキー（コード内も拾う近似。多めに拾っても再取得が 1 回増えるだけ） */
export function linkKeys(text: string): Set<string> {
	const keys = new Set<string>();
	for (const m of text.matchAll(WIKILINK)) {
		const title = m[1].split('|')[0].trim();
		if (title) keys.add(titleKey(title));
	}
	for (const m of text.matchAll(HASHTAG)) keys.add(titleKey(m[1]));
	return keys;
}

// ---- ウィジェット ----

class BulletWidget extends WidgetType {
	eq() {
		return true;
	}
	toDOM() {
		const el = document.createElement('span');
		el.className = 'cm-live-bullet';
		el.textContent = '•';
		return el;
	}
}

class RuleWidget extends WidgetType {
	eq() {
		return true;
	}
	toDOM() {
		const el = document.createElement('span');
		el.className = 'cm-live-hr';
		return el;
	}
}

/** 箇条書きの中の引用で、隠した「> 」の代わりに置く隙間（線と文字の間をあける） */
class QuoteGapWidget extends WidgetType {
	eq() {
		return true;
	}
	toDOM() {
		const el = document.createElement('span');
		el.className = 'cm-live-quote-gap';
		return el;
	}
}

class ImageWidget extends WidgetType {
	constructor(
		readonly src: string,
		readonly alt: string
	) {
		super();
	}
	eq(other: ImageWidget) {
		return other.src === this.src && other.alt === this.alt;
	}
	toDOM() {
		const img = document.createElement('img');
		img.className = 'cm-live-image';
		img.src = this.src;
		// 公開側と同じく、アイコンは名前だけを alt にして .icon を付ける
		const icon = iconName(this.alt);
		img.alt = icon ?? this.alt;
		if (icon !== null) img.classList.add('icon');
		img.loading = 'lazy';
		img.decoding = 'async';
		img.referrerPolicy = 'no-referrer';
		return img;
	}
	// クリックはエディタに渡す（livePreview の openImage が大きく見せる。アイコンは行が編集状態になる）
	ignoreEvent() {
		return false;
	}
}

function span(cls: string, text?: string): HTMLSpanElement {
	const el = document.createElement('span');
	el.className = cls;
	if (text !== undefined) el.textContent = text;
	return el;
}

/** URL だけの行のリンクカード（公開側の .link-card と同じ見た目）。タイトルをクリックするとページを開く */
class CardWidget extends WidgetType {
	constructor(readonly card: LinkCard) {
		super();
	}
	eq(other: CardWidget) {
		const [a, b] = [this.card, other.card];
		return a.url === b.url && a.title === b.title && a.image === b.image;
	}
	toDOM() {
		const card = span('link-card cm-live-card');
		const text = span('link-card-text');
		const title = span('link-card-title cm-live-ext', this.card.title);
		title.dataset.href = this.card.url;
		text.appendChild(title);
		if (this.card.description) text.appendChild(span('link-card-desc', this.card.description));
		text.appendChild(span('link-card-site', this.card.site));
		card.appendChild(text);
		if (this.card.image) {
			const img = document.createElement('img');
			img.className = 'link-card-image';
			img.src = this.card.image;
			img.alt = '';
			img.loading = 'lazy';
			img.decoding = 'async';
			img.referrerPolicy = 'no-referrer';
			card.appendChild(img);
		}
		return card;
	}
	// タイトル以外をクリックすると行が編集状態になり、URL が見える
	ignoreEvent() {
		return false;
	}
}

const bullet = Decoration.replace({ widget: new BulletWidget() });
const rule = Decoration.replace({ widget: new RuleWidget() });
const hide = Decoration.replace({});
const marker = Decoration.mark({ class: 'cm-live-marker' });

const lineClass = (cls: string) => Decoration.line({ class: cls });
const lineDeco = {
	h: [1, 2, 3, 4, 5, 6].map((n) => lineClass(`cm-live-h cm-live-h${n}`)),
	/** 行頭の引用（[0] は 1 段、[1] は入れ子） */
	quote: [lineClass('cm-live-quote'), lineClass('cm-live-quote cm-live-quote-nested')],
	fence: lineClass('cm-live-fence'),
	code: lineClass('cm-live-codeblock')
};

/**
 * 箇条書きの中の引用（- > … と、続きの字下げした > …）の行。
 * 線の位置（項目の文字の始まり）を、線より前にある空白の数で CSS に渡す（--quote-at）。
 * 項目の点は 1ch、空白は 1 つずつ数える（Editor.svelte の .cm-live-quote-list）
 */
const listQuoteLines = new Map<number, Decoration>();
function listQuoteLine(spaces: number): Decoration {
	let deco = listQuoteLines.get(spaces);
	if (!deco) {
		deco = Decoration.line({
			class: 'cm-live-quote-list',
			attributes: { style: `--quote-at: ${spaces}` }
		});
		listQuoteLines.set(spaces, deco);
	}
	return deco;
}
/** 線より前（字下げと項目の記号）。幅をそろえて、折り返した行と文字の位置を合わせる */
const quoteLead = Decoration.mark({ class: 'cm-live-quote-lead', inclusiveStart: true });
const quoteGap = Decoration.replace({ widget: new QuoteGapWidget() });
const quoteMarker = Decoration.mark({ class: 'cm-live-marker cm-live-quote-mark' });

const mark = (cls: string, href?: string) =>
	Decoration.mark(href ? { class: cls, attributes: { 'data-href': href } } : { class: cls });

// ---- 行の解析 ----

/** 行内の記法。左から順に、最初に当たったものを採る（重ならない） */
const INLINE = new RegExp(
	[
		/(?<code>`[^`\n]+`)/,
		/(?<image>!\[(?<alt>[^\]\n]*)\]\((?<src>(?:https:\/\/|\/files\/)[^\s)]+)\))/,
		/(?<mdlink>\[(?<text>[^[\]\n]+)\]\((?<href>https?:\/\/[^\s)]+)\))/,
		/(?<wiki>\[\[(?<inner>[^[\]\n]+)\]\])/,
		/(?<url>https?:\/\/[^\s<>"'`[\]()　-〿！-／：-＠]+)/,
		/(?<bold>\*\*(?<boldText>[^*\n]+)\*\*)/,
		/(?<strike>~~(?<strikeText>[^~\n]+)~~)/,
		/(?<tag>(?<=^|\s)#[^\s#[\]]+)/
	]
		.map((re) => re.source)
		.join('|'),
	'g'
);

const FENCE = /^[ \t]{0,3}(```|~~~)/;
const HEADING = /^(#{1,6})[ \t]+/;
const BULLET = /^([ \t]*)[-*+][ \t]+/;
const ORDERED = /^[ \t]*\d+\.[ \t]+/;
const RULE = /^[ \t]*(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,})$/;
/** URL だけの行（<…> で囲んだ形も）。公開側の markup/syntax.ts の linkCards に合わせた近似 */
const URL_ONLY = /^<?(https?:\/\/[^\s<>]+?)>?[ \t]*$/;
const QUOTES = /^(?:[ \t]*>[ \t]?)*/;
/**
 * 箇条書きの中の引用の行。[1] は引用の印の前（項目の記号 `- ` まで。続きの行は字下げだけ）、[2] は引用の印。
 * [1] が空なら行頭の引用
 */
const LIST_QUOTE = /^([ \t]*(?:(?:[-*+]|\d+[.)])[ \t]+)?)((?:>[ \t]?)+)/;
/** 引用で始まる項目（- > …）の記号まで */
const ITEM_QUOTE = /^[ \t]*(?:[-*+]|\d+[.)])[ \t]+(?=>)/;

/** 引用の深さと、引用の印を除いた残り。item は引用で始まる項目（- > …）の行か */
function unquote(text: string): { depth: number; rest: string; item: boolean } {
	const item = ITEM_QUOTE.exec(text)?.[0] ?? '';
	const prefix = QUOTES.exec(text.slice(item.length))![0];
	return {
		depth: prefix.split('>').length - 1,
		rest: text.slice(item.length + prefix.length),
		item: item !== ''
	};
}

/** 行頭の空白・記号が何文字ぶんの幅か（タブは 4 文字ごとの位置まで） */
function columns(text: string): number {
	let n = 0;
	for (const ch of text) n = ch === '\t' ? n + 4 - (n % 4) : n + 1;
	return n;
}

/** 段落を始める行（見出し・箇条書き・区切り線） */
function startsBlock(rest: string): boolean {
	return HEADING.test(rest) || BULLET.test(rest) || ORDERED.test(rest) || RULE.test(rest);
}

/**
 * URL だけの行が、それだけで 1 つの段落になっているか（公開側では、その段落だけがリンクカードになる）。
 * 上か下の行と同じ段落につながっていれば（X のポストの引用の途中など）カードにしない。
 * 箇条書きの中の引用（- > … と続きの字下げした > …）も、同じ深さの引用として続けて見る
 */
export function standalone(doc: Text, codes: Uint8Array, n: number): boolean {
	const self = unquote(doc.line(n).text);
	const joins = (m: number, below: boolean): boolean => {
		if (m < 1 || m > doc.lines || codes[m] !== 0) return false;
		const other = unquote(doc.line(m).text);
		if (!other.rest.trim() || RULE.test(other.rest) || FENCE.test(other.rest)) return false;
		// 項目の始まり（- > …）は、上とはつながらない新しい段落
		if (below) return !other.item && !startsBlock(other.rest) && other.depth <= self.depth;
		return (
			!self.item &&
			!startsBlock(self.rest) &&
			!HEADING.test(other.rest) &&
			other.depth >= self.depth
		);
	};
	return !joins(n - 1, false) && !joins(n + 1, true);
}

/** 各行がコードブロックの中か（フェンス行 = 1、中身 = 2）。文書が変わったときだけ作り直す */
export function codeLines(doc: Text): Uint8Array {
	const kinds = new Uint8Array(doc.lines + 1);
	let open: string | null = null;
	for (let n = 1; n <= doc.lines; n++) {
		const fence = FENCE.exec(doc.line(n).text)?.[1];
		if (open) {
			kinds[n] = fence === open ? 1 : 2;
			if (fence === open) open = null;
		} else if (fence) {
			kinds[n] = 1;
			open = fence;
		}
	}
	return kinds;
}

type Ctx = {
	out: Range<Decoration>[];
	/** カーソルが中に入らず、1 文字のように消える範囲（アイコン） */
	atoms: Range<Decoration>[];
	reachable: Set<string>;
	cards: Map<string, LinkCard | null>;
	/** 中身をまだ知らないリンクカードの URL（あとでまとめて聞く） */
	wanted: Set<string>;
	/** この行がそれだけで 1 つの段落か */
	standalone: () => boolean;
	active: boolean;
};

/** 記号：編集中の行では薄く見せ、それ以外では隠す */
function symbol(ctx: Ctx, from: number, to: number) {
	if (from < to) ctx.out.push((ctx.active ? marker : hide).range(from, to));
}

function pageLink(ctx: Ctx, title: string, from: number, to: number) {
	const missing = !ctx.reachable.has(titleKey(title));
	const cls = missing ? 'cm-live-link is-missing' : 'cm-live-link';
	ctx.out.push(mark(cls, ctx.active ? undefined : titleToPath(title)).range(from, to));
}

function decorateInline(ctx: Ctx, text: string, base: number) {
	for (const m of text.matchAll(INLINE)) {
		const g = m.groups!;
		const from = base + m.index;
		const to = from + m[0].length;

		if (g.code) {
			ctx.out.push(mark('cm-live-code').range(from, to));
			symbol(ctx, from, from + 1);
			symbol(ctx, to - 1, to);
		} else if (g.image) {
			const image = Decoration.replace({ widget: new ImageWidget(g.src, g.alt) }).range(from, to);
			// アイコンは編集中の行でも長い記法を出さない
			if (iconName(g.alt) !== null) {
				ctx.out.push(image);
				ctx.atoms.push(image);
			} else ctx.out.push(ctx.active ? marker.range(from, to) : image);
		} else if (g.mdlink) {
			const textEnd = from + 1 + g.text.length;
			ctx.out.push(mark('cm-live-ext', ctx.active ? undefined : g.href).range(from + 1, textEnd));
			symbol(ctx, from, from + 1);
			symbol(ctx, textEnd, to);
		} else if (g.wiki) {
			const bar = g.inner.indexOf('|');
			const title = (bar < 0 ? g.inner : g.inner.slice(0, bar)).trim();
			if (!title) continue;
			// 表示名つき [[タイトル|表示名]] は表示名だけを見せる
			const shownFrom = bar < 0 ? from + 2 : from + 2 + bar + 1;
			pageLink(ctx, title, shownFrom, to - 2);
			symbol(ctx, from, shownFrom);
			symbol(ctx, to - 2, to);
		} else if (g.url) {
			ctx.out.push(mark('cm-live-url', ctx.active ? undefined : m[0]).range(from, to));
		} else if (g.bold) {
			ctx.out.push(mark('cm-live-strong').range(from + 2, to - 2));
			symbol(ctx, from, from + 2);
			symbol(ctx, to - 2, to);
		} else if (g.strike) {
			ctx.out.push(mark('cm-live-strike').range(from + 2, to - 2));
			symbol(ctx, from, from + 2);
			symbol(ctx, to - 2, to);
		} else if (g.tag) {
			pageLink(ctx, m[0].slice(1), from, to);
		}
	}
}

/**
 * 本文で key のページへ最初にリンクしている箇所（見えている文字の範囲。[[タイトル|表示名]] なら表示名）。
 * 被リンクから飛んできたときに使う。公開側の id（markup/syntax.ts）と同じく、コードの中は数えない
 */
export function findPageLink(doc: Text, key: string): { from: number; to: number } | null {
	const codes = codeLines(doc);
	for (let n = 1; n <= doc.lines; n++) {
		if (codes[n] !== 0) continue;
		const line = doc.line(n);
		for (const m of line.text.matchAll(INLINE)) {
			const g = m.groups!;
			const from = line.from + m.index;
			const to = from + m[0].length;
			if (g.wiki) {
				const bar = g.inner.indexOf('|');
				const title = (bar < 0 ? g.inner : g.inner.slice(0, bar)).trim();
				if (title && titleKey(title) === key) {
					return { from: bar < 0 ? from + 2 : from + 2 + bar + 1, to: to - 2 };
				}
			} else if (g.tag && titleKey(m[0].slice(1)) === key) {
				return { from, to };
			}
		}
	}
	return null;
}

/**
 * 箇条書きの中の引用の行（- > … と、続きの字下げした > …）。lead は引用の印の前、marks は引用の印。
 * 行頭の引用と同じく行ごと線と背景のかたまりにし、項目の記号は点に、引用の印は隙間に置き換える。
 * 印のあとの位置を返す
 */
function listQuote(ctx: Ctx, from: number, lead: string, marks: string): number {
	const { out } = ctx;
	out.push(listQuoteLine(Math.max(0, columns(lead) - 1)).range(from));
	out.push(quoteLead.range(from, from + lead.length));
	const item = BULLET.exec(lead);
	const num = item ? null : /^([ \t]*)(\d+[.)])/.exec(lead);
	if (item) {
		const at = from + item[1].length;
		out.push((ctx.active ? marker : bullet).range(at, at + 1));
	} else if (num) {
		out.push(marker.range(from + num[1].length, from + num[0].length));
	}
	const end = lead.length + marks.length;
	out.push((ctx.active ? quoteMarker : quoteGap).range(from + lead.length, from + end));
	return end;
}

function decorateLine(ctx: Ctx, from: number, text: string, code: number) {
	const { out } = ctx;
	if (code !== 0) {
		out.push((code === 1 ? lineDeco.fence : lineDeco.code).range(from));
		return;
	}

	if (RULE.test(text)) {
		if (!ctx.active && text.trim()) out.push(rule.range(from, from + text.length));
		return;
	}

	let pos = 0;
	const quote = LIST_QUOTE.exec(text);
	if (quote?.[1]) {
		pos = listQuote(ctx, from, quote[1], quote[2]);
	} else if (quote) {
		const nested = quote[2].split('>').length > 2;
		out.push(lineDeco.quote[nested ? 1 : 0].range(from));
		symbol(ctx, from, from + quote[0].length);
		pos = quote[0].length;
	}

	const rest = text.slice(pos);
	const heading = HEADING.exec(rest);
	const list = heading ? null : BULLET.exec(rest);
	if (heading) {
		out.push(lineDeco.h[heading[1].length - 1].range(from));
		symbol(ctx, from + pos, from + pos + heading[0].length);
		pos += heading[0].length;
	} else if (list) {
		const at = from + pos + list[1].length;
		out.push((ctx.active ? marker : bullet).range(at, at + 1));
		pos += list[0].length;
	} else {
		const ordered = ORDERED.exec(rest);
		if (ordered) {
			out.push(marker.range(from + pos, from + pos + ordered[0].length));
			pos += ordered[0].length;
		}
	}

	// URL だけの行はリンクカード（見出しの中は除く）
	const urlOnly = heading ? null : URL_ONLY.exec(text.slice(pos));
	if (urlOnly && !ctx.active && ctx.standalone()) {
		const card = ctx.cards.get(urlOnly[1]);
		if (card) {
			out.push(
				Decoration.replace({ widget: new CardWidget(card) }).range(from + pos, from + text.length)
			);
			return;
		}
		if (card === undefined) ctx.wanted.add(urlOnly[1]);
	}

	decorateInline(ctx, text.slice(pos), from + pos);
}

type Built = { decorations: DecorationSet; atoms: DecorationSet };

function build(view: EditorView, codes: Uint8Array, wanted: Set<string>): Built {
	const { state } = view;
	const { doc } = state;
	const reachable = state.field(reachableField);
	const cards = state.field(cardsField);

	// カーソル（選択範囲）のある行。フォーカスがなければ全行を表示どおりに描く
	const active = new Set<number>();
	if (view.hasFocus) {
		for (const r of state.selection.ranges) {
			const last = doc.lineAt(r.to).number;
			for (let n = doc.lineAt(r.from).number; n <= last; n++) active.add(n);
		}
	}

	const out: Range<Decoration>[] = [];
	const atoms: Range<Decoration>[] = [];
	let lastLine = 0;
	for (const { from, to } of view.visibleRanges) {
		for (let pos = from; pos <= to;) {
			const line = doc.lineAt(pos);
			if (line.number > lastLine) {
				lastLine = line.number;
				const n = line.number;
				const ctx = {
					out,
					atoms,
					reachable,
					cards,
					wanted,
					active: active.has(n),
					standalone: () => standalone(doc, codes, n)
				};
				decorateLine(ctx, line.from, line.text, codes[line.number]);
			}
			pos = line.to + 1;
		}
	}
	return { decorations: Decoration.set(out, true), atoms: Decoration.set(atoms, true) };
}

// ---- 拡張 ----

export type LiveOptions = {
	/** リンクをクリックしたとき（外部 URL か Cmd/Ctrl+クリックなら newTab） */
	navigate: (href: string, newTab: boolean) => void;
	/** 画像（アイコンを除く）をクリックしたとき。pos は本文での記法の位置 */
	openImage: (image: { src: string; alt: string }, pos: number) => void;
	/** リンクカードの中身を知りたい URL（分かったら setCards で渡す） */
	loadCards?: (urls: string[]) => void;
};

/** 押されたのが画像ならその要素（アイコンは文字と同じ扱い。Shift は範囲選択に使うので除く） */
function pressedImage(event: MouseEvent): HTMLImageElement | null {
	if (event.button !== 0 || event.shiftKey) return null;
	const target = event.target as Element | null;
	return target?.closest<HTMLImageElement>('img.cm-live-image:not(.icon)') ?? null;
}

export function livePreview({ navigate, openImage, loadCards }: LiveOptions) {
	const plugin = ViewPlugin.fromClass(
		class {
			decorations: DecorationSet;
			atoms: DecorationSet;
			codes: Uint8Array;
			/** 聞いたことのある URL（同じものを何度も聞かない） */
			asked = new Set<string>();
			constructor(view: EditorView) {
				this.codes = codeLines(view.state.doc);
				({ decorations: this.decorations, atoms: this.atoms } = this.build(view));
			}
			build(view: EditorView): Built {
				const wanted = new Set<string>();
				const built = build(view, this.codes, wanted);
				const fresh = [...wanted].filter((u) => !this.asked.has(u));
				if (fresh.length > 0 && loadCards) {
					for (const u of fresh) this.asked.add(u);
					// 更新の途中で dispatch できないので、あとで
					queueMicrotask(() => loadCards(fresh));
				}
				return built;
			}
			update(u: ViewUpdate) {
				if (u.docChanged) this.codes = codeLines(u.state.doc);
				// IME 変換中に装飾を組み替えると変換が途切れるので、位置の追従だけにする
				if (u.view.composing) {
					this.decorations = this.decorations.map(u.changes);
					this.atoms = this.atoms.map(u.changes);
					return;
				}
				const fieldChanged = u.transactions.some((tr) =>
					tr.effects.some((e) => e.is(setReachable) || e.is(setCards))
				);
				if (u.docChanged || u.selectionSet || u.viewportChanged || u.focusChanged || fieldChanged) {
					({ decorations: this.decorations, atoms: this.atoms } = this.build(u.view));
				}
			}
		},
		{ decorations: (v) => v.decorations }
	);

	const clicks = EditorView.domEventHandlers({
		mousedown(event) {
			if (event.button !== 0) return false;
			// 画像の行を編集状態にしない（記法に変わると画像が消え、click が届かない）
			if (pressedImage(event)) {
				event.preventDefault();
				return true;
			}
			const target = (event.target as Element | null)?.closest<HTMLElement>('[data-href]');
			const href = target?.dataset.href;
			if (!href) return false;
			event.preventDefault();
			navigate(href, /^https?:/.test(href) || event.metaKey || event.ctrlKey);
			return true;
		},
		click(event, view) {
			const img = pressedImage(event);
			if (!img) return false;
			openImage({ src: img.src, alt: img.alt }, view.posAtDOM(img));
			return true;
		}
	});

	// アイコンの途中にカーソルを置かない（矢印でまたぎ、Backspace でまるごと消える）
	const atomic = EditorView.atomicRanges.of(
		(view) => view.plugin(plugin)?.atoms ?? Decoration.none
	);

	return [reachableField, cardsField, plugin, clicks, atomic];
}
