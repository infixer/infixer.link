const ONE_YEAR = 60 * 60 * 24 * 365;

/** このサイトでは使わない端末の機能。ページの中からもよそのページからも使わせない */
const DENIED_FEATURES = ['camera', 'microphone', 'geolocation', 'payment', 'usb'];

/** 手元で動かすときのホスト（開発サーバーもプレビューも http なので、https へ送らない） */
function isLocalHost(hostname: string): boolean {
	return (
		hostname === 'localhost' ||
		hostname.endsWith('.localhost') ||
		hostname === '127.0.0.1' ||
		hostname === '[::1]'
	);
}

/**
 * http で来たら、同じ URL の https へ送る。HSTS は https で一度開いたブラウザーにしか効かないので、
 * 初めて http のリンクから来た人もここで https に移す。送らなくてよければ null
 */
export function httpsRedirect(url: URL): Response | null {
	if (url.protocol !== 'http:' || isLocalHost(url.hostname)) return null;
	const target = new URL(url);
	target.protocol = 'https:';
	// Response.redirect() はヘッダーを変えられない応答になるので、自分で組み立てる（あとでヘッダーを足すため）
	return new Response(null, { status: 301, headers: { location: target.href } });
}

/**
 * どちらのホストのどの応答にも付ける、安全のためのヘッダー。
 * https のときだけ HSTS を付ける（http の開発サーバーでは意味がない）
 */
export function setSecurityHeaders(headers: Headers, url: URL): void {
	headers.set('x-content-type-options', 'nosniff');
	headers.set('referrer-policy', 'strict-origin-when-cross-origin');
	// よそのページの iframe に入れさせない。新しいブラウザーは CSP の frame-ancestors 'none' で止まる。これは古いブラウザー向け
	headers.set('x-frame-options', 'DENY');
	headers.set('permissions-policy', DENIED_FEATURES.map((name) => `${name}=()`).join(', '));
	// よそのページが window.open で開いても、こちらのページを操作できないようにする（自分で開くポップアップは縛らない）
	headers.set('cross-origin-opener-policy', 'same-origin-allow-popups');
	if (url.protocol === 'https:') {
		// 1 年間は https だけで開く。includeSubDomains は付けない（ほかのサブドメインまで縛らない）
		headers.set('strict-transport-security', `max-age=${ONE_YEAR}`);
	}
}
