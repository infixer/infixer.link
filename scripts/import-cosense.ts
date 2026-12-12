/**
 * Cosense（Scrapbox）からの移行。作業用のフォルダ <dir> に途中経過を置くので、どの段階も途中から再開できる。
 *
 *   node scripts/import-cosense.ts fetch   <dir> <project>   ページの本文を <dir>/pages に保存
 *   node scripts/import-cosense.ts images  <dir> [--local]   画像（Cosense のファイルと Gyazo）を WebP にして R2 に移す
 *   node scripts/import-cosense.ts pages   <dir> [--local]   変換して D1 に入れる
 *   node scripts/import-cosense.ts relink  <dir> [--local]   入れたあとの本文の画像の URL を、今の置き場所（WebP）に書き換える
 *   node scripts/import-cosense.ts preview <dir> <title>     1 ページの変換結果を表示
 *
 * --local は手元の開発環境（.cloudflare/state）、付けなければ本番。
 * - 画像は元のものを <dir>/images に取り、長い辺 1600px までの WebP にして
 *   R2 の files/cosense/<id>.webp と files/gyazo/<id>.webp に置く。本文では /files/… を指す
 * - 月のページ（2025年4月 など、日付ページへのリンクが並ぶだけのもの）はカレンダーで代わるので移さない
 * - すでにあるページと同じ名前なら、Cosense の本文の後ろに今の本文を残す（消さない）
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import { collectImageUrls, convertCosensePage, cosenseTitle } from '../src/lib/import/cosense.ts';
import { extractLinks } from '../src/lib/markup/index.ts';
import { titleKey } from '../src/lib/title.ts';
import { chunkBySize, cloudflare, pool, sleep } from './lib/cloudflare.ts';

type CosensePage = { title: string; created: number; updated: number; lines: string[] };

const USER_AGENT = 'garden-migrate/1.0';
/** 画像の長い辺の上限（本文の幅の 2 倍ほど）と WebP の画質 */
const MAX_SIDE = 1600;
const WEBP_QUALITY = 80;
const [command, dir, ...rest] = process.argv.slice(2);
const local = rest.includes('--local');
const cf = cloudflare({ local });
if (!command || !dir) {
	console.error('usage: node scripts/import-cosense.ts <fetch|images|pages|preview> <dir> …');
	process.exit(1);
}

function readJson<T>(path: string, fallback: T): T {
	return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : fallback;
}

function writeJson(path: string, value: unknown) {
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, JSON.stringify(value, null, '\t'));
}

function loadPages(): { project: string; pages: CosensePage[] } {
	const { project } = readJson(join(dir, 'meta.json'), { project: '' });
	const files = readdirSync(join(dir, 'pages')).filter((f) => f.endsWith('.json'));
	return { project, pages: files.map((f) => readJson<CosensePage>(join(dir, 'pages', f), null!)) };
}

// ---- fetch ----

async function fetchPages(project: string) {
	writeJson(join(dir, 'meta.json'), { project });
	const titles: { title: string }[] = [];
	for (let skip = 0; ; skip += 1000) {
		const res = await fetch(`https://scrapbox.io/api/pages/${project}?limit=1000&skip=${skip}`, {
			headers: { 'user-agent': USER_AGENT }
		});
		const data = (await res.json()) as { count: number; pages: { title: string }[] };
		titles.push(...data.pages);
		if (titles.length >= data.count || data.pages.length === 0) break;
	}
	console.log(`${titles.length} ページ`);
	let done = 0;
	await pool(
		titles.map((t, i) => ({ ...t, i })),
		3,
		async ({ title, i }) => {
			const file = join(dir, 'pages', `${i}.json`);
			if (existsSync(file)) return;
			const url = `https://scrapbox.io/api/pages/${project}/${encodeURIComponent(title)}`;
			for (let attempt = 1; attempt <= 4; attempt++) {
				const res = await fetch(url, { headers: { 'user-agent': USER_AGENT } }).catch(() => null);
				if (res?.ok) {
					const d = (await res.json()) as CosensePage & { lines: { text: string }[] };
					writeJson(file, { ...d, lines: d.lines.map((l) => l.text) });
					break;
				}
				if (attempt === 4) console.error('取得できませんでした', title, res?.status);
				await sleep(2000 * attempt);
			}
			if (++done % 200 === 0) console.log(`${done} / ${titles.length}`);
			await sleep(150);
		}
	);
}

// ---- images ----

const GYAZO_ID = /^https:\/\/(?:i\.)?gyazo\.com\/([0-9a-f]{32})/i;
const COSENSE_FILE = /^https:\/\/scrapbox\.io\/files\/([0-9a-f]+\.[a-z0-9]+)$/i;

/** R2 に移す画像（Cosense と Gyazo のもの）の URL → files/ 以下のキー。拡張子が要る Gyazo は問い合わせる */
async function resolveImages(pages: CosensePage[]): Promise<Record<string, string>> {
	const path = join(dir, 'images.json');
	const keys = readJson<Record<string, string>>(path, {});
	const urls = [...new Set(pages.flatMap((p) => collectImageUrls(p.lines)))].filter(
		(url) => !(url in keys) && (GYAZO_ID.test(url) || COSENSE_FILE.test(url))
	);
	await pool(urls, 4, async (url) => {
		const file = COSENSE_FILE.exec(url);
		if (file) {
			keys[url] = `cosense/${file[1].toLowerCase()}`;
			return;
		}
		const id = GYAZO_ID.exec(url)![1];
		const direct = /^https:\/\/i\.gyazo\.com\/[0-9a-f]{32}\.([a-z0-9]+)$/i.exec(url);
		if (direct) {
			keys[url] = `gyazo/${id}.${direct[1].toLowerCase()}`;
			return;
		}
		const res = await fetch(
			`https://api.gyazo.com/api/oembed?url=${encodeURIComponent(`https://gyazo.com/${id}`)}`,
			{ headers: { 'user-agent': USER_AGENT } }
		).catch(() => null);
		// 大きな画像は縮小版の URL（…/thumb/1000/<id>-png.jpg）が返るので、元の形式は -png の方を見る
		const imageUrl = res?.ok ? ((await res.json()) as { url: string }).url : '';
		const ext = (
			/-([a-z0-9]+)\.[a-z0-9]+$/i.exec(imageUrl) ?? /\.([a-z0-9]+)$/i.exec(imageUrl)
		)?.[1];
		if (ext) keys[url] = `gyazo/${id}.${ext.toLowerCase()}`;
		else console.error('Gyazo の画像が見つかりません', url, res?.status);
	});
	writeJson(path, keys);
	return keys;
}

function sourceUrl(key: string): string {
	const [kind, name] = key.split('/');
	return kind === 'gyazo' ? `https://i.gyazo.com/${name}` : `https://scrapbox.io/files/${name}`;
}

/** 元の画像のキー（gyazo/<id>.png など）→ R2 に置くキー（gyazo/<id>.webp） */
function servedKey(key: string): string {
	return key.replace(/\.[a-z0-9]+$/i, '.webp');
}

/** 長い辺 1600px までに縮めた WebP にする（動く WebP は動いたまま。EXIF などは残さない） */
async function toWebp(source: string, target: string) {
	const animated = source.endsWith('.webp') || source.endsWith('.gif');
	let image = sharp(source, {
		animated,
		density: source.endsWith('.svg') ? 192 : undefined,
		limitInputPixels: false
	});
	if (!animated) image = image.rotate(); // EXIF の向きに合わせる
	mkdirSync(dirname(target), { recursive: true });
	await image
		.resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
		.webp({ quality: WEBP_QUALITY, effort: 5 })
		.toFile(target);
}

async function moveImages() {
	const { pages } = loadPages();
	const keys = await resolveImages(pages);
	const uploadedPath = join(dir, `served-${local ? 'local' : 'remote'}.json`);
	const uploaded = new Set(readJson<string[]>(uploadedPath, []));
	const todo = [...new Set(Object.values(keys))].filter((key) => !uploaded.has(servedKey(key)));
	console.log(`画像 ${Object.keys(keys).length} 件（残り ${todo.length} 件）`);

	let failed = 0;
	// 1 件あたり cf の起動と API で 2 秒ほどかかるので並べる。多すぎると API の回数制限（429）にかかる
	await pool(todo, local ? 8 : 4, async (key) => {
		const file = join(dir, 'images', key);
		if (!existsSync(file)) {
			const res = await fetch(sourceUrl(key), { headers: { 'user-agent': USER_AGENT } }).catch(
				() => null
			);
			if (!res?.ok) {
				failed++;
				console.error('取得できませんでした', key, res?.status);
				return;
			}
			mkdirSync(dirname(file), { recursive: true });
			writeFileSync(file, new Uint8Array(await res.arrayBuffer()));
		}
		const served = servedKey(key);
		const webp = join(dir, 'webp', served);
		try {
			if (!existsSync(webp)) await toWebp(file, webp);
		} catch (error) {
			failed++;
			console.error('WebP にできませんでした', key, String(error));
			return;
		}
		try {
			await cf.put(`files/${served}`, webp, 'image/webp');
			uploaded.add(served);
			if (uploaded.size % 50 === 0) {
				writeJson(uploadedPath, [...uploaded]);
				console.log(`${uploaded.size} 件`);
			}
		} catch (error) {
			failed++;
			console.error('R2 に置けませんでした', key, String((error as { stderr?: Buffer }).stderr));
		}
	});
	writeJson(uploadedPath, [...uploaded]);
	console.log(`完了（失敗 ${failed} 件）`);
}

// ---- pages ----

/** 月のページ（日付ページへのリンクとタグだけ）か */
function isMonthIndex(page: CosensePage): boolean {
	return (
		/^\d{4}年\d{1,2}月$/.test(page.title) &&
		page.lines
			.slice(1)
			.every((l) => l.trim() === '' || /^\s*(?:\[\d{4}\/\d{2}\/\d{2}\]|#\S+)\s*$/.test(l))
	);
}

/** アイコン名 → そのページの最初の画像（Cosense のアイコンと同じ） */
function iconResolver(pages: CosensePage[], image: (url: string) => string | null) {
	const byKey = new Map(pages.map((p) => [titleKey(cosenseTitle(p.title)), p]));
	return (name: string): string | null => {
		const page = byKey.get(titleKey(cosenseTitle(name)));
		const url = page && collectImageUrls(page.lines.slice(0, 4))[0];
		return url ? (image(url) ?? null) : null;
	};
}

type Row = {
	key: string;
	title: string;
	body: string;
	rev: string;
	created: number;
	updated: number;
	links: [string, string][];
};

function convertPages(): { rows: Row[]; skipped: string[] } {
	const { project, pages } = loadPages();
	const keys = readJson<Record<string, string>>(join(dir, 'images.json'), {});
	const image = (url: string) => (keys[url] ? `/files/${servedKey(keys[url])}` : null);
	const icon = iconResolver(pages, image);
	const rows = new Map<string, Row>();
	const skipped: string[] = [];
	for (const page of pages) {
		if (isMonthIndex(page)) {
			skipped.push(page.title);
			continue;
		}
		const title = cosenseTitle(page.title);
		const key = titleKey(title);
		const body = convertCosensePage(page.lines, { project, image, icon });
		if (!body.trim() || rows.has(key)) {
			skipped.push(page.title);
			continue;
		}
		rows.set(key, {
			key,
			title,
			body,
			rev: crypto.randomUUID(),
			created: page.created * 1000,
			updated: page.updated * 1000,
			links: extractLinks(body)
				.filter((l) => l.key !== key)
				.map((l) => [l.key, l.title])
		});
	}
	return { rows: [...rows.values()], skipped };
}

/** D1 に文をまとめて送る。手元は SQLite のファイルに直接、本番は cf d1 query で */
const INSERT_PAGES = `INSERT INTO pages (key, title, body, rev, created_at, updated_at)
	SELECT json_extract(j.value, '$.key'), json_extract(j.value, '$.title'), json_extract(j.value, '$.body'),
	       json_extract(j.value, '$.rev'), json_extract(j.value, '$.created'), json_extract(j.value, '$.updated')
	FROM json_each(?1) j WHERE true
	ON CONFLICT (key) DO UPDATE SET
	  title = excluded.title, body = excluded.body, rev = excluded.rev,
	  created_at = min(pages.created_at, excluded.created_at),
	  updated_at = max(pages.updated_at, excluded.updated_at)`;

/** 入れたページ（rev が一致するもの）のリンクを張り直す */
const DELETE_LINKS = `DELETE FROM links WHERE from_id IN (
	SELECT p.id FROM pages p, json_each(?1) j
	WHERE p.key = json_extract(j.value, '$.key') AND p.rev = json_extract(j.value, '$.rev'))`;
const INSERT_LINKS = `INSERT OR IGNORE INTO links (from_id, to_key, to_title)
	SELECT p.id, json_extract(l.value, '$[0]'), json_extract(l.value, '$[1]')
	FROM json_each(?1) j
	JOIN pages p ON p.key = json_extract(j.value, '$.key') AND p.rev = json_extract(j.value, '$.rev')
	JOIN json_each(json_extract(j.value, '$.links')) l`;

function importPages() {
	const { rows, skipped } = convertPages();
	const existing = new Map(
		cf
			.query<{ key: string; body: string }>('SELECT key, body FROM pages')
			.map((r) => [r.key, r.body])
	);
	// 前に入れたときの本文（入れ直すときは、それを「すでにあった本文」と取り違えないように）
	const importedPath = join(dir, `imported-${local ? 'local' : 'remote'}.json`);
	const imported = readJson<Record<string, string>>(importedPath, {});
	let merged = 0;
	for (const row of rows) {
		const current = existing.get(row.key)?.trim();
		const previous = imported[row.key];
		if (!current || current === previous?.trim()) continue;
		// すでにあるページは消さずに後ろへ残す。前に入れた分が頭にあれば、その後ろだけを残す
		const own =
			previous && current.startsWith(previous.trim())
				? current.slice(previous.trim().length).trim()
				: current;
		if (own) {
			row.body = `${row.body.trimEnd()}\n\n${own}\n`;
			merged++;
		}
	}
	console.log(
		`変換 ${rows.length} ページ / 移さない ${skipped.length}（月のページなど） / 既存と合わせる ${merged}`
	);

	let done = 0;
	for (const chunk of chunkBySize(rows)) {
		// リンクの文には本文はいらない
		const linksJson = JSON.stringify(chunk.map(({ key, rev, links }) => ({ key, rev, links })));
		cf.batch([
			{ sql: INSERT_PAGES, params: [JSON.stringify(chunk)] },
			{ sql: DELETE_LINKS, params: [linksJson] },
			{ sql: INSERT_LINKS, params: [linksJson] }
		]);
		done += chunk.length;
		console.log(`${done} / ${rows.length}`);
	}
	writeJson(importedPath, Object.fromEntries(rows.map((r) => [r.key, r.body])));
}

// ---- relink ----

const UPDATE_BODIES = `UPDATE pages SET body = json_extract(j.value, '$.body'), rev = json_extract(j.value, '$.rev')
	FROM json_each(?1) j
	WHERE pages.key = json_extract(j.value, '$.key') AND pages.rev = json_extract(j.value, '$.baseRev')`;

/**
 * もう入れた本文の /files/<元のキー> を /files/<WebP のキー> に書き換える。
 * 入れたあとに書き足した分もそのまま残る（URL の部分だけを置き換える）。rev を変えるので、開いたままの編集画面は保存のときに食い違いになる
 */
function relink() {
	const keys = readJson<Record<string, string>>(join(dir, 'images.json'), {});
	const originals = new Set(Object.values(keys));
	const swap = (body: string) =>
		body.replaceAll(/\/files\/((?:gyazo|cosense)\/[\w.-]+)/g, (whole, key: string) =>
			originals.has(key) ? `/files/${servedKey(key)}` : whole
		);

	const pages = cf.query<{ key: string; rev: string; body: string }>(
		`SELECT key, rev, body FROM pages WHERE body LIKE '%/files/%'`
	);
	const changes = pages
		.map((p) => ({ key: p.key, baseRev: p.rev, rev: crypto.randomUUID(), body: swap(p.body) }))
		.filter((c, i) => c.body !== pages[i].body);
	console.log(`/files/ を含む ${pages.length} ページのうち、書き換える ${changes.length} ページ`);

	for (const chunk of chunkBySize(changes)) {
		cf.batch([{ sql: UPDATE_BODIES, params: [JSON.stringify(chunk)] }]);
	}

	// 入れ直すときに「すでにあった本文」と取り違えないよう、入れた記録も同じように書き換える
	const importedPath = join(dir, `imported-${local ? 'local' : 'remote'}.json`);
	const imported = readJson<Record<string, string>>(importedPath, {});
	writeJson(
		importedPath,
		Object.fromEntries(Object.entries(imported).map(([key, body]) => [key, swap(body)]))
	);
	const left = cf
		.query<{ key: string; body: string }>(`SELECT key, body FROM pages WHERE body LIKE '%/files/%'`)
		.filter((p) => swap(p.body) !== p.body);
	console.log(`完了（書き換えが残っているページ ${left.length} 件）`);
}

// ---- main ----

if (command === 'fetch') {
	const project = rest.find((a) => !a.startsWith('--'));
	if (!project) throw new Error('プロジェクト名を指定してください');
	await fetchPages(project);
} else if (command === 'images') {
	await moveImages();
} else if (command === 'pages') {
	importPages();
} else if (command === 'relink') {
	relink();
} else if (command === 'preview') {
	const { project, pages } = loadPages();
	const keys = readJson<Record<string, string>>(join(dir, 'images.json'), {});
	const page = pages.find((p) => p.title === rest[0]);
	if (!page) throw new Error(`見つかりません: ${rest[0]}`);
	console.log(page.lines.join('\n'));
	console.log('\n---- ↓ 変換後 ----\n');
	const image = (url: string) => (keys[url] ? `/files/${servedKey(keys[url])}` : null);
	console.log(convertCosensePage(page.lines, { project, image, icon: iconResolver(pages, image) }));
} else {
	console.error(`unknown command: ${command}`);
	process.exit(1);
}
