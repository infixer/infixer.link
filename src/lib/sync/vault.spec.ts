import { describe, expect, it } from 'vitest';
import {
	assignFiles,
	emptyState,
	fileContent,
	imageRefs,
	pageFile,
	planSync,
	type SyncPage
} from './vault.ts';

const page = (id: number, title: string, body = `${title} の本文`, rev = `r${id}`): SyncPage => ({
	id,
	title,
	body,
	rev,
	updated_at: 1_700_000_000_000 + id
});
/** テスト用のハッシュ（中身そのもの） */
const hash = (s: string) => `#${s}`;

/** 一度同期したあとの状態と、手元のファイル */
function synced(pages: SyncPage[]) {
	const plan = planSync(pages, emptyState(), () => null, hash);
	const disk = new Map(plan.writes.map((w) => [w.file, w.content]));
	return { state: plan.state, disk };
}
const reader = (disk: Map<string, string>) => (file: string) => {
	const content = disk.get(file);
	return content === undefined ? null : hash(content);
};

describe('ページとファイルの対応', () => {
	it('タイトルの / はフォルダ、Obsidian で使えない文字は全角', () => {
		expect(pageFile('2026/12/11')).toBe('2026/12/11.md');
		expect(pageFile('四方対象: 入門')).toBe('四方対象： 入門.md');
		expect(pageFile('F# と C#?')).toBe('F＃ と C＃？.md');
		expect(pageFile('.hidden')).toBe('．hidden.md');
	});

	it('長すぎる名前は 255 バイトに収める', () => {
		const file = pageFile('あ'.repeat(100));
		expect(new TextEncoder().encode(file).length).toBeLessThanOrEqual(255);
		expect(file.endsWith('.md')).toBe(true);
	});

	it('ぶつかったら後から作ったページに id を足す（大文字小文字は区別しない）', () => {
		const files = assignFiles([
			{ id: 2, title: 'a：b' },
			{ id: 1, title: 'a:b' },
			{ id: 3, title: 'A：B' }
		]);
		expect(files.get(1)).toBe('a：b.md');
		expect(files.get(2)).toBe('a：b (2).md');
		expect(files.get(3)).toBe('A：B (3).md');
	});

	it('手元だけのフォルダには入れない', () => {
		expect(assignFiles([{ id: 1, title: 'private/x' }]).get(1)).toBeNull();
		expect(assignFiles([{ id: 1, title: 'privateな話' }]).get(1)).toBe('privateな話.md');
	});

	it('中身は frontmatter と本文そのまま', () => {
		expect(fileContent({ id: 7, title: 'a "b"', body: '本文\n' })).toBe(
			'---\nid: 7\ntitle: "a \\"b\\""\n---\n本文\n'
		);
	});

	it('本文の画像（/files/…）を拾う', () => {
		expect(
			imageRefs(
				'![](/files/cosense/a1.webp) と [x](/files/img/b2.png)\n![](/files/cosense/a1.webp)'
			)
		).toEqual(['/files/cosense/a1.webp', '/files/img/b2.png']);
		expect(imageRefs('/files だけ')).toEqual([]);
	});
});

describe('同期ですること', () => {
	it('はじめては全部書く', () => {
		const plan = planSync([page(1, 'a'), page(2, 'b/c')], emptyState(), () => null, hash);
		expect(plan.writes.map((w) => w.file)).toEqual(['a.md', 'b/c.md']);
		expect(plan.writes[0].mtime).toBe(1_700_000_000_001);
		expect(plan.state.pages['2'].file).toBe('b/c.md');
	});

	it('どちらも変わっていなければ何もしない', () => {
		const pages = [page(1, 'a')];
		const { state, disk } = synced(pages);
		const plan = planSync(pages, state, reader(disk), hash);
		expect(plan).toMatchObject({ writes: [], removes: [], backups: [] });
	});

	it('サーバーで変わったら書き直す', () => {
		const { state, disk } = synced([page(1, 'a')]);
		const plan = planSync([page(1, 'a', '新しい本文', 'r9')], state, reader(disk), hash);
		expect(plan.writes.map((w) => w.content)).toEqual([
			fileContent({ id: 1, title: 'a', body: '新しい本文' })
		]);
		expect(plan.backups).toEqual([]);
	});

	it('手元で書き換えていたら退避してからサーバーの内容に戻す', () => {
		const pages = [page(1, 'a')];
		const { state, disk } = synced(pages);
		disk.set('a.md', '手元で書いた');
		const plan = planSync(pages, state, reader(disk), hash);
		expect(plan.backups).toEqual(['a.md']);
		expect(plan.writes.map((w) => w.file)).toEqual(['a.md']);
	});

	it('手元で消したら書き戻す', () => {
		const pages = [page(1, 'a')];
		const { state, disk } = synced(pages);
		disk.delete('a.md');
		const plan = planSync(pages, state, reader(disk), hash);
		expect(plan).toMatchObject({ writes: [{ file: 'a.md' }], backups: [], removes: [] });
	});

	it('名前が変わったら前のファイルを消して新しい名前で書く', () => {
		const { state, disk } = synced([page(1, 'a')]);
		const plan = planSync([page(1, 'b', 'a の本文')], state, reader(disk), hash);
		expect(plan.removes).toEqual(['a.md']);
		expect(plan.writes.map((w) => w.file)).toEqual(['b.md']);
	});

	it('名前を入れ替えても消さない', () => {
		const { state, disk } = synced([page(1, 'a'), page(2, 'b')]);
		const plan = planSync([page(1, 'b'), page(2, 'a')], state, reader(disk), hash);
		expect(plan.removes).toEqual([]);
		expect(plan.writes.map((w) => w.file).toSorted()).toEqual(['a.md', 'b.md']);
	});

	it('サーバーで消えたら消す。手元で書き換えていたら退避してから', () => {
		const { state, disk } = synced([page(1, 'a'), page(2, 'b')]);
		disk.set('b.md', '手元で書いた');
		const plan = planSync([], state, reader(disk), hash);
		expect(plan.deleted).toBe(2);
		expect(plan.removes.toSorted()).toEqual(['a.md', 'b.md']);
		expect(plan.backups).toEqual(['b.md']);
	});

	it('同じ名前の手元のファイル（同期していないもの）は退避してから書く', () => {
		const disk = new Map([['a.md', '前からあった']]);
		const plan = planSync([page(1, 'a')], emptyState(), reader(disk), hash);
		expect(plan.backups).toEqual(['a.md']);
		const same = new Map([['a.md', fileContent(page(1, 'a'))]]);
		expect(planSync([page(1, 'a')], emptyState(), reader(same), hash).writes).toEqual([]);
	});

	it('サーバーのページは private/ に書かない', () => {
		const plan = planSync([page(1, 'private/x')], emptyState(), () => null, hash);
		expect(plan.writes).toEqual([]);
		expect(plan.skipped).toHaveLength(1);
	});
});
