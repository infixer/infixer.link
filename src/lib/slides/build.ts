/**
 * ページの本文からスライドを組み立てる（ルールは docs/spec.md の「スライド」）。
 *
 * - `##`（と `#`）が章、`###` 以下が章の中のスライド。`---` は同じ見出しのままスライドを分ける
 * - 本文に書いたものは、すべてスライドに出す
 * - コード・画像・表・X のポストは 1 枚に 1 つまで。リストとも同じスライドに載せない（はみ出しやすい）
 *
 * 記法の解釈と HTML 化は markup/ に任せるので、[[リンク]] などはページの表示と同じものが出る。
 */
import type { Token } from 'markdown-it';
import { cardUrls, parseSource, plainText, renderTokens } from '../markup/index.ts';
import { isImageLine } from '../markup/syntax.ts';
import type { LinkCard } from '../unfurl.ts';

export type SlideLayout =
	| 'title'
	| 'section'
	| 'statement'
	| 'bullets'
	| 'code'
	| 'image'
	| 'quote'
	| 'table'
	| 'content';

export type Slide = {
	layout: SlideLayout;
	/** スライドの見出し */
	heading?: string;
	/** 見出しの上に小さく出す章のタイトル */
	kicker?: string;
	/** スライド本体の HTML */
	bodyHtml: string;
};

export type DeckInput = {
	title: string;
	/** ページの本文（ソーステキスト） */
	source: string;
	/** URL だけの行のリンクカードの中身。無ければ普通のリンクで出す */
	cards?: (url: string) => LinkCard | undefined;
};

/** key は太字だけの段落（大きく出す） */
type Kind = 'text' | 'key' | 'list' | 'code' | 'image' | 'quote' | 'table' | 'card' | 'post';

/** スライドに出すブロック。tokens は開きから閉じまでのひとまとまり */
type Block = { kind: Kind; tokens: Token[] };

type Draft = {
	heading?: string;
	kicker?: string;
	/** 見出しの直後に下位の見出しが続いた（章扉になる） */
	isSectionHead: boolean;
	/** --- や、一緒に載せられないブロックで分けた続き。中身がなければスライドにしない */
	continued: boolean;
	blocks: Block[];
};

type Render = (tokens: Token[]) => string;

/** 場所を取り、ほかのものと並べるとはみ出しやすいもの */
const HEAVY: ReadonlySet<Kind> = new Set(['code', 'image', 'table', 'post']);

const LAYOUTS: Record<Kind, SlideLayout> = {
	text: 'content',
	key: 'statement',
	list: 'bullets',
	code: 'code',
	image: 'image',
	quote: 'quote',
	table: 'table',
	card: 'content',
	post: 'quote'
};

/** 1 つずつずらして出す数 */
const MAX_ORDER = 8;

export function buildDeck({ title, source, cards }: DeckInput): Slide[] {
	const render: Render = (tokens) =>
		// 発表の途中でスライドから離れないよう、リンクは別のタブで開く（本文の < は &lt; になっているので、<a はタグだけ）
		renderTokens(tokens, { cards, anchors: false }).replaceAll('<a ', '<a target="_blank" ');

	return [
		{ layout: 'title', heading: title, bodyHtml: '' },
		...splitIntoDrafts(topBlocks(parseSlides(source))).map((draft) => toSlide(draft, render))
	];
}

/** 出てくるリンクカードの URL（重複なし） */
export function deckCardUrls(source: string): string[] {
	return cardUrls(parseSlides(source));
}

function parseSlides(source: string): Token[] {
	return parseSource(source, { splitLines: true });
}

/** いちばん外側のブロックごとに分ける（開きから閉じまで） */
function topBlocks(tokens: Token[]): Token[][] {
	const blocks: Token[][] = [];
	let current: Token[] = [];
	for (const token of tokens) {
		current.push(token);
		if (token.level === 0 && token.nesting <= 0) {
			blocks.push(current);
			current = [];
		}
	}
	return blocks;
}

/** 見出しと区切り線で分ける。同じスライドに載せられないものは、次のスライドへ送る */
function splitIntoDrafts(all: Token[][]): Draft[] {
	const drafts: Draft[] = [];
	let section: string | undefined;
	let current = newDraft();
	/** まだどのスライドにも載せていない段落。次のものが別のスライドに送られるなら、その説明としていっしょに送る */
	let pending: Block[] = [];

	const flush = () => {
		current.blocks.push(...pending);
		pending = [];
		const empty = current.blocks.length === 0;
		if (!empty || (current.heading !== undefined && !current.continued)) drafts.push(current);
	};

	for (const tokens of all) {
		const [open] = tokens;
		if (open.type === 'heading_open') {
			const text = plainText(tokens[1].children ?? []);
			const isSection = open.tag === 'h1' || open.tag === 'h2';
			const empty = current.blocks.length === 0 && pending.length === 0;
			if (!isSection && section !== undefined && current.heading === section && empty) {
				current.isSectionHead = true;
			}
			flush();
			if (isSection) section = text;
			current = newDraft(text, isSection ? undefined : section);
			continue;
		}
		if (open.type === 'hr') {
			flush();
			current = continuedDraft(current);
			continue;
		}

		const block = { kind: classify(tokens), tokens };
		if (block.kind === 'text' || block.kind === 'key') {
			pending.push(block);
			continue;
		}
		if (conflicts(current.blocks, block.kind)) {
			drafts.push(current);
			current = continuedDraft(current);
		}
		current.blocks.push(...pending, block);
		pending = [];
	}
	flush();
	return drafts;
}

function newDraft(heading?: string, kicker?: string): Draft {
	return { heading, kicker, isSectionHead: false, continued: false, blocks: [] };
}

function continuedDraft({ heading, kicker }: Draft): Draft {
	return { ...newDraft(heading, kicker), continued: true };
}

/** すでにあるブロックと同じスライドに載せると、はみ出しやすい組み合わせか */
function conflicts(blocks: Block[], kind: Kind): boolean {
	const hasHeavy = blocks.some((b) => HEAVY.has(b.kind));
	if (HEAVY.has(kind)) return hasHeavy || blocks.some((b) => b.kind === 'list');
	return kind === 'list' && hasHeavy;
}

function classify(tokens: Token[]): Kind {
	const [open] = tokens;
	switch (open.type) {
		case 'bullet_list_open':
		case 'ordered_list_open':
			return 'list';
		case 'fence':
		case 'code_block':
			return 'code';
		case 'table_open':
			return 'table';
		case 'link_card':
			return 'card';
		case 'blockquote_open':
			return String(open.attrGet('class') ?? '').includes('x-post') ? 'post' : 'quote';
		default: {
			const children = tokens[1]?.children ?? [];
			if (images(children).length > 0) return 'image';
			return isStrong(children) ? 'key' : 'text';
		}
	}
}

/** 段落が画像だけでできていれば、その画像 */
function images(children: Token[]): Token[] {
	const parts = children.filter((t) => t.type !== 'softbreak' && t.type !== 'hardbreak');
	return isImageLine(parts) ? parts.filter((t) => t.type === 'image') : [];
}

/** 段落まるごとが 1 つの太字か */
function isStrong(children: Token[]): boolean {
	const outer = children.filter(
		(t) => t.level === 0 && !(t.type === 'text' && t.content.trim() === '')
	);
	return outer.length === 2 && outer[0].type === 'strong_open' && outer[1].type === 'strong_close';
}

function toSlide(draft: Draft, render: Render): Slide {
	const { heading, kicker, blocks } = draft;
	if (blocks.length === 0) {
		return { layout: draft.isSectionHead ? 'section' : 'statement', heading, kicker, bodyHtml: '' };
	}

	/** 登場の順番（slides.css の --i）。多いときは後ろをまとめて出し、待たせない */
	let order = 0;
	const next = () => `--i:${Math.min(++order, MAX_ORDER)}`;
	const bodyHtml = blocks
		.map((block) => {
			// 枠を中の項目より先に出す
			const style = next();
			if (block.kind === 'list') {
				// 1 段目の項目だけ順番に出す（入れ子は親といっしょに）
				for (const token of block.tokens) {
					if (token.type === 'list_item_open' && token.level === 1) {
						token.attrSet('style', next());
					}
				}
			}
			const html =
				block.kind === 'image'
					? images(block.tokens[1].children ?? [])
							.map(figure)
							.join('')
					: render(block.tokens);
			return `<div class="block block-${block.kind} anim" style="${style}">${html}</div>`;
		})
		.join('');
	const kinds = new Set(blocks.map((b) => b.kind));
	return {
		layout: kinds.size > 1 ? 'content' : LAYOUTS[blocks[0].kind],
		heading,
		kicker,
		bodyHtml
	};
}

function figure(image: Token): string {
	const src = escapeHtml(String(image.attrGet('src') ?? ''));
	const alt = escapeHtml(image.content);
	const caption = alt ? `<figcaption>${alt}</figcaption>` : '';
	return `<figure><img src="${src}" alt="${alt}" loading="lazy" decoding="async" referrerpolicy="no-referrer">${caption}</figure>`;
}

function escapeHtml(text: string): string {
	return text
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;');
}
