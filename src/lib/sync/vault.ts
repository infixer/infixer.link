/**
 * 手元の vault（Obsidian）への書き出し（docs/local-sync.md の 1 段目）。
 * ファイルを読み書きしない部分だけをここに置く（scripts/sync.ts が使う。サーバーには載らない）。
 *
 * - 1 ページ 1 ファイル。タイトルの / はフォルダ。本文はそのまま、先頭に id と title の frontmatter
 * - 公開ページのファイルは手元では読むだけ。書き換えても次の同期でサーバーの内容に戻す（書き換えた内容は退避する）
 * - private/ など LOCAL_ONLY の下は触らない（サーバーのページがそこに入ることもない）
 */

export type SyncPage = { id: number; title: string; body: string; rev: string; updated_at: number };

/** 前回の同期でページごとに書いたファイルと、その中身のハッシュ（.sync/state.json） */
export type SyncState = {
	version: 1;
	pages: Record<string, { file: string; rev: string; hash: string }>;
};

export const emptyState = (): SyncState => ({ version: 1, pages: {} });

/** 同期が触らない、手元だけの場所（vault の一番上のフォルダ） */
export const LOCAL_ONLY = new Set(['private', 'files', '.obsidian', '.sync', '.git', '.trash']);

/** macOS（APFS）のファイル名の上限（UTF-8 のバイト数） */
const MAX_NAME_BYTES = 255;

/** Obsidian でファイル名に使えない（リンクが壊れる）文字は全角にする。正しいタイトルは frontmatter に残る */
const FULLWIDTH: Record<string, string> = {
	'\\': '＼',
	':': '：',
	'*': '＊',
	'?': '？',
	'"': '＂',
	'<': '＜',
	'>': '＞',
	'|': '｜',
	'#': '＃',
	'^': '＾'
};

const encoder = new TextEncoder();
const bytes = (s: string) => encoder.encode(s).length;

function truncate(s: string, max: number): string {
	if (bytes(s) <= max) return s;
	let out = '';
	for (const ch of s) {
		if (bytes(out + ch) > max) break;
		out += ch;
	}
	return out;
}

function segment(raw: string, reserve: number): string {
	let s = raw.replace(/[\\:*?"<>|#^]/g, (c) => FULLWIDTH[c]);
	// 先頭の . は隠しファイルになるので全角に
	if (s.startsWith('.')) s = `．${s.slice(1)}`;
	return truncate(s, MAX_NAME_BYTES - reserve);
}

/**
 * フォルダの名前。.md で終わる名前は . を全角にする。
 * ページのファイル（a.md）と、別のページ（a.md/x）のフォルダ（a.md/）が同じ名前にならないように
 */
function folder(raw: string): string {
	const s = segment(raw, 0);
	return /\.md$/i.test(s)
		? truncate(s.slice(0, -3), MAX_NAME_BYTES - bytes('．md')) + `．${s.slice(-2)}`
		: s;
}

/** タイトル → vault の中のファイルのパス（suffix は名前がぶつかったときに足す） */
export function pageFile(title: string, suffix = ''): string {
	const parts = title.split('/');
	const last = parts.length - 1;
	return (
		parts
			.map((p, i) => (i === last ? segment(p, bytes(`${suffix}.md`)) + suffix : folder(p)))
			.join('/') + '.md'
	);
}

/**
 * 全ページのファイルを決める。全角にしたり切り詰めたりして名前がぶつかったら、後から作ったページ（id が大きい方）に
 * 「 (id)」を足す。それもほかのページの名前とぶつかったら「 (id-2)」「 (id-3)」…と空いている名前まで進める。
 * macOS は大文字小文字を区別しないので、区別せずに比べる。
 * LOCAL_ONLY の下に入るページは null（サーバーではそういうタイトルを作れないが、念のため）
 */
export function assignFiles(pages: Pick<SyncPage, 'id' | 'title'>[]): Map<number, string | null> {
	const used = new Set<string>();
	const files = new Map<number, string | null>();
	for (const page of pages.toSorted((a, b) => a.id - b.id)) {
		let file = pageFile(page.title);
		if (LOCAL_ONLY.has(file.split('/')[0].toLowerCase())) {
			files.set(page.id, null);
			continue;
		}
		for (let n = 1; used.has(file.toLowerCase()); n++) {
			file = pageFile(page.title, n === 1 ? ` (${page.id})` : ` (${page.id}-${n})`);
		}
		used.add(file.toLowerCase());
		files.set(page.id, file);
	}
	return files;
}

/** ファイルの中身。title は JSON の文字列にする（YAML としてもそのまま読める） */
export function fileContent(page: Pick<SyncPage, 'id' | 'title' | 'body'>): string {
	return `---\nid: ${page.id}\ntitle: ${JSON.stringify(page.title)}\n---\n${page.body}`;
}

/** 本文が使っている画像（/files/…）。R2 のキーと同じ形 */
export function imageRefs(body: string): string[] {
	return [...new Set(body.match(/\/files\/[\w.-]+(?:\/[\w.-]+)+/g) ?? [])];
}

export type SyncPlan = {
	/** 書き換える前に .sync/conflicts/ へ退避する（手元で書き換えてあった）ファイル */
	backups: string[];
	/** 消すファイル（サーバーで消えたページと、名前が変わったページの前のファイル） */
	removes: string[];
	writes: { file: string; content: string; mtime: number }[];
	/** サーバーで消えたページの数（多すぎたら止めるため） */
	deleted: number;
	skipped: { title: string; reason: string }[];
	state: SyncState;
};

/**
 * 前回の同期の記録・手元のファイル・サーバーのページの 3 つを比べて、することを決める。
 * localHash は vault の中のファイルの中身のハッシュ（無ければ null）、hash は文字列のハッシュ。
 */
export function planSync(
	pages: SyncPage[],
	prev: SyncState,
	localHash: (file: string) => string | null,
	hash: (content: string) => string
): SyncPlan {
	const plan: SyncPlan = {
		backups: [],
		removes: [],
		writes: [],
		deleted: 0,
		skipped: [],
		state: emptyState()
	};
	const files = assignFiles(pages);
	// 前回どれかのページのファイルだった場所（そのページが動く・消えるので、退避しなくてよい）
	const owned = new Set(Object.values(prev.pages).map((p) => p.file.toLowerCase()));

	for (const page of pages) {
		const file = files.get(page.id);
		if (!file) {
			plan.skipped.push({ title: page.title, reason: '手元だけのフォルダと同じ名前' });
			continue;
		}
		const content = fileContent(page);
		const h = hash(content);
		plan.state.pages[page.id] = { file, rev: page.rev, hash: h };
		const write = { file, content, mtime: page.updated_at };

		const before = prev.pages[page.id];
		if (!before) {
			const local = owned.has(file.toLowerCase()) ? null : localHash(file);
			if (local === h) continue;
			if (local !== null) plan.backups.push(file);
			plan.writes.push(write);
			continue;
		}
		const local = localHash(before.file);
		if (local !== null && local !== before.hash) plan.backups.push(before.file);
		if (before.file === file) {
			if (local !== h) plan.writes.push(write);
			continue;
		}
		// 名前が変わった：前のファイルを消して新しい名前で書く。新しい名前に手元のファイルがあれば退避
		if (local !== null) plan.removes.push(before.file);
		const target = owned.has(file.toLowerCase()) ? null : localHash(file);
		if (target !== null && target !== h) plan.backups.push(file);
		plan.writes.push(write);
	}

	const alive = new Set(pages.map((p) => String(p.id)));
	for (const [id, before] of Object.entries(prev.pages)) {
		if (alive.has(id)) continue;
		plan.deleted++;
		const local = localHash(before.file);
		if (local === null) continue;
		if (local !== before.hash) plan.backups.push(before.file);
		plan.removes.push(before.file);
	}
	// 名前の変更で、あるページの前のファイルに別のページを書くこともある。消す方は書く方と重ならないように
	const written = new Set(plan.writes.map((w) => w.file.toLowerCase()));
	plan.removes = plan.removes.filter((f) => !written.has(f.toLowerCase()));
	return plan;
}
