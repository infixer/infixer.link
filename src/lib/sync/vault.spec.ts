import { fc, test } from '@fast-check/vitest';
import { describe, expect, it } from 'vitest';
import { normalizeTitle, titleKey, titleProblem } from '../title.ts';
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

	it('id を足してもほかのページとぶつかるなら (id-2) にする', () => {
		const files = assignFiles([
			{ id: 1, title: 'a:b' },
			{ id: 2, title: 'a：b (3)' },
			{ id: 3, title: 'a：b' }
		]);
		expect(files.get(2)).toBe('a：b (3).md');
		expect(files.get(3)).toBe('a：b (3-2).md');
	});

	it('.md で終わるフォルダ名は . を全角にする（ほかのページのファイルとぶつからないように）', () => {
		expect(pageFile('a.md/x')).toBe('a．md/x.md');
		expect(pageFile('メモ.MD/x')).toBe('メモ．MD/x.md');
		// ちょうど 255 バイト。全角の ．（3 バイト）にした分は、前を切り詰めて収める
		const folder = pageFile(`${'あ'.repeat(84)}.md/x`).split('/')[0];
		expect(folder.endsWith('．md')).toBe(true);
		expect(new TextEncoder().encode(folder).length).toBeLessThanOrEqual(255);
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

describe('ページとファイルの対応（どんなページの組でも成り立つこと）', () => {
	/** タイトルの部品。全角にする文字、フォルダの区切り、255 バイトを超える長さ、それと任意の文字 */
	const part = fc.oneof(
		fc.constantFrom('a', 'メモ', ':', '：', '?', '#', '.', ' ', '/', 'あ'.repeat(85)),
		fc.string({ unit: 'grapheme', minLength: 1, maxLength: 3 })
	);
	const SWAP: Record<string, string> = {
		':': '：',
		'：': ':',
		'?': '？',
		'？': '?',
		'#': '＃',
		'＃': '#',
		'.': '．',
		'．': '.'
	};
	/**
	 * ページを 1 つずつ足す手順。ばらばらのタイトルではまずぶつからないので、
	 * 前に足したページのタイトルを少し変えたもの（全角と半角の入れ替え、「 (n)」、「.md/…」、後ろに足す）を混ぜる
	 */
	const step = fc.record({
		op: fc.constantFrom('new', 'swap', 'suffix', 'folder', 'extend'),
		base: fc.nat(),
		text: fc.array(part, { minLength: 1, maxLength: 4 }).map((parts) => parts.join('')),
		n: fc.integer({ min: 1, max: 8 })
	});
	/** サーバーにあるページの組。タイトルは正規化ずみで titleProblem を通り、id もタイトルのキーも重ならない */
	const pagesArb = fc
		.tuple(
			fc.array(step, { minLength: 1, maxLength: 8 }),
			fc.shuffledSubarray([1, 2, 3, 4, 5, 6, 7, 8], { minLength: 8, maxLength: 8 })
		)
		.map(([steps, ids]) => {
			const titles: string[] = [];
			for (const { op, base, text, n } of steps) {
				const b = titles[base % titles.length];
				const raw =
					b === undefined || op === 'new'
						? text
						: op === 'swap'
							? b.replace(/[:：?？#＃.．]/g, (c) => SWAP[c])
							: op === 'suffix'
								? `${b} (${n})`
								: op === 'folder'
									? `${b}.md/${text}`
									: b + text;
				const t = normalizeTitle(raw);
				if (titleProblem(t) === null && !titles.some((x) => titleKey(x) === titleKey(t))) {
					titles.push(t);
				}
			}
			return titles.map((t, i) => ({ id: ids[i], title: t }));
		});

	test.prop([pagesArb], {
		numRuns: 500,
		examples: [
			// 「 (id)」を足した名前が、別のページの名前とぶつかっていた（a：b (3).md が 2 つ）
			[
				[
					{ id: 1, title: 'a:b' },
					{ id: 2, title: 'a：b (3)' },
					{ id: 3, title: 'a：b' }
				]
			],
			// ページのファイル（a.md）と、別のページのフォルダ（a.md/）がぶつかっていた
			[
				[
					{ id: 1, title: 'a' },
					{ id: 2, title: 'a.md/x' }
				]
			]
		]
	})('どのページも、ほかのページとぶつからない自分だけのファイルに書く', (pages) => {
		const files = [...assignFiles(pages).values()];
		expect(files).not.toContain(null);
		const paths = files.map((f) => f!.toLowerCase());
		// macOS は大文字小文字を区別しないので、小文字にそろえて比べる
		expect(new Set(paths).size).toBe(paths.length);
		// あるページのファイルが、別のページのフォルダにもなっていない
		const folders = new Set(
			paths.flatMap((p) => {
				const segments = p.split('/');
				return segments.slice(1).map((_, i) => segments.slice(0, i + 1).join('/'));
			})
		);
		expect(paths.filter((p) => folders.has(p))).toEqual([]);
	});

	test.prop([pagesArb])('ファイル名は Obsidian と macOS で使える形にする', (pages) => {
		for (const file of assignFiles(pages).values()) {
			expect(file).toMatch(/\.md$/);
			for (const name of file!.split('/')) {
				expect(name).not.toBe('');
				expect(name).not.toMatch(/^\.|[\\:*?"<>|#^]/);
				expect(new TextEncoder().encode(name).length).toBeLessThanOrEqual(255);
			}
		}
	});

	test.prop([
		pagesArb.chain((pages) =>
			fc.tuple(fc.constant(pages), fc.shuffledSubarray(pages, { minLength: pages.length }))
		)
	])('渡す順番が変わっても、同じページは同じファイルになる', ([pages, shuffled]) => {
		expect(assignFiles(shuffled)).toEqual(assignFiles(pages));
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
