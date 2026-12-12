/**
 * OGP 画像がまだ無いページの分を、手元（Node）でまとめて作って R2 に置く。
 *   node scripts/og-backfill.ts [--local] [--dry-run]
 *
 * 画像は編集画面でページを開いたときにも作られる（Editor.svelte の ensureOg）。
 * Cosense から移したページのように、まだ開いていないページの分をここで作る。
 * デザインを変えて OG_VERSION を上げたときも、これで全ページ分を作り直せる。
 */
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SITE_NAME } from '../src/lib/config.ts';
import { OG_VERSION } from '../src/lib/og/constants.ts';
import { loadGoogleFont } from '../src/lib/og/font.ts';
import { glyphs, initOg, renderOgPng, toDataUrl } from '../src/lib/og/template.ts';
import { ogObjectKey } from '../src/lib/server/og.ts';
import { cloudflare, sleep } from './lib/cloudflare.ts';

/** フォントはタイトルに使う文字だけのサブセットを取る。何ページか分をまとめて 1 回で（URL が長くなりすぎない範囲） */
const MAX_GLYPHS = 300;

const args = process.argv.slice(2);
const local = args.includes('--local');
const cf = cloudflare({ local });

const titles = cf
	.query<{ title: string }>('SELECT title FROM pages ORDER BY updated_at DESC')
	.map((r) => r.title);
const existing = new Set(cf.list(`og/${OG_VERSION}/`));
const todo = titles.filter((t) => !existing.has(ogObjectKey(t)));
console.log(
	`ページ ${titles.length} / 画像あり ${titles.length - todo.length} / 作る ${todo.length}`
);
if (args.includes('--dry-run') || todo.length === 0) process.exit(0);

const require = createRequire(import.meta.url);
await initOg(
	readFileSync(require.resolve('satori/layout.wasm')),
	readFileSync(require.resolve('@resvg/resvg-wasm/index_bg.wasm'))
);
const avatarBytes = readFileSync(join(import.meta.dirname, '../static/avatar.jpg'));
const avatar = toDataUrl(
	avatarBytes.buffer.slice(
		avatarBytes.byteOffset,
		avatarBytes.byteOffset + avatarBytes.byteLength
	) as ArrayBuffer,
	'image/jpeg'
);
const regular = await loadGoogleFont(glyphs(SITE_NAME), 400);

/** 使う文字の合計が MAX_GLYPHS を超えないようにタイトルを分ける */
function groupByGlyphs(list: string[]): string[][] {
	const groups: string[][] = [];
	let group: string[] = [];
	let chars = new Set<string>();
	for (const title of list) {
		const next = new Set([...chars, ...title]);
		if (group.length > 0 && next.size > MAX_GLYPHS) {
			groups.push(group);
			group = [];
			chars = new Set(title);
		} else {
			chars = next;
		}
		group.push(title);
	}
	if (group.length > 0) groups.push(group);
	return groups;
}

// 描いたものから順に送る（描くのは 1 枚ずつ、送るのは cf の起動待ちがあるので並べる）
const work = mkdtempSync(join(tmpdir(), 'og-backfill-'));
const queue: { key: string; file: string }[] = [];
/** 描き終わるまで送る側は待つ（ループの外で変わるのでオブジェクトに持つ） */
const state = { rendering: true };
let rendered = 0;
let uploaded = 0;
let failed = 0;

async function uploader() {
	while (state.rendering || queue.length > 0) {
		const item = queue.shift();
		if (!item) {
			await sleep(200);
			continue;
		}
		try {
			await cf.put(item.key, item.file, 'image/png');
			uploaded++;
			if (uploaded % 100 === 0) console.log(`送った ${uploaded} / ${todo.length}`);
		} catch (error) {
			failed++;
			console.error(
				'R2 に置けませんでした',
				item.key,
				String((error as { stderr?: Buffer }).stderr)
			);
		}
	}
}
const uploaders = Array.from({ length: local ? 8 : 4 }, uploader);

for (const group of groupByGlyphs(todo)) {
	const bold = await loadGoogleFont(glyphs(group.join('')), 700);
	for (const title of group) {
		try {
			const png = await renderOgPng(title, SITE_NAME, { bold, regular, avatar });
			const file = join(work, `${rendered}.png`);
			writeFileSync(file, png);
			queue.push({ key: ogObjectKey(title), file });
		} catch (error) {
			failed++;
			console.error('描けませんでした', title, String(error));
		}
		rendered++;
	}
	console.log(`描いた ${rendered} / ${todo.length}`);
}
state.rendering = false;
await Promise.all(uploaders);
console.log(`完了（送った ${uploaded} 件 / 失敗 ${failed} 件）`);
