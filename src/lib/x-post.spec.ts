import { describe, expect, it } from 'vitest';
import {
	fetchXPost,
	fromFxTwitter,
	fromSyndication,
	fromVxTwitter,
	parseStatusUrl,
	xPostMarkdown
} from './x-post.ts';

describe('X のポスト', () => {
	it('ポストの URL を見分ける', () => {
		expect(parseStatusUrl('https://x.com/ymrl/status/1968818407362429243')).toEqual({
			handle: 'ymrl',
			id: '1968818407362429243'
		});
		expect(parseStatusUrl('https://twitter.com/a_b/status/1/photo/1')).toEqual({
			handle: 'a_b',
			id: '1'
		});
		expect(parseStatusUrl('https://x.com/ymrl')).toBeNull();
	});

	const post = fromSyndication({
		id_str: '1',
		text: 'できた #タグ *強調* &amp; https://t.co/aaa\n2 行目 https://t.co/media',
		created_at: '2025-09-18T23:24:21.000Z',
		user: { screen_name: 'someone', name: '誰か' },
		entities: {
			urls: [{ url: 'https://t.co/aaa', expanded_url: 'https://example.com/a_b' }],
			media: [{ url: 'https://t.co/media' }]
		},
		mediaDetails: [{ media_url_https: 'https://pbs.twimg.com/media/X.jpg' }]
	})!;

	it('t.co を元の URL に戻し、画像の t.co は消す', () => {
		expect(post.text).toBe('できた #タグ *強調* & https://example.com/a_b\n2 行目');
		expect(post.images).toEqual(['https://pbs.twimg.com/media/X.jpg']);
	});

	it('syndication には User-Agent を付けて取りに行く（無いと 400 になる）', async () => {
		const seen: Headers[] = [];
		const fetcher = (async (_url: string | URL | Request, init?: RequestInit) => {
			seen.push(new Headers(init?.headers));
			return Response.json({ id_str: '1', text: 'hi', user: { screen_name: 'a', name: 'A' } });
		}) as typeof fetch;
		const got = await fetchXPost('https://x.com/a/status/1', fetcher);
		expect(got?.text).toBe('hi');
		expect(seen[0].get('user-agent')).toMatch(/infixer\.link/);
	});

	it('FxTwitter の JSON をポストにする（画像の ?name= は外し、動画はサムネイル）', () => {
		expect(
			fromFxTwitter({
				code: 200,
				status: {
					id: '1',
					text: '本文 & https://example.com/a\n',
					created_timestamp: 1797591391,
					author: { screen_name: 'someone', name: '誰か' },
					media: {
						all: [
							{
								type: 'photo',
								url: 'https://pbs.twimg.com/media/X.jpg?name=orig',
								thumbnail_url: null
							},
							{
								type: 'video',
								url: 'https://video.twimg.com/amplify_video/1/vid/v.mp4?tag=29',
								thumbnail_url: 'https://pbs.twimg.com/amplify_video_thumb/1/img/T.jpg'
							}
						]
					}
				}
			})
		).toEqual({
			url: 'https://x.com/someone/status/1',
			handle: 'someone',
			name: '誰か',
			text: '本文 & https://example.com/a',
			images: [
				'https://pbs.twimg.com/media/X.jpg',
				'https://pbs.twimg.com/amplify_video_thumb/1/img/T.jpg'
			],
			created: '2026-12-18T10:56:31.000Z'
		});
	});

	it('FxTwitter で消された・鍵のポストは null', () => {
		expect(fromFxTwitter({ code: 404, status: null })).toBeNull();
		expect(
			fromFxTwitter({
				code: 401,
				status: { type: 'tombstone', reason: 'private', message: 'This post is unavailable.' }
			})
		).toBeNull();
	});

	it('VxTwitter の JSON をポストにする', () => {
		expect(
			fromVxTwitter({
				tweetID: '1',
				text: '本文',
				date_epoch: 1797591391,
				user_screen_name: 'someone',
				user_name: '誰か',
				media_extended: [
					{
						type: 'image',
						url: 'https://pbs.twimg.com/media/X.jpg',
						thumbnail_url: 'https://pbs.twimg.com/media/X.jpg'
					},
					{
						type: 'video',
						url: 'https://video.twimg.com/amplify_video/1/vid/v.mp4',
						thumbnail_url: 'https://pbs.twimg.com/amplify_video_thumb/1/img/T.jpg'
					}
				]
			})
		).toEqual({
			url: 'https://x.com/someone/status/1',
			handle: 'someone',
			name: '誰か',
			text: '本文',
			images: [
				'https://pbs.twimg.com/media/X.jpg',
				'https://pbs.twimg.com/amplify_video_thumb/1/img/T.jpg'
			],
			created: '2026-12-18T10:56:31.000Z'
		});
	});

	it('syndication が断ったら FxTwitter、それもだめなら VxTwitter から取る', async () => {
		const seen: string[] = [];
		const fetcher = (async (input: string | URL | Request) => {
			const url = String(input);
			seen.push(url.split('?')[0]);
			if (url.startsWith('https://cdn.syndication.twimg.com/')) {
				return Response.json({ error: 'Forbidden.' }, { status: 403 });
			}
			if (url.startsWith('https://api.fxtwitter.com/')) {
				return Response.json({ code: 404, status: null }, { status: 404 });
			}
			return Response.json({ tweetID: '1', text: 'hi', user_screen_name: 'a', user_name: 'A' });
		}) as typeof fetch;
		const got = await fetchXPost('https://x.com/a/status/1', fetcher);
		expect(got?.text).toBe('hi');
		expect(seen).toEqual([
			'https://cdn.syndication.twimg.com/tweet-result',
			'https://api.fxtwitter.com/2/status/1',
			'https://api.vxtwitter.com/Twitter/status/1'
		]);
	});

	it('取れたところで止め、残りには聞かない', async () => {
		const seen: string[] = [];
		const fetcher = (async (input: string | URL | Request) => {
			const url = String(input);
			seen.push(url);
			if (url.startsWith('https://cdn.syndication.twimg.com/')) {
				return new Response('', { status: 403 });
			}
			return Response.json({
				code: 200,
				status: { id: '1', text: 'hi', author: { screen_name: 'a', name: 'A' } }
			});
		}) as typeof fetch;
		expect((await fetchXPost('https://x.com/a/status/1', fetcher))?.text).toBe('hi');
		expect(seen).toHaveLength(2);
	});

	it('どこからも取れなければ null（VxTwitter は見つからないとき 200 で HTML を返す）', async () => {
		const fetcher = (async (input: string | URL | Request) => {
			if (String(input).startsWith('https://api.vxtwitter.com/')) {
				return new Response('<!DOCTYPE html><html></html>', {
					headers: { 'content-type': 'text/html' }
				});
			}
			return new Response('', { status: 404 });
		}) as typeof fetch;
		expect(await fetchXPost('https://x.com/a/status/1', fetcher)).toBeNull();
	});

	it('引用ブロックにする（記法は打ち消し、URL はそのまま。リストの中なら字下げ）', () => {
		expect(xPostMarkdown(post, '- ')).toBe(
			[
				'- > [@someone](https://x.com/someone/status/1): できた \\#タグ \\*強調\\* & https://example.com/a_b',
				'  > 2 行目',
				'  > ![](https://pbs.twimg.com/media/X.jpg)'
			].join('\n')
		);
	});
});
