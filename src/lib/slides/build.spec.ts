import { describe, expect, it } from 'vitest';
import { buildDeck, type Slide } from './build.ts';
import { DEFAULT_SLIDE_THEME, nextSlideTheme, parseSlideTheme, SLIDE_THEMES } from './themes.ts';

const deckOf = (source: string, cards?: Parameters<typeof buildDeck>[0]['cards']) =>
	buildDeck({ title: 'ページ名', source, publicUrl: 'https://infixer.link/a?b="c"', cards });

/** 表紙と最後を除いた中身 */
const bodyOf = (source: string) => deckOf(source).slice(1, -1);

const outline = (slides: Slide[]) => slides.map((s) => [s.layout, s.kicker ?? '', s.heading ?? '']);

describe('本文 → スライド', () => {
	it('表紙と最後のスライドが付き、段落はノートになる', () => {
		const deck = deckOf('導入の話。\n\n## 見出し\n\nここはノート。\n\n- 項目1\n- 項目2\n');
		expect(outline(deck)).toEqual([
			['title', '', 'ページ名'],
			['bullets', '', '見出し'],
			['end', '', 'ありがとうございました']
		]);
		expect(deck[0].notesHtml).toContain('導入の話');
		expect(deck[1].notesHtml).toContain('ここはノート');
		expect(deck[1].bodyHtml).not.toContain('ここはノート');
		expect(deck[1].bodyHtml).toContain('<li style="--i:2">項目1</li>');
		expect(deck[2].bodyHtml).toContain('href="https://infixer.link/a?b=&quot;c&quot;"');
	});

	it('本文が空でも、表紙と最後はある', () => {
		expect(outline(deckOf(''))).toEqual([
			['title', '', 'ページ名'],
			['end', '', 'ありがとうございました']
		]);
	});

	it('## の直後に ### が続くと章扉になり、### には章のタイトルが付く', () => {
		const body = bodyOf('## 章\n\n### 節A\n\n> 引用\n\n### 節B\n\n**大事なこと**を話す。\n');
		expect(outline(body)).toEqual([
			['section', '', '章'],
			['quote', '章', '節A'],
			['statement', '章', '節B']
		]);
		expect(body[2].bodyHtml).toContain('>大事なこと</p>');
	});

	it('# は ## と同じ扱い。章のない ### に章のタイトルは付かない', () => {
		expect(outline(bodyOf('### 先頭\n\n- a\n\n# 章\n\n- b\n\n### 節\n\n- c\n'))).toEqual([
			['bullets', '', '先頭'],
			['bullets', '', '章'],
			['bullets', '章', '節']
		]);
	});

	it('コード・画像は 1 枚に 1 つまでで、直前の段落は次のスライドのノートになる', () => {
		const body = bodyOf(
			'## 例\n\n前置き。\n\n```ts\nconst a = 1;\n```\n\n次の説明。\n\n```ts\nconst b = 2;\n```\n\n![画像の説明](/files/img/a.webp)\n'
		);
		expect(body.map((s) => s.layout)).toEqual(['code', 'code', 'image']);
		expect(body[0].notesHtml).toContain('前置き');
		expect(body[0].notesHtml).not.toContain('次の説明');
		expect(body[1].notesHtml).toContain('次の説明');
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

	it('見出しのないページは、導入のスライドにノートを付ける', () => {
		const deck = deckOf('前置き。\n\n- a\n\n締め。\n');
		expect(deck.map((s) => s.layout)).toEqual(['title', 'bullets', 'end']);
		expect(deck[0].notesHtml).toBe('');
		expect(deck[1].notesHtml).toMatch(/前置き[\s\S]*締め/);
	});

	it('見出しより前の段落だけのところは、--- で分けても表紙のノートになる', () => {
		const deck = deckOf('一つ目。\n\n---\n\n二つ目。\n\n---\n\n- a\n\n## 見出し\n');
		expect(deck.map((s) => s.layout)).toEqual(['title', 'bullets', 'statement', 'end']);
		expect(deck[0].notesHtml).toMatch(/一つ目[\s\S]*二つ目/);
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
		expect(bodyOf('## A\n\n![a.icon](/files/a.png)\n').map((s) => s.layout)).toEqual(['statement']);
	});

	it('URL だけの行はリンクカードになる', () => {
		const url = 'https://example.com/';
		const card = { url, title: '題名', description: '', image: '', site: 'example.com' };
		const [, slide] = deckOf(`## A\n\n${url}\n`, () => card);
		expect(slide.layout).toBe('content');
		expect(slide.bodyHtml).toContain('<span class="link-card-title">題名</span>');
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
