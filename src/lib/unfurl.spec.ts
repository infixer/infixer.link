import { describe, expect, it } from 'vitest';
import { parseHead, unfurl } from './unfurl.ts';

describe('parseHead', () => {
	it('OGP を優先し、相対の画像 URL を絶対にする', () => {
		const html = `<html><head><title>タグ &amp; タイトル</title>
			<meta property="og:title" content="OG のタイトル">
			<meta name="description" content='説明&#x3002;'>
			<meta property="og:image" content="/img/og.png">
			<meta property="og:site_name" content="サイト">
			</head><body><meta property="og:title" content="本文の中は見ない"></body></html>`;
		expect(parseHead(html, 'https://www.example.com/a/b')).toEqual({
			title: 'OG のタイトル',
			description: '説明。',
			image: 'https://www.example.com/img/og.png',
			site: 'サイト'
		});
	});

	it('OGP が無ければ <title> とドメイン。http の画像は https にする', () => {
		const html =
			'<head><title>\n  ただの  ページ </title><meta name="twitter:image" content="http://cdn.example.com/x.jpg"></head>';
		expect(parseHead(html, 'https://www.example.com/')).toEqual({
			title: 'ただの ページ',
			description: '',
			image: 'https://cdn.example.com/x.jpg',
			site: 'example.com'
		});
	});
});

describe('unfurl', () => {
	it('YouTube は HTML を取らず oEmbed から作る', async () => {
		const asked: string[] = [];
		const fetcher = (async (input: string) => {
			asked.push(String(input));
			return Response.json({
				title: '動画のタイトル',
				author_name: 'チャンネル',
				thumbnail_url: 'https://i.ytimg.com/vi/abc/hqdefault.jpg'
			});
		}) as typeof fetch;
		const card = await unfurl('https://youtu.be/abc?si=x', fetcher);
		expect(asked).toEqual([
			'https://www.youtube.com/oembed?url=https%3A%2F%2Fyoutu.be%2Fabc%3Fsi%3Dx&format=json'
		]);
		expect(card).toEqual({
			url: 'https://youtu.be/abc?si=x',
			title: '動画のタイトル',
			description: 'チャンネル',
			image: 'https://i.ytimg.com/vi/abc/hqdefault.jpg',
			site: 'YouTube'
		});
	});

	it('PDF はファイル名のカード', async () => {
		const fetcher = (async () =>
			new Response('%PDF-1.7', { headers: { 'content-type': 'application/pdf' } })) as typeof fetch;
		const card = await unfurl('https://www.example.go.jp/docs/%E8%B3%87%E6%96%99.pdf', fetcher);
		expect(card).toMatchObject({ title: '資料.pdf', description: 'PDF', site: 'example.go.jp' });
	});

	it('HTML でも PDF でもなければ取れない', async () => {
		const fetcher = (async () =>
			new Response('{}', { headers: { 'content-type': 'application/json' } })) as typeof fetch;
		expect(await unfurl('https://example.com/api', fetcher)).toBeNull();
	});
});
