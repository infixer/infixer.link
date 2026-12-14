/**
 * pages.image（本文のいちばん最初の画像。カードのサムネと OGP の画像）がまだ無いページの分を埋める。
 *   node scripts/page-images.ts [--local] [--dry-run]
 *
 * 保存のたびに作るので、ふだんは要らない。列を足したときと、スクリプトで本文を入れたあと（Cosense からの移行など）に使う。
 * --local は手元の開発環境（.cloudflare/state）、付けなければ本番。
 */
import { firstImage } from '../src/lib/markup/summary.ts';
import { chunkBySize, cloudflare } from './lib/cloudflare.ts';

const args = process.argv.slice(2);
const cf = cloudflare({ local: args.includes('--local') });

const rows = cf.query<{ id: number; body: string }>(
	'SELECT id, body FROM pages WHERE image IS NULL'
);
const pairs = rows.map((r) => [r.id, firstImage(r.body) ?? ''] as const);
const found = pairs.filter(([, image]) => image !== '').length;
console.log(
	`${cf.local ? '手元' : '本番'}：まだ求めていないページ ${pairs.length} 件（画像あり ${found} 件・なし ${pairs.length - found} 件）`
);
if (args.includes('--dry-run') || pairs.length === 0) process.exit(0);

// 読んだあとに保存されたページは、保存のときに入っているので上書きしない（image が NULL のときだけ）
for (const chunk of chunkBySize(pairs)) {
	cf.batch([
		{
			sql: `UPDATE pages SET image = json_extract(j.value, '$[1]')
			      FROM json_each(?1) j
			      WHERE pages.id = json_extract(j.value, '$[0]') AND pages.image IS NULL`,
			params: [JSON.stringify(chunk)]
		}
	]);
}
console.log('埋めた');
