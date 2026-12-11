import { describe, expect, it } from 'vitest';
import { splitByWords } from './highlight.ts';

describe('splitByWords', () => {
	it('検索語（大文字小文字を問わない）を切り出す', () => {
		expect(splitByWords('Svelte と svelte.dev', ['svelte'])).toEqual([
			{ text: 'Svelte', hit: true },
			{ text: ' と ', hit: false },
			{ text: 'svelte', hit: true },
			{ text: '.dev', hit: false }
		]);
	});
	it('正規表現の記号はそのまま探す', () => {
		expect(splitByWords('a+b', ['+'])).toEqual([
			{ text: 'a', hit: false },
			{ text: '+', hit: true },
			{ text: 'b', hit: false }
		]);
	});
});
