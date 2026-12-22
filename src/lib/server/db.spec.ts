import { afterEach, describe, expect, it, vi } from 'vitest';
import { titleKey } from '../title.ts';
import { appendToPage, getPageView, listNewPages, renamePage, savePage } from './db.ts';

/** マイグレーション（ファイル名の順に流す） */
const migrations = import.meta.glob<string>('../../../migrations/*.sql', {
	query: '?raw',
	import: 'default',
	eager: true
});

/** node:sqlite のうち、ここで使うところだけ（src は Workers 向けなので Node の型を入れていない） */
type Sqlite = {
	DatabaseSync: new (path: string) => {
		exec(sql: string): void;
		prepare(sql: string): {
			columns(): unknown[];
			all(...params: unknown[]): unknown[];
			run(...params: unknown[]): { changes: number | bigint };
		};
	};
};

type Statement = { sql: string; params: unknown[] };

/**
 * D1 の代わりに、Node の SQLite（メモリ上）にマイグレーションを流したもの。
 * D1 も SQLite なので、db.ts の SQL をそのまま確かめられる。まねるのは prepare・bind・all・batch だけ
 */
async function memoryDb(): Promise<D1Database> {
	const name = 'node:sqlite';
	const { DatabaseSync } = (await import(/* @vite-ignore */ name)) as Sqlite;
	const sqlite = new DatabaseSync(':memory:');
	for (const file of Object.keys(migrations).toSorted()) sqlite.exec(migrations[file]);

	const run = ({ sql, params }: Statement) => {
		const stmt = sqlite.prepare(sql);
		if (stmt.columns().length > 0) return { results: stmt.all(...params), meta: { changes: 0 } };
		return { results: [], meta: { changes: Number(stmt.run(...params).changes) } };
	};
	const db = {
		prepare: (sql: string) => ({
			bind: (...params: unknown[]) => ({ sql, params, all: async () => run({ sql, params }) })
		}),
		// D1 の batch と同じく、まとめて 1 つのトランザクションにする
		batch: async (statements: Statement[]) => {
			sqlite.exec('BEGIN');
			try {
				const results = statements.map(run);
				sqlite.exec('COMMIT');
				return results;
			} catch (e) {
				sqlite.exec('ROLLBACK');
				throw e;
			}
		}
	};
	return db as unknown as D1Database;
}

async function save(db: D1Database, title: string, body: string) {
	const current = await getPageView(db, titleKey(title), false);
	const result = await savePage(db, { title, body, baseRev: current.page?.rev ?? null });
	if (!result.ok) throw new Error(`保存できませんでした: ${title}`);
}

const reachable = async (db: D1Database, title: string) =>
	[...(await getPageView(db, titleKey(title), false)).reachable].toSorted();

describe('行き先のあるリンク先（reachable）', () => {
	it('ページがあるか、ほかのページからも張られているリンク先だけを返す', async () => {
		const db = await memoryDb();
		await save(db, 'A', '[[B]] [[共有]] [[ひとり]] #タグ #ひとりタグ');
		await save(db, 'B', '[[共有]] #タグ');

		expect(await reachable(db, 'A')).toEqual(['b', 'タグ', '共有'].toSorted());
		// B へのリンクは A にしかない（B は A へリンクしていない）
		expect(await reachable(db, 'B')).toEqual(['タグ', '共有'].toSorted());
	});

	it('同じページの中で何度張っても 1 ページと数える', async () => {
		const db = await memoryDb();
		await save(db, 'A', '[[二回]] と [[二回]] と #二回');
		expect(await reachable(db, 'A')).toEqual([]);
	});

	it('ほかのページがリンクを外すと、行き先がなくなる', async () => {
		const db = await memoryDb();
		await save(db, 'A', '[[共有]]');
		await save(db, 'B', '[[共有]]');
		expect(await reachable(db, 'A')).toEqual(['共有']);

		await save(db, 'B', 'リンクなし');
		expect(await reachable(db, 'A')).toEqual([]);
	});

	it('まだ無いページには、張っているリンクもない', async () => {
		const db = await memoryDb();
		await save(db, 'B', '[[共有]]');
		expect(await reachable(db, 'まだ無い')).toEqual([]);
	});

	it('関連リンクの経由先は、どれもほかのページからも張られている', async () => {
		const db = await memoryDb();
		await save(db, 'A', '[[共有]] [[ひとり]] [[B]]');
		await save(db, 'B', '[[共有]]');
		const view = await getPageView(db, titleKey('A'), false);
		const vias = view.twoHop.map((g) => g.via.title);
		expect(vias).toEqual(['共有']);
		for (const via of vias) expect(view.reachable.has(titleKey(via))).toBe(true);
	});
});

const around = async (db: D1Database, title: string) => {
	const { prevDaily, nextDaily } = await getPageView(db, titleKey(title), true);
	return [prevDaily, nextDaily];
};

describe('前後の日付ページ', () => {
	it('日付でないページをはさんでも、実在する前後の日付ページを返す', async () => {
		const db = await memoryDb();
		for (const title of ['2026/12/01', '2026/12/05', '9999/12/31', '2026年に読んだ本', 'A', '日記'])
			await save(db, title, '本文');

		expect(await around(db, '2026/12/01')).toEqual([null, '2026/12/05']);
		expect(await around(db, '2026/12/03')).toEqual(['2026/12/01', '2026/12/05']);
		expect(await around(db, '2026/12/05')).toEqual(['2026/12/01', '9999/12/31']);
		expect(await around(db, '9999/12/31')).toEqual(['2026/12/05', null]);
	});
});

/** 時刻 at に fn をする */
async function at(time: number, fn: () => Promise<unknown>) {
	vi.useFakeTimers({ now: time, toFake: ['Date'] });
	await fn();
}
const titles = async (db: D1Database, until = 1000, limit = 10) =>
	(await listNewPages(db, { until, limit })).map((p) => p.title);

describe('新しく作ったページ（RSS）', () => {
	afterEach(() => vi.useRealTimers());

	it('作った順の新しいほうから返し、更新・追記・名前の変更では順番も日時も変わらない', async () => {
		const db = await memoryDb();
		await at(100, () => save(db, '古い', '本文'));
		await at(200, () => save(db, '新しい', '本文'));
		await at(300, () => save(db, '古い', '書き足した本文'));
		await at(400, () => appendToPage(db, { title: '古い', text: '追記' }));
		await at(500, () => renamePage(db, { from: '古い', to: '古い（改）' }));

		const rows = await listNewPages(db, { until: 1000, limit: 10 });
		expect(rows.map((p) => [p.title, p.created_at])).toEqual([
			['新しい', 200],
			['古い（改）', 100]
		]);
	});

	it('日付ページと、until よりあとに作ったページは返さない', async () => {
		const db = await memoryDb();
		await at(100, () => save(db, 'A', '本文'));
		await at(200, () => save(db, '2026/12/22', '日記'));
		await at(300, () => save(db, '2026/12', '月のまとめ'));
		await at(400, () => save(db, 'B', '本文'));

		expect(await titles(db, 399)).toEqual(['2026/12', 'A']);
		expect(await titles(db, 400)).toEqual(['B', '2026/12', 'A']);
		expect(await titles(db, 400, 1)).toEqual(['B']);
	});
});
