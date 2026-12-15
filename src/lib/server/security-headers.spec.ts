import { describe, expect, it } from 'vitest';
import { httpsRedirect, setSecurityHeaders } from './security-headers.ts';

describe('setSecurityHeaders', () => {
	it('https では HSTS を含むすべてのヘッダーを付ける', () => {
		const headers = new Headers();
		setSecurityHeaders(headers, new URL('https://infixer.link/'));
		expect(Object.fromEntries(headers)).toEqual({
			'x-content-type-options': 'nosniff',
			'referrer-policy': 'strict-origin-when-cross-origin',
			'x-frame-options': 'DENY',
			'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
			'cross-origin-opener-policy': 'same-origin-allow-popups',
			'strict-transport-security': 'max-age=31536000'
		});
	});

	it('http（開発サーバー）では HSTS を付けない', () => {
		const headers = new Headers();
		setSecurityHeaders(headers, new URL('http://localhost:5173/'));
		expect(headers.has('strict-transport-security')).toBe(false);
		expect(headers.get('x-frame-options')).toBe('DENY');
	});
});

describe('httpsRedirect', () => {
	it('本番のホストへの http は、パスと検索語をそのままに https へ送る', () => {
		const response = httpsRedirect(new URL('http://infixer.link/search?q=%E3%81%82'));
		expect(response?.status).toBe(301);
		expect(response?.headers.get('location')).toBe('https://infixer.link/search?q=%E3%81%82');
		// あとでヘッダーを足せる（Response.redirect() だと足せない）
		response?.headers.set('x-frame-options', 'DENY');
	});

	it('https と手元のホストは送らない', () => {
		expect(httpsRedirect(new URL('https://infixer.link/'))).toBeNull();
		expect(httpsRedirect(new URL('http://localhost:5173/'))).toBeNull();
		expect(httpsRedirect(new URL('http://edit.localhost:5173/'))).toBeNull();
		expect(httpsRedirect(new URL('http://127.0.0.1:8787/'))).toBeNull();
	});
});
