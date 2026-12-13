import { Text } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { findPageLink } from './live.ts';

/** 見つかった範囲の文字（なければ null） */
function found(text: string, key: string): string | null {
	const doc = Text.of(text.split('\n'));
	const link = findPageLink(doc, key);
	return link ? doc.sliceString(link.from, link.to) : null;
}

describe('findPageLink', () => {
	it('最初のリンクの、見えている文字の範囲を返す', () => {
		const text = 'はじめに\n- [[New Song|新曲]] を聴いた\n- [[new_song]] もう一度';
		const doc = Text.of(text.split('\n'));
		const link = findPageLink(doc, 'new song')!;
		expect(doc.sliceString(link.from, link.to)).toBe('新曲');
		expect(doc.lineAt(link.from).number).toBe(2);
	});

	it('#タグも見る', () => {
		expect(found('今日は #音楽 の話', '音楽')).toBe('#音楽');
	});

	it('コードの中は数えない', () => {
		const text = '```\n[[A]]\n```\n`[[A]]` と [[A]]';
		const doc = Text.of(text.split('\n'));
		const link = findPageLink(doc, 'a')!;
		expect(doc.lineAt(link.from).number).toBe(4);
		expect(doc.sliceString(link.from, link.to)).toBe('A');
	});

	it('見つからなければ null', () => {
		expect(found('[[B]] #C', 'a')).toBeNull();
		expect(found('a#A', 'a')).toBeNull();
	});
});
