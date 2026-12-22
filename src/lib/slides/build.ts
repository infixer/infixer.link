/**
 * ページの本文（＝スピーカーノート）からスライドを組み立てる。
 * 変換のルールは infixer.net のスライドと同じ（docs/spec.md の「スライド」）。
 *
 * - `##`（と `#`）が章、`###` 以下が章の中のスライド。`---` は同じ見出しのままスライドを分ける
 * - 段落はスピーカーノート。それ以外（リスト・コード・画像・引用・表・リンクカード・X のポスト）はスライドに出す
 * - コード・画像・表・X のポストは 1 枚に 1 つまで。リストとも同じスライドに載せない（はみ出しやすい）
 * - スライドに出すものがない見出しは、段落中の **太字** をキーメッセージとして大きく出す
 *
 * 記法の解釈と HTML 化は markup/ に任せるので、[[リンク]] などはページの表示と同じものが出る。
 */
import type { Token } from 'markdown-it';
import { SITE_NAME } from '../config.ts';
import { parseSource, plainText, renderTokens } from '../markup/index.ts';
import { iconName } from '../markup/syntax.ts';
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
	| 'content'
	| 'end';

export type Slide = {
	layout: SlideLayout;
	/** スライドの見出し */
	heading?: string;
	/** 見出しの上に小さく出す章のタイトル */
	kicker?: string;
	/** スライド本体の HTML */
	bodyHtml: string;
	/** スピーカーノートの HTML */
	notesHtml: string;
};

export type DeckInput = {
	title: string;
	/** ページの本文（ソーステキスト） */
	source: string;
	/** 最後のスライドからリンクする公開ページの URL */
	publicUrl: string;
	/** URL だけの行のリンクカードの中身。無ければ普通のリンクで出す */
	cards?: (url: string) => LinkCard | undefined;
};

type VisibleKind = 'list' | 'code' | 'image' | 'quote' | 'table' | 'card' | 'post';

/** スライドに出すブロック（段落以外）。tokens は開きから閉じまでのひとまとまり */
type VisibleBlock = { kind: VisibleKind; tokens: Token[] };

type Draft = {
	heading?: string;
	kicker?: string;
	/** 見出しの直後に下位の見出しが続いた（章扉になる） */
	isSectionHead: boolean;
	/** --- や、一緒に載せられないブロックで分けた続き。中身がなければスライドにしない */
	continued: boolean;
	visible: VisibleBlock[];
	/** ノートにする段落 */
	notes: Token[];
};

type Render = (tokens: Token[]) => string;

/** 場所を取り、ほかのものと並べるとはみ出しやすいもの */
const HEAVY: ReadonlySet<VisibleKind> = new Set(['code', 'image', 'table', 'post']);

const LAYOUTS: Record<VisibleKind, SlideLayout> = {
	list: 'bullets',
	code: 'code',
	image: 'image',
	quote: 'quote',
	table: 'table',
	card: 'content',
	post: 'quote'
};

/** 太字をキーメッセージとして出す数 */
const MAX_KEYS = 3;

/** 1 つずつずらして出す数 */
const MAX_ORDER = 8;

export function buildDeck({ title, source, publicUrl, cards }: DeckInput): Slide[] {
	const render: Render = (tokens) =>
		// 発表の途中でスライドから離れないよう、リンクは別のタブで開く（本文の < は &lt; になっているので、<a はタグだけ）
		renderTokens(tokens, { cards, anchors: false }).replaceAll('<a ', '<a target="_blank" ');

	const drafts = splitIntoDrafts(topBlocks(parseSource(source)));
	return [
		{
			layout: 'title',
			heading: title,
			bodyHtml: '',
			notesHtml: render(drafts.filter(onCover).flatMap((d) => d.notes))
		},
		...drafts.filter((d) => !onCover(d)).map((d) => toSlide(d, render)),
		{
			layout: 'end',
			heading: 'ありがとうございました',
			bodyHtml: `<p class="end-link">スピーカーノート全文は<a target="_blank" href="${escapeHtml(publicUrl)}">${SITE_NAME}</a>で読めます</p>`,
			notesHtml: ''
		}
	];
}

/** 最初の見出しより前の、段落だけのところ。スライドにせず、表紙のノートにする */
function onCover({ heading, visible }: Draft): boolean {
	return heading === undefined && visible.length === 0;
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

/** 見出しと区切り線で分け、表示するものとノートに振り分ける */
function splitIntoDrafts(blocks: Token[][]): Draft[] {
	const drafts: Draft[] = [];
	let section: string | undefined;
	let current = newDraft();
	/** まだどのスライドにも付けていない段落。次に表示するものと同じスライドのノートにする */
	let pending: Token[] = [];

	const flush = () => {
		current.notes.push(...pending);
		pending = [];
		const empty = current.visible.length === 0 && current.notes.length === 0;
		if (!empty || (current.heading !== undefined && !current.continued)) drafts.push(current);
	};

	for (const tokens of blocks) {
		const [open] = tokens;
		if (open.type === 'heading_open') {
			const text = plainText(tokens[1].children ?? []);
			const isSection = open.tag === 'h1' || open.tag === 'h2';
			const empty =
				current.visible.length === 0 && current.notes.length === 0 && pending.length === 0;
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

		const kind = classify(tokens);
		if (kind === 'notes') {
			pending.push(...tokens);
			continue;
		}
		if (conflicts(current.visible, kind)) {
			// 一緒に載せられないものは次のスライドへ。直前の段落もその説明として持っていく
			drafts.push(current);
			current = continuedDraft(current);
		}
		current.notes.push(...pending);
		pending = [];
		current.visible.push({ kind, tokens });
	}
	flush();
	return drafts;
}

function newDraft(heading?: string, kicker?: string): Draft {
	return { heading, kicker, isSectionHead: false, continued: false, visible: [], notes: [] };
}

function continuedDraft({ heading, kicker }: Draft): Draft {
	return { ...newDraft(heading, kicker), continued: true };
}

/** すでにあるブロックと同じスライドに載せると、はみ出しやすい組み合わせか */
function conflicts(visible: VisibleBlock[], kind: VisibleKind): boolean {
	const hasHeavy = visible.some((v) => HEAVY.has(v.kind));
	if (HEAVY.has(kind)) return hasHeavy || visible.some((v) => v.kind === 'list');
	return kind === 'list' && hasHeavy;
}

function classify(tokens: Token[]): VisibleKind | 'notes' {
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
		default:
			return images(tokens).length > 0 ? 'image' : 'notes';
	}
}

/** 段落が画像だけでできていれば、その画像（アイコンは文字と同じ扱いなので数えない） */
function images(tokens: Token[]): Token[] {
	const parts = (tokens[1]?.children ?? []).filter(
		(t) => t.type !== 'softbreak' && t.type !== 'hardbreak' && !isBlank(t)
	);
	return parts.every((t) => t.type === 'image' && iconName(t.content) === null) ? parts : [];
}

function isBlank(token: Token): boolean {
	return token.type === 'text' && token.content.trim() === '';
}

function toSlide(draft: Draft, render: Render): Slide {
	const { heading, kicker, visible } = draft;
	const notesHtml = render(draft.notes);
	if (visible.length === 0) {
		if (draft.isSectionHead) return { layout: 'section', heading, bodyHtml: '', notesHtml };
		const bodyHtml = strongTexts(draft.notes)
			.map((text, i) => `<p class="key anim" style="--i:${i + 1}">${escapeHtml(text)}</p>`)
			.join('');
		return { layout: 'statement', heading, kicker, bodyHtml, notesHtml };
	}

	const kinds = new Set(visible.map((v) => v.kind));
	/** 登場の順番（slides.css の --i）。多いときは後ろをまとめて出し、待たせない */
	let order = 0;
	const next = () => `--i:${Math.min(++order, MAX_ORDER)}`;
	const bodyHtml = visible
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
				block.kind === 'image' ? images(block.tokens).map(figure).join('') : render(block.tokens);
			return `<div class="block block-${block.kind} anim" style="${style}">${html}</div>`;
		})
		.join('');
	return {
		layout: kinds.size > 1 ? 'content' : LAYOUTS[visible[0].kind],
		heading,
		kicker,
		bodyHtml,
		notesHtml
	};
}

function figure(image: Token): string {
	const src = escapeHtml(String(image.attrGet('src') ?? ''));
	const alt = escapeHtml(image.content);
	const caption = alt ? `<figcaption>${alt}</figcaption>` : '';
	return `<figure><img src="${src}" alt="${alt}" loading="lazy" decoding="async" referrerpolicy="no-referrer">${caption}</figure>`;
}

/** 段落の中の太字（重複なし） */
function strongTexts(tokens: Token[]): string[] {
	const found = new Set<string>();
	for (const { children } of tokens) {
		if (!children) continue;
		let from = -1;
		children.forEach((token, i) => {
			if (token.type === 'strong_open') from = i + 1;
			else if (token.type === 'strong_close') {
				const text = plainText(children.slice(from, i));
				if (text) found.add(text);
			}
		});
	}
	return [...found].slice(0, MAX_KEYS);
}

function escapeHtml(text: string): string {
	return text
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;');
}
