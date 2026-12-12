/**
 * リンクカード（URL だけの行）の中身を、全ページ分まとめて取って D1 に入れる。
 *   node scripts/link-cards.ts [--local] [--retry] [--reuse-local]
 *
 * ふだんは編集画面で開いたときに取る（/api/cards）。Cosense から移したページのように、
 * まだ開いていないページの分をここで取る。
 * --retry       前に取れなかった URL も取り直す
 * --reuse-local 本番に入れるとき、手元の D1 にもう取ってあるものはそれを使う（同じサイトに何度も取りに行かない）
 */
import { cardUrls, parseSource } from '../src/lib/markup/index.ts';
import { UPSERT_CARDS } from '../src/lib/server/link-cards.ts';
import { unfurl, type LinkCard } from '../src/lib/unfurl.ts';
import { chunkBySize, cloudflare, pool, sleep } from './lib/cloudflare.ts';

const args = process.argv.slice(2);
const cf = cloudflare({ local: args.includes('--local') });

const urls = new Set<string>();
for (const { body } of cf.query<{ body: string }>('SELECT body FROM pages')) {
	for (const url of cardUrls(parseSource(body))) urls.add(url);
}
const known = new Map(
	cf.query<{ url: string; ok: number }>('SELECT url, ok FROM link_cards').map((r) => [r.url, r.ok])
);
let todo = [...urls].filter(
	(u) => !known.has(u) || (args.includes('--retry') && known.get(u) === 0)
);
console.log(`URL だけの行 ${urls.size} 件 / 取ってある ${known.size} 件 / 取る ${todo.length} 件`);

const results: (LinkCard & { ok: number })[] = [];
if (!cf.local && args.includes('--reuse-local')) {
	const cached = new Map(
		cloudflare({ local: true })
			.query<LinkCard & { ok: number }>(
				'SELECT url, title, description, image, site, ok FROM link_cards'
			)
			.map((r) => [r.url, r])
	);
	for (const url of todo.filter((u) => cached.has(u))) results.push(cached.get(url)!);
	todo = todo.filter((u) => !cached.has(u));
	console.log(`手元から ${results.length} 件 / 取りに行く ${todo.length} 件`);
}
// 同じサイトへは 1 件ずつ、間を空けて（まとめて取りに行くと機械からのアクセスとして止められる）
const byHost = Map.groupBy(todo, (u) => {
	const host = new URL(u).hostname.replace(/^(?:www|m)\./, '');
	return host === 'youtu.be' ? 'youtube.com' : host;
});
await pool([...byHost.values()], 8, async (list) => {
	for (const url of list) {
		const card = await unfurl(url);
		results.push(
			card ? { ...card, ok: 1 } : { url, title: '', description: '', image: '', site: '', ok: 0 }
		);
		if (results.length % 100 === 0) console.log(`${results.length} / ${todo.length}`);
		await sleep(500);
	}
});

const now = String(Date.now());
for (const chunk of chunkBySize(results)) {
	cf.batch([{ sql: UPSERT_CARDS, params: [JSON.stringify(chunk), now] }]);
}
const ok = results.filter((r) => r.ok).length;
console.log(`完了（取れた ${ok} 件 / 取れなかった ${results.length - ok} 件）`);
for (const failed of results.filter((r) => !r.ok).slice(0, 20)) {
	console.log('  取れなかった', failed.url);
}
