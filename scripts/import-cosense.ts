/**
 * Cosense（Scrapbox）からの移行。作業用のフォルダ <dir> に途中経過を置くので、どの段階も途中から再開できる。
 *
 *   node scripts/import-cosense.ts fetch   <dir> <project>   ページの本文を <dir>/pages に保存
 *   node scripts/import-cosense.ts images  <dir> [--local]   画像（Cosense のファイルと Gyazo）を R2 に移す
 *   node scripts/import-cosense.ts pages   <dir> [--local]   変換して D1 に入れる
 *   node scripts/import-cosense.ts preview <dir> <title>     1 ページの変換結果を表示
 *
 * --local は手元の開発環境（.cloudflare/state）、付けなければ本番。
 * - 画像は R2 の files/cosense/… と files/gyazo/… に置き、本文では /files/… を指す
 * - 月のページ（2025年4月 など、日付ページへのリンクが並ぶだけのもの）はカレンダーで代わるので移さない
 * - すでにあるページと同じ名前なら、Cosense の本文の後ろに今の本文を残す（消さない）
 */
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import { LOCAL_D1_ID, PRODUCTION_D1_ID } from '../cloudflare.config.ts';
import { collectImageUrls, convertCosensePage, cosenseTitle } from '../src/lib/import/cosense.ts';
import { extractLinks } from '../src/lib/markup/index.ts';
import { titleKey } from '../src/lib/title.ts';

type CosensePage = { title: string; created: number; updated: number; lines: string[] };
type Statement = { sql: string; params: string[] };

const BUCKET = 'infixer-link-media';
const CF = join(import.meta.dirname, '../node_modules/.bin/cf');
const USER_AGENT = 'garden-migrate/1.0';
/** cf d1 query に 1 回で送る量（コマンドライン引数の上限に余裕を持たせる） */
/** 1 回に送る量（バイト）。cf にはコマンドの引数で渡すので、macOS の上限（1 MiB ほど）より小さく */
const CHUNK_BYTES = 250_000;

const [command, dir, ...rest] = process.argv.slice(2);
const local = rest.includes('--local');
if (!command || !dir) {
	console.error('usage: node scripts/import-cosense.ts <fetch|images|pages|preview> <dir> …');
	process.exit(1);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** 並べて動かせるよう、画像の送信は非同期で（execFileSync だと 1 件ずつになる） */
const execFileAsync = promisify(execFile);

function readJson<T>(path: string, fallback: T): T {
	return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : fallback;
}

function writeJson(path: string, value: unknown) {
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, JSON.stringify(value, null, '\t'));
}

/** 同時に n 個ずつ処理する */
async function pool<T>(items: T[], n: number, task: (item: T) => Promise<void>) {
	const queue = [...items];
	await Promise.all(
		Array.from({ length: n }, async () => {
			for (let item = queue.shift(); item !== undefined; item = queue.shift()) await task(item);
		})
	);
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

async function moveImages() {
	const { pages } = loadPages();
	const keys = await resolveImages(pages);
	const uploadedPath = join(dir, `uploaded-${local ? 'local' : 'remote'}.json`);
	const uploaded = new Set(readJson<string[]>(uploadedPath, []));
	const todo = [...new Set(Object.values(keys))].filter((key) => !uploaded.has(key));
	console.log(`画像 ${Object.keys(keys).length} 件（残り ${todo.length} 件）`);

	let failed = 0;
	// 1 件あたり cf の起動と API で 2 秒ほどかかるので、8 件ずつ並べる
	await pool(todo, 8, async (key) => {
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
		const args = ['r2', 'objects', 'put', `files/${key}`, '--bucket-name', BUCKET, '--file', file];
		try {
			await execFileAsync(CF, local ? [...args, '--local'] : args);
			uploaded.add(key);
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
	const image = (url: string) => (keys[url] ? `/files/${keys[url]}` : null);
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
function runBatch(statements: Statement[]): void {
	if (local) {
		const db = new DatabaseSync(localD1File());
		db.exec('BEGIN');
		try {
			for (const s of statements) db.prepare(s.sql).run(...s.params);
			db.exec('COMMIT');
		} catch (error) {
			db.exec('ROLLBACK');
			throw error;
		} finally {
			db.close();
		}
		return;
	}
	const out = execFileSync(
		CF,
		['d1', 'query', PRODUCTION_D1_ID, '--body', JSON.stringify({ batch: statements })],
		{ encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
	);
	const results = JSON.parse(out.slice(out.indexOf('['))) as { success: boolean }[];
	if (!results.every((r) => r.success)) throw new Error(out);
}

function query<T>(sql: string): T[] {
	if (local) {
		const db = new DatabaseSync(localD1File(), { readOnly: true });
		try {
			return db.prepare(sql).all() as T[];
		} finally {
			db.close();
		}
	}
	const out = execFileSync(CF, ['d1', 'query', PRODUCTION_D1_ID, '--sql', sql], {
		encoding: 'utf8',
		maxBuffer: 64 * 1024 * 1024
	});
	return (JSON.parse(out.slice(out.indexOf('['))) as { results: T[] }[])[0].results;
}

/** 手元の D1 の SQLite ファイル（miniflare が ID から決める名前なので、pages を持つものを探す） */
function localD1File(): string {
	const base = join(import.meta.dirname, '../.cloudflare/state/v3/d1/miniflare-D1DatabaseObject');
	const files = readdirSync(base)
		.filter((f) => f.endsWith('.sqlite') && f !== 'metadata.sqlite')
		.map((f) => join(base, f))
		.filter((f) => {
			const db = new DatabaseSync(f, { readOnly: true });
			try {
				return Boolean(
					db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'pages'").get()
				);
			} finally {
				db.close();
			}
		})
		.toSorted((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
	if (files.length === 0)
		throw new Error(`手元の D1（${LOCAL_D1_ID}）が見つかりません。pnpm db:migrate を先に`);
	return files[0];
}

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
		query<{ key: string; body: string }>('SELECT key, body FROM pages').map((r) => [r.key, r.body])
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

	let chunk: Row[] = [];
	let size = 0;
	let done = 0;
	const flush = () => {
		if (chunk.length === 0) return;
		const json = JSON.stringify(chunk);
		// リンクの文には本文はいらない
		const linksJson = JSON.stringify(chunk.map(({ key, rev, links }) => ({ key, rev, links })));
		runBatch([
			{ sql: INSERT_PAGES, params: [json] },
			{ sql: DELETE_LINKS, params: [linksJson] },
			{ sql: INSERT_LINKS, params: [linksJson] }
		]);
		done += chunk.length;
		console.log(`${done} / ${rows.length}`);
		chunk = [];
		size = 0;
	};
	for (const row of rows) {
		const rowSize = Buffer.byteLength(JSON.stringify(row));
		if (size + rowSize > CHUNK_BYTES) flush();
		chunk.push(row);
		size += rowSize;
	}
	flush();
	writeJson(importedPath, Object.fromEntries(rows.map((r) => [r.key, r.body])));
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
} else if (command === 'preview') {
	const { project, pages } = loadPages();
	const keys = readJson<Record<string, string>>(join(dir, 'images.json'), {});
	const page = pages.find((p) => p.title === rest[0]);
	if (!page) throw new Error(`見つかりません: ${rest[0]}`);
	console.log(page.lines.join('\n'));
	console.log('\n---- ↓ 変換後 ----\n');
	const image = (url: string) => (keys[url] ? `/files/${keys[url]}` : null);
	console.log(convertCosensePage(page.lines, { project, image, icon: iconResolver(pages, image) }));
} else {
	console.error(`unknown command: ${command}`);
	process.exit(1);
}
