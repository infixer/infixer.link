import { describe, expect, it } from 'vitest';
import type { NewPageRow } from './db.ts';
import { renderFeed } from './feed.ts';

const ORIGIN = 'https://infixer.link';
const row = (over: Partial<NewPageRow> = {}): NewPageRow => ({
	id: 1,
	title: 'ページ',
	created_at: Date.UTC(2026, 11, 22, 5, 0, 0),
	head: '本文',
	...over
});
const count = (text: string, part: string) => text.split(part).length - 1;
const guid = (r: NewPageRow) => /<guid[^>]*>(.*)<\/guid>/.exec(renderFeed([r], ORIGIN))?.[1];

describe('renderFeed', () => {
	it('タイトル・URL・作った日時・本文の冒頭を載せる', () => {
		const feed = renderFeed(
			[row({ title: 'New Song', head: '# 見出し\n[[B|リンク]]の話' })],
			ORIGIN
		);
		expect(feed).toContain('<title>New Song</title>');
		expect(feed).toContain('<link>https://infixer.link/New_Song</link>');
		expect(feed).toContain('<pubDate>Tue, 22 Dec 2026 05:00:00 GMT</pubDate>');
		expect(feed).toContain('<description>見出し リンクの話</description>');
	});

	it('名前を変えても ID は変わらず、id が使い回されても別の ID になる', () => {
		expect(guid(row({ title: '新しい名前' }))).toBe(guid(row()));
		expect(guid(row({ created_at: 1 }))).not.toBe(guid(row()));
	});

	it('仮の名前のページは載せない', () => {
		const feed = renderFeed([row({ title: '無題 2026-12-11 20:30' }), row({ id: 2 })], ORIGIN);
		expect(count(feed, '<item>')).toBe(1);
		expect(feed).not.toContain('無題');
	});

	it('XML に書けない文字で壊れない', () => {
		const feed = renderFeed([row({ title: 'A & <B> "C"', head: 'x\u0008y <script> & z' })], ORIGIN);
		expect(feed).toContain('<title>A &amp; &lt;B&gt; &quot;C&quot;</title>');
		expect(feed).toContain('<description>x y &lt;script&gt; &amp; z</description>');
	});

	it('本文が画像だけなら、説明を付けない', () => {
		const feed = renderFeed([row({ head: '![](/files/img/a.webp)' })], ORIGIN);
		// チャンネルの説明だけ
		expect(count(feed, '<description>')).toBe(1);
	});
});
