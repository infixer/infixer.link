import { describe, expect, it } from 'vitest';
import { collectImageUrls, convertCosensePage } from './cosense.ts';

const convert = (lines: string[]) =>
	convertCosensePage(['タイトル', ...lines], {
		project: 'me',
		image: (url) => (url.includes('scrapbox.io/files') ? '/files/cosense/a.jpg' : null),
		icon: (name) => (name === 'me' ? '/files/gyazo/me.png' : null)
	});

describe('convertCosensePage', () => {
	it('リンクと装飾', () => {
		expect(convert(['[ページ] と [[強調]] と [* 太字] と [/ 斜体] と [- 打消し]'])).toBe(
			'[[ページ]] と **強調** と **太字** と *斜体* と ~~打消し~~\n'
		);
	});

	it('URL の書き方', () => {
		expect(
			convert([
				'[https://example.com/a 記事 | サイト]',
				'[タイトル https://example.com/b]',
				'[https://example.com/c]',
				'https://example.com/d_e'
			])
		).toBe(
			'[記事 | サイト](https://example.com/a)\n[タイトル](https://example.com/b)\n<https://example.com/c>\nhttps://example.com/d_e\n'
		);
	});

	it('画像は差し替え、Gyazo は画像の URL にする', () => {
		expect(
			convert([
				'[https://scrapbox.io/files/x.jpg]',
				'[https://gyazo.com/0123456789abcdef0123456789abcdef]'
			])
		).toBe(
			'![](/files/cosense/a.jpg)\n![](https://i.gyazo.com/0123456789abcdef0123456789abcdef.png)\n'
		);
	});

	it('X のポストの引用。複数行は 1 つの引用、画像も出す', () => {
		expect(convert(['\t>[https://x.com/a/status/1 @a]: 本文'])).toBe(
			'- > [@a](https://x.com/a/status/1): 本文\n'
		);
		expect(
			convert([
				'\t>[https://x.com/a/status/1 @a]: 1行目',
				' >2行目',
				' >[https://pbs.twimg.com/media/X?format=webp&name=large]',
				' \tコメント',
				'\t>別の引用'
			])
		).toBe(
			'- > [@a](https://x.com/a/status/1): 1行目\n  > 2行目\n  > ![](https://pbs.twimg.com/media/X?format=webp&name=large)\n  - コメント\n- > 別の引用\n'
		);
	});

	it('インデントは箇条書き。急に深くならない', () => {
		expect(convert(['親', '\t子', '\t\t孫', '\t\t\t\tひ孫', '戻る'])).toBe(
			'親\n\n- 子\n  - 孫\n    - ひ孫\n\n戻る\n'
		);
		expect(convert(['\t\t\t深い'])).toBe('- 深い\n');
	});

	it('画像のあるアイコンは小さな画像', () => {
		expect(convert(['コメント[me.icon]'])).toBe('コメント![me.icon](/files/gyazo/me.png)\n');
	});

	it('見出し・アイコン・数式・ほかのプロジェクト', () => {
		expect(
			convert([
				'[*** 大見出し]',
				'[** 小見出し]',
				'コメント[rkasu.icon]',
				'[$ x^2]',
				'[/me/自分]',
				'[/other/よそ]'
			])
		).toBe(
			'## 大見出し\n\n### 小見出し\n\nコメント[[rkasu]]\n`x^2`\n[[自分]]\n[/other/よそ](https://scrapbox.io/other/%E3%82%88%E3%81%9D)\n'
		);
	});

	it('Markdown として別の意味になる文字をエスケープ', () => {
		expect(
			convert([
				'a*b*c __init__',
				'# 見出しではない',
				'1. 番号ではない',
				'- 箇条書きではない',
				'#タグ_名'
			])
		).toBe(
			'a\\*b\\*c \\_\\_init\\_\\_\n\\# 見出しではない\n1\\. 番号ではない\n\\- 箇条書きではない\n#タグ_名\n'
		);
	});

	it('引用は前後を空行で区切る（続きの行が引用に吸い込まれないように）', () => {
		expect(convert(['>引用1', '>引用2', '地の文'])).toBe('> 引用1\n> 引用2\n\n地の文\n');
	});

	it('コードと表', () => {
		expect(convert(['code:a.ts', ' const a = 1;', '  b();', '後'])).toBe(
			'`a.ts`\n```ts\nconst a = 1;\n b();\n```\n\n後\n'
		);
		expect(convert(['\tcode:css', '\t\t.a {}'])).toBe('```css\n.a {}\n```\n');
		expect(convert(['code:ts', ' a', ' ', '   b', '', '後'])).toBe('```ts\na\n\n  b\n```\n\n後\n');
		expect(convert(['table:表', ' a\tb', ' 1\t2|3'])).toBe(
			'**表**\n\n| a | b |\n| --- | --- |\n| 1 | 2\\|3 |\n'
		);
	});

	it('コードの中は変換しない', () => {
		expect(convert(['`[x] *y*` と [x]'])).toBe('`[x] *y*` と [[x]]\n');
	});

	it('入れ子の括弧', () => {
		expect(convert(['\t[- [https://e.com/a タイトル]]'])).toBe(
			'- ~~[タイトル](https://e.com/a)~~\n'
		);
	});
});

describe('collectImageUrls', () => {
	it('画像の URL だけを集める（1 行目のタイトルは見ない）', () => {
		expect(
			collectImageUrls([
				'https://e.com/title.png',
				'[https://scrapbox.io/files/x.jpg] https://e.com/a',
				'[https://gyazo.com/0123456789abcdef0123456789abcdef]'
			])
		).toEqual([
			'https://scrapbox.io/files/x.jpg',
			'https://gyazo.com/0123456789abcdef0123456789abcdef'
		]);
	});
});
