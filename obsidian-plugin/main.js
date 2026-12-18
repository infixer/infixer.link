/**
 * Obsidian から手元の同期（scripts/sync.ts）を動かすだけのプラグイン。
 * 左のリボンのボタンと、コマンドパレットの「ガーデンと同期」から呼ぶ。
 * vault の .obsidian/plugins/infixer-sync/ にこのフォルダの中身を置く（docs/operations.md の「手元の vault（Obsidian）への同期」）。
 */
const { Notice, Plugin } = require('obsidian');
const { execFile } = require('node:child_process');
const { existsSync } = require('node:fs');

/** 同期のコマンドがあるリポジトリ */
const REPO = '/Users/katsuseryo/project/infixer.link';
/** Obsidian のようなアプリにはターミナルの PATH が渡らないので、node と git の場所を足す */
const PATH = '/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin';
const NODE = ['/usr/local/bin/node', '/opt/homebrew/bin/node'].find((p) => existsSync(p)) ?? 'node';

/** 画像を取っている途中の「200 / 1654」のような行は出さない */
const progress = (line) => /^\s*\d+ \/ \d+$/.test(line);
const lines = (text) =>
	text
		.split('\n')
		.map((l) => l.trimEnd())
		.filter((l) => l && !progress(l));

/** お知らせを出す（timeout が 0 なら閉じるまで出したまま） */
const notify = (message, timeout) => new Notice(message, timeout);

module.exports = class InfixerSync extends Plugin {
	running = false;

	onload() {
		this.addRibbonIcon('refresh-cw', 'ガーデンと同期', () => this.sync());
		this.addCommand({ id: 'sync', name: 'ガーデンと同期', callback: () => this.sync() });
	}

	sync() {
		if (this.running) {
			notify('同期しているところです');
			return;
		}
		this.running = true;
		const working = notify('ガーデンと同期しています…', 0);
		execFile(
			NODE,
			['scripts/sync.ts'],
			{
				cwd: REPO,
				env: { ...process.env, PATH },
				timeout: 10 * 60 * 1000,
				maxBuffer: 16 * 1024 * 1024
			},
			(error, stdout, stderr) => {
				this.running = false;
				working.hide();
				const warnings = lines(stderr);
				if (error) {
					console.error('infixer-sync', error, stderr);
					notify(
						`同期できませんでした\n${(warnings.length ? warnings : [error.message]).slice(-4).join('\n')}`,
						0
					);
					return;
				}
				const report = lines(stdout).filter((l) => !l.startsWith('$ '));
				notify([...report, ...warnings.slice(0, 3)].join('\n'), warnings.length ? 0 : 10_000);
			}
		);
	}
};
