import { env } from 'cloudflare:workers';
import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

const TYPES: Record<string, string> = {
	png: 'image/png',
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	gif: 'image/gif',
	webp: 'image/webp',
	avif: 'image/avif',
	svg: 'image/svg+xml'
};

/**
 * 本文の画像（R2 の files/ 以下）。公開ホストと編集ホストの両方から同じ URL で見える。
 * キーには中身ごとに違う ID が入っているので、ずっとキャッシュしてよい。
 */
export const GET: RequestHandler = async ({ params, request }) => {
	if (!/^[\w./-]+$/.test(params.key) || params.key.includes('..')) error(404, 'Not Found');
	const object = await env.MEDIA.get(`files/${params.key}`, {
		onlyIf: request.headers
	});
	if (!object) error(404, 'Not Found');
	const headers = new Headers({
		'cache-control': 'public, max-age=31536000, immutable',
		etag: object.httpEtag
	});
	object.writeHttpMetadata(headers);
	// cf CLI で置いたものは種類が入っていないので、拡張子から決める
	const ext = /\.([a-z0-9]+)$/i.exec(params.key)?.[1]?.toLowerCase() ?? '';
	if (!headers.get('content-type') || headers.get('content-type') === 'application/octet-stream') {
		headers.set('content-type', TYPES[ext] ?? 'application/octet-stream');
	}
	// SVG の中のスクリプトは動かさない
	headers.set('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'");
	// onlyIf が満たされなかった（If-None-Match が一致した）ときは本文がない
	if (!('body' in object)) return new Response(null, { status: 304, headers });
	return new Response(object.body, { headers });
};
