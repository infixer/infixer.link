import { describe, expect, it } from 'vitest';
import { pathToTitle, titleKey, titleToPath } from './title.ts';

describe('titleKey', () => {
	it('大文字小文字・空白と _ を同一視する', () => {
		expect(titleKey(' Hello_World ')).toBe(titleKey('hello  world'));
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
