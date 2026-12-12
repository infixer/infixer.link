/**
 * スクリプトから D1・R2 を触るための共通処理（cf CLI を呼ぶ）。
 * local = true なら手元の開発環境（.cloudflare/state）、false なら本番。
 *
 * - 本番の D1 は `cf d1 query --body` で送る。引数で渡すので 1 回の量は CHUNK_BYTES まで
 * - 手元の D1 は `cf d1 query --local` が使えないので、miniflare の SQLite ファイルを直接開く
 */
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import { LOCAL_D1_ID, PRODUCTION_D1_ID } from '../../cloudflare.config.ts';

export type Statement = { sql: string; params: string[] };

export const BUCKET = 'infixer-link-media';
export const CF = join(import.meta.dirname, '../../node_modules/.bin/cf');
/** 1 回に送る量（バイト）。cf にはコマンドの引数で渡すので、macOS の上限（1 MiB ほど）より小さく */
export const CHUNK_BYTES = 250_000;

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** 並べて動かせるよう非同期で（execFileSync だと 1 件ずつになる） */
const execFileAsync = promisify(execFile);

/** 同時に n 個ずつ処理する */
export async function pool<T>(items: T[], n: number, task: (item: T) => Promise<void>) {
	const queue = [...items];
	await Promise.all(
		Array.from({ length: n }, async () => {
			for (let item = queue.shift(); item !== undefined; item = queue.shift()) await task(item);
		})
	);
}

/** Cloudflare API の回数制限（429）にかかったら、少し待ってやり直す */
export async function withRetry<T>(task: () => Promise<T>): Promise<T> {
	for (let attempt = 1; ; attempt++) {
		try {
			return await task();
		} catch (error) {
			const limited = String((error as { stderr?: Buffer }).stderr).includes('"status":429');
			if (!limited || attempt >= 6) throw error;
			await sleep(30_000 * attempt);
		}
	}
}

/** 本文を CHUNK_BYTES ごとの塊に分ける */
export function chunkBySize<T>(items: T[], size: (item: T) => number = jsonBytes): T[][] {
	const chunks: T[][] = [];
	let chunk: T[] = [];
	let bytes = 0;
	for (const item of items) {
		const n = size(item);
		if (chunk.length > 0 && bytes + n > CHUNK_BYTES) {
			chunks.push(chunk);
			chunk = [];
			bytes = 0;
		}
		chunk.push(item);
		bytes += n;
	}
	if (chunk.length > 0) chunks.push(chunk);
	return chunks;
}

const jsonBytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value));

/** 手元の D1 の SQLite ファイル（miniflare が ID から決める名前なので、pages を持つものを探す） */
function localD1File(): string {
	const base = join(
		import.meta.dirname,
		'../../.cloudflare/state/v3/d1/miniflare-D1DatabaseObject'
	);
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

export function cloudflare({ local }: { local: boolean }) {
	/** 読み出し */
	function query<T>(sql: string, params: string[] = []): T[] {
		if (local) {
			const db = new DatabaseSync(localD1File(), { readOnly: true });
			try {
				return db.prepare(sql).all(...params) as T[];
			} finally {
				db.close();
			}
		}
		const body = JSON.stringify({ sql, params });
		const out = execFileSync(CF, ['d1', 'query', PRODUCTION_D1_ID, '--body', body], {
			encoding: 'utf8',
			maxBuffer: 256 * 1024 * 1024
		});
		return (JSON.parse(out.slice(out.indexOf('['))) as { results: T[] }[])[0].results;
	}

	/** 書き込み（まとめて 1 回で。手元ではトランザクション） */
	function batch(statements: Statement[]): void {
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

	/** R2 にファイルを置く。種類を付けないと公開ドメインから application/octet-stream で返る */
	async function put(key: string, file: string, contentType: string): Promise<void> {
		const args = ['r2', 'objects', 'put', key, '--bucket-name', BUCKET];
		args.push('--file', file, '--content-type', contentType);
		if (local) args.push('--local');
		await withRetry(() => execFileAsync(CF, args));
	}

	/** R2 のキーを prefix で全部並べる */
	function list(prefix: string): string[] {
		const keys: string[] = [];
		let cursor: string | undefined;
		do {
			const args = ['r2', 'objects', 'list', '--bucket-name', BUCKET, '--prefix', prefix];
			args.push('--per-page', '1000');
			if (cursor) args.push('--cursor', cursor);
			if (local) args.push('--local');
			const r = spawnSync(CF, args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
			if (r.status !== 0) throw new Error(r.stderr);
			// 続きの印（result_info）は stderr に出る
			const info = /^result_info: (.*)$/m.exec(`${r.stderr}\n${r.stdout}`);
			// 手元では is_truncated が文字列（"false"）で返る
			const meta = (info ? JSON.parse(info[1]) : {}) as {
				is_truncated?: boolean | string;
				cursor?: string;
			};
			const start = r.stdout.indexOf('[');
			if (start >= 0) {
				for (const o of JSON.parse(r.stdout.slice(start)) as { key: string }[]) keys.push(o.key);
			}
			cursor = String(meta.is_truncated) === 'true' ? meta.cursor : undefined;
		} while (cursor);
		return keys;
	}

	return { local, query, batch, put, list };
}
