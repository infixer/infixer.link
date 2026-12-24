import { describe, expect, it } from 'vitest';
import { cardKey, cardUrls, extractLinks, parseSource, renderHtml } from './index.ts';

describe('extractLinks', () => {
	it('[[ ]] と #タグ を重複なしで拾う', () => {
		const src = '- [[サカナクション]] よかった\n  - [[サカナクション|サカナ]] #音楽 [[New Song]]';
		expect(extractLinks(src)).toEqual([
			{ key: 'サカナクション', title: 'サカナクション' },
			{ key: '音楽', title: '音楽' },
			{ key: 'new song', title: 'New Song' }
		]);
	});

	it('コード内のリンク記法は無視する', () => {
		expect(extractLinks('`[[nope]]`\n\n```\n[[nope2]] #nope3\n```')).toEqual([]);
	});

	it('URL の # や文中の # はタグにしない', () => {
		expect(extractLinks('https://example.com/#hash a#b')).toEqual([]);
	});
});

describe('renderHtml', () => {
	it('アイコン（名前.icon）は名前だけを alt にして icon クラスを付ける', () => {
		const html = renderHtml('コメント![me.icon](/files/gyazo/me.png)');
		expect(html).toContain('alt="me"');
		expect(html).toContain('class="icon"');
		expect(html).not.toContain('.icon"');
	});

	it('最初の画像だけ先に読み、ほかは遅延読み込みにする（アイコンは数えない）', () => {
		const html = renderHtml(
			'![me.icon](/files/gyazo/me.png)\n![1](/files/img/a.webp)\n![2](/files/img/b.webp)'
		);
		const imgs = html.match(/<img[^>]*>/g) ?? [];
		expect(imgs).toHaveLength(3);
		expect(imgs[0]).toContain('loading="lazy"');
		expect(imgs[1]).toContain('fetchpriority="high"');
		expect(imgs[1]).not.toContain('loading=');
		expect(imgs[2]).toContain('loading="lazy"');
		expect(imgs[2]).not.toContain('fetchpriority');
		for (const img of imgs) expect(img).toContain('referrerpolicy="no-referrer"');
	});

	it('描くたびに最初の画像を数え直す', () => {
		renderHtml('![1](/files/img/a.webp)');
		expect(renderHtml('![1](/files/img/a.webp)')).toContain('fetchpriority="high"');
	});

	it('ふつうの画像の alt はそのまま', () => {
		const html = renderHtml('![写真](/files/img/a.webp)');
		expect(html).toContain('alt="写真"');
		expect(html).not.toContain('class="icon"');
	});

	it('imageDialogs を付けると、画像を押して開くダイアログが本文のあとに付く', () => {
		const html = renderHtml('文\n![](/files/img/a.webp)\n\n![写"真](/files/img/b.webp)', {
			imageDialogs: true,
			media: (src) => `https://files.example${src}`
		});
		expect(html.match(/commandfor="[^"]+" command="show-modal" aria-label="[^"]+"/g)).toEqual([
			'commandfor="image-1" command="show-modal" aria-label="画像を拡大"',
			'commandfor="image-2" command="show-modal" aria-label="写&quot;真（画像を拡大）"'
		]);
		const [body, ...dialogs] = html.split('<dialog ');
		expect(body.trimEnd().endsWith('</p>')).toBe(true);
		expect(dialogs).toHaveLength(2);
		expect(dialogs[0]).toContain('id="image-1" class="image-dialog" aria-label="画像"');
		expect(dialogs[1]).toContain('id="image-2" class="image-dialog" aria-label="写&quot;真"');
		expect(dialogs[1]).toContain('commandfor="image-2" command="close"');
		expect(dialogs[1]).toContain('src="https://files.example/files/img/b.webp" alt="写&quot;真"');
	});

	it('アイコンとリンクの中の画像にはダイアログを付けない', () => {
		const html = renderHtml(
			'![me.icon](/files/gyazo/me.png) [![](/files/img/a.webp)](https://example.com)',
			{ imageDialogs: true }
		);
		expect(html.match(/<img/g)).toHaveLength(2);
		expect(html).not.toMatch(/<(button|dialog)/);
		// リンクのあとの画像には付く
		expect(
			renderHtml('[a](https://example.com) ![](/files/img/a.webp)', { imageDialogs: true })
		).toContain('<dialog ');
	});

	it('imageDialogs がなければ、画像はそのまま（スライドなど）', () => {
		expect(renderHtml('![](/files/img/a.webp)')).not.toMatch(/<(button|dialog)/);
	});

	it('日付ページへのリンクはスラッシュを保ったパスになる', () => {
		expect(renderHtml('[[2026/12/11]]')).toContain('href="/2026/12/11"');
	});

	it('行き先のないリンク（タグも）は is-missing になる', () => {
		const html = renderHtml('[[ある]] [[ない]] #ある #ない', { reachable: (k) => k === 'ある' });
		expect(html).toContain('class="page-link">ある<');
		expect(html).toContain('class="page-link is-missing">ない<');
		expect(html).toContain('class="page-link">#ある<');
		expect(html).toContain('class="page-link is-missing">#ない<');
	});

	it('同じページへのリンクは最初の 1 つにだけ id を付ける（被リンクから飛んでくる先）', () => {
		const html = renderHtml(
			'- [[New Song]] と #音楽\n  - [[new_song|もう一度]] #音楽\n\n`[[コード]]`'
		);
		expect(html.match(/id="ref-new_song"/g)).toHaveLength(1);
		expect(html).toContain('<a id="ref-new_song" href="/New_Song" class="page-link">New Song</a>');
		expect(html.match(/id="ref-音楽"/g)).toHaveLength(1);
		expect(html).toContain('<a href="/new_song" class="page-link">もう一度</a>');
		expect(html).not.toContain('ref-コード');
	});

	it('描くたびに数え直す', () => {
		expect(renderHtml('[[A]]')).toContain('id="ref-a"');
		expect(renderHtml('[[A]]')).toContain('id="ref-a"');
	});

	it('生の HTML はエスケープされる', () => {
		expect(renderHtml('<script>alert(1)</script>')).not.toContain('<script>');
	});

	it('javascript: リンクは無効化される', () => {
		expect(renderHtml('[x](javascript:alert(1))')).not.toContain('href="javascript:');
	});

	it('外部リンクに rel が付く', () => {
		expect(renderHtml('https://example.com')).toContain('rel="noopener noreferrer"');
	});
});

describe('リンクカード', () => {
	const card = {
		url: 'https://example.com/a',
		title: '記事のタイトル',
		description: '説明',
		image: 'https://example.com/og.png',
		site: 'Example'
	};
	const cards = (url: string) => (url === card.url ? card : undefined);

	it('URL だけの行はカードになる（リストの項目も）', () => {
		const html = renderHtml('https://example.com/a\n\n- https://example.com/a\n  - 感想', {
			cards
		});
		expect(html.match(/class="link-card"/g)).toHaveLength(2);
		expect(html).toContain('<span class="link-card-title">記事のタイトル</span>');
		expect(html).not.toContain('<p><a class="link-card"');
	});

	it('文の中の URL や、中身が無い URL は普通のリンク', () => {
		const html = renderHtml('見た https://example.com/a\n\nhttps://example.com/b', { cards });
		expect(html).not.toContain('link-card');
		expect(html).toContain('<p><a href="https://example.com/b" rel="noopener noreferrer">');
	});

	it('カードにする URL を拾える（<…> の形も）', () => {
		const tokens = parseSource(
			'https://example.com/a\n\n<https://example.com/b>\n\n文 https://x.y/z'
		);
		expect(cardUrls(tokens)).toEqual(['https://example.com/a', 'https://example.com/b']);
	});

	it('日本語を含む URL もカードのキーがそろう', () => {
		const url = 'https://ja.wikipedia.org/wiki/ヘラクレイトス';
		expect(cardKey(url)).toBe(cardUrls(parseSource(`- ${url}`))[0]);
	});
});

describe('X のポスト', () => {
	it('[@handle](ポストの URL): で始まる引用はカードになる', () => {
		const html = renderHtml(
			'> [@ymrl](https://x.com/ymrl/status/1968818407362429243): 1 行目\n> 2 行目'
		);
		expect(html).toContain('<blockquote class="x-post">');
		expect(html).toContain('class="x-post-author"');
		expect(html).toContain('>@ymrl</a><br>');
		expect(html).toContain('1 行目<br>');
		expect(html).not.toContain(': 1 行目');
	});

	it('ふつうの引用はそのまま', () => {
		expect(renderHtml('> [@a](https://example.com): x')).toContain('<blockquote>');
	});
});
