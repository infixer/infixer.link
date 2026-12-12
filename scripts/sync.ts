/**
 * 手元の vault（Obsidian）にガーデンの全ページと画像を書き出す。
 * docs/local-sync.md の 1 段目（サーバー → 手元の一方向）。
 *
 *   node scripts/sync.ts [--vault <dir>] [--local] [--dry-run] [--no-images] [--git] [--allow-deletes]
 *
 * - --git を付けたときだけ、vault を git でコミットして push する（バックアップ用。ふだんは使わない）
 *
 * - vault は既定で ~/infixer.link。private/ など手元だけのフォルダには触らない
 * - 公開ページのファイルは読むだけ。手元で書き換えたものは .sync/conflicts/ に退避してからサーバーの内容に戻す
 * - 本番は edit.infixer.link/api/sync/pages を、同期用の Service Token
 *   （~/.config/infixer-link/service-token-sync.json）で読む。--local は開発サーバー（pnpm dev）から
 * - サーバーで消えたページが多すぎるとき（MAX_DELETES より多い）は、何もせずに止める
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
	closeSync,
	copyFileSync,
	existsSync,
	mkdirSync,
	openSync,
	readdirSync,
	readFileSync,
	rmdirSync,
	rmSync,
	unlinkSync,
	utimesSync,
	writeFileSync
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import {
	emptyState,
	imageRefs,
	planSync,
	type SyncPage,
	type SyncState
} from '../src/lib/sync/vault.ts';
import { pool } from './lib/cloudflare.ts';

const { values: opts } = parseArgs({
	options: {
		vault: { type: 'string', default: join(homedir(), 'infixer.link') },
		local: { type: 'boolean', default: false },
		'dry-run': { type: 'boolean', default: false },
		'no-images': { type: 'boolean', default: false },
		git: { type: 'boolean', default: false },
		'allow-deletes': { type: 'boolean', default: false }
	}
});
const vault = opts.vault;
const dryRun = opts['dry-run'];
const MAX_DELETES = 20;

const ORIGIN = opts.local ? 'http://edit.localhost:5173' : 'https://edit.infixer.link';
/** 画像は R2 の公開ドメインから（手元は開発サーバーの /files/ ルート） */
const MEDIA_ORIGIN = opts.local ? 'http://edit.localhost:5173' : 'https://files.infixer.link';
const TOKEN_FILE = join(homedir(), '.config/infixer-link/service-token-sync.json');

function headers(): Record<string, string> {
	if (opts.local) return {};
	if (!existsSync(TOKEN_FILE)) throw new Error(`同期用の鍵がありません: ${TOKEN_FILE}`);
	const token = JSON.parse(readFileSync(TOKEN_FILE, 'utf8')) as {
		client_id: string;
		client_secret: string;
	};
	return { 'cf-access-client-id': token.client_id, 'cf-access-client-secret': token.client_secret };
}

async function fetchPages(): Promise<SyncPage[]> {
	const auth = headers();
	const pages: SyncPage[] = [];
	for (let after: number | null = 0; after !== null;) {
		// 鍵が違うと Access はログイン画面へ転送する。転送を追わずにエラーにする
		const res = await fetch(`${ORIGIN}/api/sync/pages?after=${after}`, {
			headers: auth,
			redirect: 'manual'
		});
		if (!res.ok)
			throw new Error(
				`ページを読めませんでした（${res.status}）。鍵か Access の設定を確かめてください`
			);
		const data = (await res.json()) as { pages: SyncPage[]; next: number | null };
		pages.push(...data.pages);
		after = data.next;
	}
	return pages;
}

const sha256 = (s: string | Buffer) => createHash('sha256').update(s).digest('hex');
const inVault = (file: string) => join(vault, file);
const statePath = inVault('.sync/state.json');

function localHash(file: string): string | null {
	const path = inVault(file);
	return existsSync(path) ? sha256(readFileSync(path)) : null;
}

/** 消したファイルのフォルダが空になったら消す（vault の一番上まで） */
function pruneDirs(file: string) {
	for (let dir = dirname(file); dir !== '.'; dir = dirname(dir)) {
		const path = inVault(dir);
		if (!existsSync(path) || readdirSync(path).length > 0) return;
		rmdirSync(path);
	}
}

async function downloadImages(pages: SyncPage[]): Promise<{ got: number; failed: string[] }> {
	const missing = [...new Set(pages.flatMap((p) => imageRefs(p.body)))].filter(
		(ref) => !existsSync(inVault(ref.slice(1)))
	);
	console.log(`画像：手元にないもの ${missing.length} 件`);
	if (dryRun) return { got: 0, failed: [] };
	const failed: string[] = [];
	let got = 0;
	await pool(missing, 8, async (ref) => {
		const res = await fetch(MEDIA_ORIGIN + ref).catch(() => null);
		if (!res?.ok) {
			failed.push(ref);
			return;
		}
		const path = inVault(ref.slice(1));
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, Buffer.from(await res.arrayBuffer()));
		if (++got % 200 === 0) console.log(`  ${got} / ${missing.length}`);
	});
	return { got, failed };
}

function git(...args: string[]): string {
	return execFileSync('git', ['-C', vault, ...args], { encoding: 'utf8' });
}

function commitAndPush(summary: string) {
	if (!existsSync(inVault('.git'))) {
		console.log('vault が git のリポジトリではないので、コミットはしません');
		return;
	}
	git('add', '-A');
	if (git('status', '--porcelain').trim()) {
		const stamp = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Tokyo' }).slice(0, 16);
		git('commit', '-q', '-m', `同期 ${stamp}（${summary}）`);
		console.log('git：コミットしました');
	} else {
		console.log('git：変更なし');
	}
	// 前回 push できなかった分も送るので、変更がなくても push する（送るものがなければすぐ終わる）
	const remote = git('remote').trim().split('\n')[0];
	if (!remote) return;
	try {
		git('push', '-q', '-u', remote, 'HEAD');
		console.log(`git：${remote} に push しました`);
	} catch (error) {
		console.warn('git：push できませんでした（次の同期でまた送ります）', (error as Error).message);
	}
}

/**
 * 同時に 2 つ動かない（Obsidian のボタンと毎週の自動実行が重なると、同じファイルを同時に書いてしまう）。
 * 前の同期が途中で落ちて印だけ残っていたら、その印は無視して進む
 */
function lock(): boolean {
	const path = inVault('.sync/lock');
	mkdirSync(dirname(path), { recursive: true });
	try {
		closeSync(openSync(path, 'wx'));
	} catch {
		const pid = Number(readFileSync(path, 'utf8'));
		try {
			if (pid) process.kill(pid, 0);
			if (pid) return false;
		} catch {
			// 印を残したプロセスはもう無い
		}
	}
	writeFileSync(path, String(process.pid));
	process.on('exit', () => {
		if (readFileSync(path, 'utf8') === String(process.pid)) unlinkSync(path);
	});
	return true;
}

// ---- ここから ----

if (!existsSync(vault)) throw new Error(`vault がありません: ${vault}`);
if (!dryRun && !lock()) {
	console.log('別の同期が動いているので、今回はしません');
	process.exit(0);
}
const prev: SyncState = existsSync(statePath)
	? (JSON.parse(readFileSync(statePath, 'utf8')) as SyncState)
	: emptyState();

const pages = await fetchPages();
if (pages.length === 0)
	throw new Error('サーバーのページが 0 件でした。念のため何もせずに止めます');
const plan = planSync(pages, prev, localHash, sha256);
console.log(
	`ページ ${pages.length} 件 / 書く ${plan.writes.length} / 消す ${plan.removes.length}` +
		`（サーバーで消えた ${plan.deleted}）/ 退避 ${plan.backups.length}`
);
for (const s of plan.skipped) console.warn(`  書き出さない：${s.title}（${s.reason}）`);
if (plan.deleted > MAX_DELETES && !opts['allow-deletes']) {
	throw new Error(
		`サーバーで消えたページが ${plan.deleted} 件あります。意図したものなら --allow-deletes を付けてください`
	);
}

if (!dryRun) {
	const stamp = new Date().toISOString().replaceAll(/[:.]/g, '-');
	for (const file of plan.backups) {
		const to = inVault(join('.sync/conflicts', stamp, file));
		mkdirSync(dirname(to), { recursive: true });
		copyFileSync(inVault(file), to);
		console.warn(`  手元で書き換えてあったので退避：${file} → .sync/conflicts/${stamp}/`);
	}
	for (const file of plan.removes) {
		rmSync(inVault(file), { force: true });
		pruneDirs(file);
	}
	for (const { file, content, mtime } of plan.writes) {
		const path = inVault(file);
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, content);
		// Obsidian の「更新順」がガーデンの更新日時と同じになるように
		utimesSync(path, new Date(mtime), new Date(mtime));
	}
	mkdirSync(dirname(statePath), { recursive: true });
	writeFileSync(statePath, `${JSON.stringify(plan.state, null, '\t')}\n`);
}

const images = opts['no-images'] ? null : await downloadImages(pages);
if (images?.failed.length) {
	console.warn(`画像を取れなかったもの ${images.failed.length} 件`);
	for (const ref of images.failed.slice(0, 20)) console.warn(`  ${ref}`);
}

if (dryRun) console.log('（--dry-run なので書き込んでいません）');
else if (opts.git) {
	commitAndPush(
		`書く ${plan.writes.length}・消す ${plan.removes.length}` +
			(images?.got ? `・画像 ${images.got}` : '')
	);
}
