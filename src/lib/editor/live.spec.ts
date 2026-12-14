import { Text } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { codeLines, standalone } from './live.ts';

/** n 行目（1 から）の URL がリンクカードになるか */
function card(lines: string[], n: number): boolean {
	const doc = Text.of(lines);
	return standalone(doc, codeLines(doc), n);
}

describe('URL だけの行をリンクカードにするか（公開側に合わせる）', () => {
	it('箇条書きの中のポストの引用の途中なら、カードにしない', () => {
		const post = [
			'- > [@a](https://x.com/a/status/1): 本文',
			'  > https://example.com',
			'  >',
			'  > 続き'
		];
		expect(card(post, 2)).toBe(false);
	});

	it('地の文のポストの引用の途中も、カードにしない', () => {
		expect(card(['> [@a](https://x.com/a/status/1): 本文', '> https://example.com'], 2)).toBe(
			false
		);
	});

	it('引用で始まる項目は新しい段落（上とはつながらない）', () => {
		expect(card(['  > 前の引用', '- > https://example.com'], 2)).toBe(true);
		expect(card(['- > https://example.com', '- > 次の項目'], 1)).toBe(true);
		expect(card(['- > https://example.com', '  > 続き'], 1)).toBe(false);
	});

	it('ふつうの項目の URL はカードのまま', () => {
		expect(card(['- 前', '- https://example.com', '- 次'], 2)).toBe(true);
	});
});
