import { describe, expect, it } from 'vitest';
import { xPostReplacement } from './paste.ts';

const block = '- > [@a](https://x.com/a/status/1): 本文\n  > 2 行目';
const top = '> [@a](https://x.com/a/status/1): 本文\n> 2 行目';

describe('ポストを貼ったあと', () => {
	it('箇条書きの最後なら、同じ深さの新しい項目から書ける（空行を挟まない）', () => {
		expect(xPostReplacement(block, '- ', null)).toEqual({
			insert: `${block}\n- `,
			cursor: block.length + 3
		});
		const nested = block.replaceAll(/^/gm, '  ');
		expect(xPostReplacement(nested, '  - ', '')).toEqual({
			insert: `${nested}\n  - `,
			cursor: nested.length + 5
		});
	});

	it('すぐ下が項目なら何も足さない（項目は引用の続きにならない）', () => {
		expect(xPostReplacement(block, '- ', '- 次')).toEqual({ insert: block, cursor: block.length });
		expect(xPostReplacement(block, '- ', '  - 子')).toEqual({
			insert: block,
			cursor: block.length
		});
	});

	it('箇条書きでも、すぐ下が地の文なら空行で区切る', () => {
		expect(xPostReplacement(block, '- ', '続き')).toEqual({
			insert: `${block}\n`,
			cursor: block.length
		});
	});

	it('箇条書きの外は今までどおり空行で区切る', () => {
		expect(xPostReplacement(top, '', null)).toEqual({
			insert: `${top}\n\n`,
			cursor: top.length + 2
		});
		expect(xPostReplacement(top, '', '')).toEqual({ insert: top, cursor: top.length });
		expect(xPostReplacement(top, '', '- 項目')).toEqual({ insert: `${top}\n`, cursor: top.length });
	});
});
