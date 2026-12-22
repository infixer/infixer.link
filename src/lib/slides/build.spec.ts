import { describe, expect, it } from 'vitest';
import { buildDeck, deckCardUrls, type Slide } from './build.ts';
import { DEFAULT_SLIDE_THEME, nextSlideTheme, parseSlideTheme, SLIDE_THEMES } from './themes.ts';

const deckOf = (source: string, cards?: Parameters<typeof buildDeck>[0]['cards']) =>
	buildDeck({ title: 'ページ名', source, cards });

/** 表紙を除いた中身 */
const bodyOf = (source: string) => deckOf(source).slice(1);

const outline = (slides: Slide[]) => slides.map((s) => [s.layout, s.kicker ?? '', s.heading ?? '']);

/** スライドに出るブロックの種類（出る順） */
const blocks = (slide: Slide) => [...slide.bodyHtml.matchAll(/block-(\w+)/g)].map((m) => m[1]);

describe('本文 → スライド', () => {
	it('表紙が付き、見出しごとに 1 枚になる。段落もスライドに出る', () => {
		const deck = deckOf('## 見出し\n\n説明の文。\n\n- 項目1\n- 項目2\n\n## 次\n\n文だけ。\n');
		expect(outline(deck)).toEqual([
			['title', '', 'ページ名'],
			['content', '', '見出し'],
			['content', '', '次']
		]);
		expect(blocks(deck[1])).toEqual(['text', 'list']);
		expect(deck[1].bodyHtml).toContain('説明の文。');
		expect(deck[1].bodyHtml).toContain('<li style="--i:3">項目1</li>');
		expect(deck[2].bodyHtml).toContain('文だけ。');
	});

	it('本文が空なら表紙だけ', () => {
		expect(outline(deckOf(''))).toEqual([['title', '', 'ページ名']]);
	});

	it('## の直後に ### が続くと章扉になり、### には章のタイトルが付く', () => {
		const body = bodyOf('## 章\n\n### 節A\n\n> 引用\n\n### 節B\n\n**大事なこと**\n');
		expect(outline(body)).toEqual([
			['section', '', '章'],
			['quote', '章', '節A'],
			['statement', '章', '節B']
		]);
	});

	it('太字だけの段落は大きく出す。文の途中の太字はふつうの文', () => {
		const [slide] = bodyOf(
			'## A\n\n**大事**\n\n**一部**だけ\n\n**太字** [[リンク]]\n\n**a** **b**\n'
		);
		expect(blocks(slide)).toEqual(['key', 'text', 'text', 'text']);
	});

	it('# は ## と同じ扱い。章のない ### に章のタイトルは付かない', () => {
		expect(outline(bodyOf('### 先頭\n\n- a\n\n# 章\n\n- b\n\n### 節\n\n- c\n'))).toEqual([
			['bullets', '', '先頭'],
			['bullets', '', '章'],
			['bullets', '章', '節']
		]);
	});

	it('コード・画像は 1 枚に 1 つまでで、直前の段落もいっしょに次のスライドへ送る', () => {
		const body = bodyOf(
			'## 例\n\n前置き。\n\n```ts\nconst a = 1;\n```\n\n次の説明。\n\n```ts\nconst b = 2;\n```\n\n![画像の説明](/files/img/a.webp)\n\n締め。\n'
		);
		expect(body.map(blocks)).toEqual([
			['text', 'code'],
			['text', 'code'],
			['image', 'text']
		]);
		expect(body[1].bodyHtml).toContain('次の説明');
		expect(body[2].bodyHtml).toContain('src="/files/img/a.webp"');
		expect(body[2].bodyHtml).toContain('<figcaption>画像の説明</figcaption>');
	});

	it('リストとコードは同じスライドに載せず、リストと引用は載せる', () => {
		const body = bodyOf('## 見出し\n\n- a\n\n```\nx\n```\n\n- b\n\n> 引用\n');
		expect(body.map((s) => s.layout)).toEqual(['bullets', 'code', 'content']);
		expect(body.every((s) => s.heading === '見出し')).toBe(true);
	});

	it('--- で同じ見出しのまま分ける。中身のない続きはスライドにしない', () => {
		expect(outline(bodyOf('## A\n\n- a\n\n---\n\n- b\n\n---\n\n## B\n\n- c\n'))).toEqual([
			['bullets', '', 'A'],
			['bullets', '', 'A'],
			['bullets', '', 'B']
		]);
	});

	it('最初の見出しより前に書いたものは、見出しのないスライドになる', () => {
		const body = bodyOf('前置き。\n\n- a\n\n---\n\n続き。\n\n## 見出し\n');
		expect(body.map((s) => [s.heading, blocks(s)])).toEqual([
			[undefined, ['text', 'list']],
			[undefined, ['text']],
			['見出し', []]
		]);
	});
});

describe('infixer.link の記法', () => {
	it('ページリンクは別のタブで開き、id は付けない', () => {
		const [slide] = bodyOf('## A\n\n- [[ページ|表示名]] #タグ\n');
		expect(slide.bodyHtml).toContain('<a target="_blank" href="/%E3%83%9A');
		expect(slide.bodyHtml).toContain('>表示名</a>');
		expect(slide.bodyHtml).not.toContain('id=');
	});

	it('見出しの記法は外して文字だけにする', () => {
		const [slide] = bodyOf('## [[ページ|表示名]] と `code` ![a.icon](/files/a.png)\n\n- a\n');
		expect(slide.heading).toBe('表示名 と code');
	});

	it('アイコンだけの段落は画像のスライドにしない', () => {
		expect(bodyOf('## A\n\n![a.icon](/files/a.png)\n').map(blocks)).toEqual([['text']]);
	});

	it('URL だけの行はリンクカードになる', () => {
		const url = 'https://example.com/';
		const card = { url, title: '題名', description: '', image: '', site: 'example.com' };
		const [, slide, inList] = deckOf(`## A\n\n${url}\n\n## B\n\n- ${url}\n`, () => card);
		expect(blocks(slide)).toEqual(['card']);
		expect(slide.bodyHtml).toContain('<span class="link-card-title">題名</span>');
		expect(inList.bodyHtml).toContain('<span class="link-card-title">題名</span>');
	});

	it('空行を入れずに続けて書いた画像と URL も、画像とリンクカードになる', () => {
		const source =
			'## A\n\n上の文\n続きの文\n![](/files/img/a.webp)\n![](/files/img/b.webp)\nhttps://example.com/\nhttps://example.org/\n下の文\n';
		const [slide] = bodyOf(source);
		expect(blocks(slide)).toEqual(['text', 'image', 'card', 'card', 'text']);
		expect(slide.bodyHtml).toMatch(/<p>上の文<br>\s*続きの文<\/p>/);
		expect(slide.bodyHtml.match(/<figure>/g)).toHaveLength(2);
		expect(deckCardUrls(source)).toEqual(['https://example.com/', 'https://example.org/']);
	});

	it('文と同じ行の画像・URL・アイコンは、文の中に残す', () => {
		const [slide] = bodyOf(
			'## A\n\n文 ![](/files/img/a.webp)\n文 https://example.com/\n![a.icon](/files/a.png)\n'
		);
		expect(blocks(slide)).toEqual(['text']);
		expect(slide.bodyHtml).toContain('src="/files/img/a.webp"');
	});

	it('X のポストは引用のスライドで、ほかのものと並べない', () => {
		const body = bodyOf('## A\n\n- a\n\n> [@a](https://x.com/a/status/1): 本文\n');
		expect(body.map((s) => s.layout)).toEqual(['bullets', 'quote']);
		expect(body[1].bodyHtml).toContain('block-post');
	});

	it('項目が多くても、登場を待たせない（後ろの項目はまとめて出す）', () => {
		const [slide] = bodyOf(`## A\n\n${'- a\n'.repeat(30)}`);
		const orders = [...slide.bodyHtml.matchAll(/--i:(\d+)/g)].map((m) => Number(m[1]));
		expect(orders).toHaveLength(31);
		expect(orders[0]).toBe(1);
		expect(Math.max(...orders)).toBe(8);
	});

	it('HTML は文字として出す', () => {
		const [slide] = bodyOf('## <b>A</b>\n\n**<script>**\n\n');
		expect(slide.heading).toBe('<b>A</b>');
		expect(slide.bodyHtml).toContain('&lt;script&gt;');
	});
});

describe('テンプレート', () => {
	it('知らない名前は null', () => {
		expect(parseSlideTheme('paper')).toBe('paper');
		expect(parseSlideTheme('dark')).toBeNull();
		expect(parseSlideTheme(null)).toBeNull();
	});

	it('順に切り替えると一周して戻る', () => {
		let theme = DEFAULT_SLIDE_THEME;
		const seen = new Set(SLIDE_THEMES.map(() => (theme = nextSlideTheme(theme))));
		expect(seen.size).toBe(SLIDE_THEMES.length);
		expect(theme).toBe(DEFAULT_SLIDE_THEME);
	});
});
