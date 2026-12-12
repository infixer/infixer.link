import { describe, expect, it } from 'vitest';
import { fetchXPost, parseStatusUrl, toXPost, xPostMarkdown } from './x-post.ts';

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

	const post = toXPost({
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
