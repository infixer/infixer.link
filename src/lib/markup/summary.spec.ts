import { describe, expect, it } from 'vitest';
import { summarize } from './summary.ts';

describe('summarize', () => {
	it('記号を剥がして 1 行にする', () => {
		const s = summarize(
			'# 見出し\n- [[ページ]] と [[a|表示名]]\n> **引用** #タグ\n```js\ncode\n```'
		);
		expect(s.text).toBe('見出し ページ と 表示名 引用 #タグ code');
		expect(s.image).toBeNull();
	});
	it('最初の画像を拾う（https のみ）', () => {
		expect(summarize('a ![x](https://e.com/a.png) b').image).toBe('https://e.com/a.png');
		expect(summarize('see https://e.com/b.JPG?w=1 ok').image).toBe('https://e.com/b.JPG?w=1');
		expect(summarize('![x](http://e.com/a.png)').image).toBeNull();
	});
	it('URL は本文から消し、長い本文は省略する', () => {
		expect(summarize('読む https://example.com/x 面白い').text).toBe('読む 面白い');
		expect(summarize('あ'.repeat(200), 10).text).toBe(`${'あ'.repeat(10)}…`);
	});
});
