import { describe, expect, it } from 'vitest';
import { titleKey } from '../title.ts';
import { renameLinks } from './rename.ts';

const from = titleKey('Old Name');

describe('renameLinks', () => {
	it('[[ ]] と表示名つきリンクを書き換える（大文字小文字・_ を問わない）', () => {
		expect(renameLinks('[[Old Name]] と [[old_name|あれ]] と [[Other]]', from, 'New')).toBe(
			'[[New]] と [[New|あれ]] と [[Other]]'
		);
	});
	it('#タグも書き換える。空白は _ に、使えない文字があれば [[ ]] に', () => {
		const key = titleKey('old');
		expect(renameLinks('#old と #older', key, 'new name')).toBe('#new_name と #older');
		expect(renameLinks('- #old', key, 'a#b')).toBe('- [[a#b]]');
	});
	it('コードの中と URL の # は書き換えない', () => {
		const key = titleKey('old');
		const src = '`[[old]]` [[old]]\n```\n[[old]]\n```\nhttps://e.com/#old';
		expect(renameLinks(src, key, 'new')).toBe(
			'`[[old]]` [[new]]\n```\n[[old]]\n```\nhttps://e.com/#old'
		);
	});
});
