import { describe, expect, it } from 'vitest';
import { extractLinks, renderHtml } from './index.ts';

describe('extractLinks', () => {
	it('[[ ]] と #タグ を重複なしで拾う', () => {
		const src = '- [[サカナクション]] よかった\n  - [[サカナクション|サカナ]] #音楽 [[New Song]]';
		expect(extractLinks(src)).toEqual([
			{ key: 'サカナクション', title: 'サカナクション' },
			{ key: '音楽', title: '音楽' },
			{ key: 'new song', title: 'New Song' }
		]);
	});

	it('コード内のリンク記法は無視する', () => {
		expect(extractLinks('`[[nope]]`\n\n```\n[[nope2]] #nope3\n```')).toEqual([]);
	});

	it('URL の # や文中の # はタグにしない', () => {
		expect(extractLinks('https://example.com/#hash a#b')).toEqual([]);
	});
});

describe('renderHtml', () => {
	it('日付ページへのリンクはスラッシュを保ったパスになる', () => {
		expect(renderHtml('[[2026/12/11]]')).toContain('href="/2026/12/11"');
	});

	it('存在しないページは is-missing になる', () => {
		const html = renderHtml('[[ある]] [[ない]]', { exists: (k) => k === 'ある' });
		expect(html).toContain('class="page-link">ある<');
		expect(html).toContain('class="page-link is-missing">ない<');
	});

	it('生の HTML はエスケープされる', () => {
		expect(renderHtml('<script>alert(1)</script>')).not.toContain('<script>');
	});

	it('javascript: リンクは無効化される', () => {
		expect(renderHtml('[x](javascript:alert(1))')).not.toContain('href="javascript:');
	});

	it('外部リンクに rel が付く', () => {
		expect(renderHtml('https://example.com')).toContain('rel="noopener noreferrer"');
	});
});
