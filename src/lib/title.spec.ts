import { describe, expect, it } from 'vitest';
import { anchorKey, linkAnchor, linkHref, pathToTitle, titleKey, titleToPath } from './title.ts';

describe('titleKey', () => {
	it('大文字小文字・空白と _ を同一視する', () => {
		expect(titleKey(' Hello_World ')).toBe(titleKey('hello  world'));
	});
});

describe('linkAnchor / linkHref / anchorKey', () => {
	it('id は空白を _ にしたキー、飛び先はリンク元のパス + #id', () => {
		expect(linkAnchor('new song')).toBe('ref-new_song');
		expect(linkHref('2026/12/14', 'new song')).toBe('/2026/12/14#ref-new_song');
		expect(linkHref('メモ', '牛乳')).toBe(`/%E3%83%A1%E3%83%A2#${encodeURIComponent('ref-牛乳')}`);
	});
	it('ハッシュからキーに戻せる（エンコードされていてもいなくても）', () => {
		expect(anchorKey('#ref-new_song')).toBe('new song');
		expect(anchorKey(`#${encodeURIComponent('ref-牛乳 100%')}`)).toBe('牛乳 100%');
		expect(anchorKey('#ref-牛乳')).toBe('牛乳');
		expect(anchorKey(new URL(`https://x.test${linkHref('a', 'c# 入門')}`).hash)).toBe('c# 入門');
	});
	it('ref- の形でなければ null', () => {
		expect(anchorKey('')).toBeNull();
		expect(anchorKey('#backlinks-heading')).toBeNull();
		expect(anchorKey('#ref-')).toBeNull();
		expect(anchorKey('#ref-%E3')).toBeNull();
	});
});

describe('titleToPath / pathToTitle', () => {
	it('空白は _ に、/ はそのまま', () => {
		expect(titleToPath('New Song')).toBe('/New_Song');
		expect(titleToPath('2026/12/11')).toBe('/2026/12/11');
		expect(titleToPath('a?b#c')).toBe('/a%3Fb%23c');
	});
	it('往復できる', () => {
		expect(pathToTitle('New_Song')).toBe('New Song');
	});
});

import { isUntitled, titleProblem } from './title.ts';

describe('titleProblem', () => {
	it('使えるタイトル', () => {
		expect(titleProblem('Svelte')).toBeNull();
		expect(titleProblem('2026/12/11')).toBeNull();
		expect(titleProblem('searching')).toBeNull();
	});
	it('使えないタイトル', () => {
		expect(titleProblem('  ')).not.toBeNull();
		expect(titleProblem('a [b]')).not.toBeNull();
		expect(titleProblem('a|b')).not.toBeNull();
		expect(titleProblem('a//b')).not.toBeNull();
		expect(titleProblem('Calendar/2026')).not.toBeNull();
		expect(titleProblem('Private/講義メモ')).not.toBeNull();
		expect(titleProblem('privateな話')).toBeNull();
		expect(titleProblem('search')).not.toBeNull();
		expect(titleProblem('RSS.xml')).not.toBeNull();
		expect(titleProblem('RSS')).toBeNull();
	});
	it('仮の名前を見分ける', () => {
		expect(isUntitled('無題 2026-12-11 20:30')).toBe(true);
		expect(isUntitled('無題 2026-12-11 20:30 (2)')).toBe(true);
		expect(isUntitled('無題のメモ')).toBe(false);
	});
});
