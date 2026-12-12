import { describe, expect, it } from 'vitest';
import { parseTheme } from '../theme.ts';
import { backPath, themeCookie, themeCookieDomain } from './theme.ts';

describe('parseTheme', () => {
	it('light と dark だけを固定として受け取り、それ以外はシステムの設定に従う', () => {
		expect(parseTheme('light')).toBe('light');
		expect(parseTheme('dark')).toBe('dark');
		expect(parseTheme('system')).toBeNull();
		expect(parseTheme(undefined)).toBeNull();
		expect(parseTheme('Dark')).toBeNull();
	});
});

describe('themeCookieDomain', () => {
	it('公開と編集のホストで同じドメインに置く', () => {
		expect(themeCookieDomain('infixer.link')).toBe('infixer.link');
		expect(themeCookieDomain('edit.infixer.link')).toBe('infixer.link');
	});

	it('ローカル開発では Domain を付けない', () => {
		expect(themeCookieDomain('localhost')).toBeUndefined();
		expect(themeCookieDomain('edit.localhost')).toBeUndefined();
	});
});

describe('backPath', () => {
	const base = new URL('https://infixer.link/theme');

	it('同じサイトのパスとクエリに戻す', () => {
		expect(backPath('/2026/12/12', base)).toBe('/2026/12/12');
		expect(backPath('/search?q=a%20b', base)).toBe('/search?q=a%20b');
		expect(backPath('/calendar/2026/12#x', base)).toBe('/calendar/2026/12');
	});

	it('よそのサイトや変な値はトップに戻す', () => {
		expect(backPath('//evil.example/', base)).toBe('/');
		expect(backPath('/\\evil.example/', base)).toBe('/');
		expect(backPath('https://evil.example/', base)).toBe('/');
		expect(backPath(null, base)).toBe('/');
		expect(backPath('', base)).toBe('/');
	});
});

describe('themeCookie', () => {
	it('本番では両方のホストで読めるドメインに 1 年置く', () => {
		expect(themeCookie('dark', new URL('https://edit.infixer.link/theme'))).toBe(
			'theme=dark; Max-Age=31536000; Path=/; Domain=infixer.link; HttpOnly; SameSite=Lax; Secure'
		);
	});

	it('システムの設定に戻すときは消す。ローカルは Domain も Secure も付けない', () => {
		expect(themeCookie(null, new URL('http://localhost:5173/theme'))).toBe(
			'theme=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax'
		);
	});
});
