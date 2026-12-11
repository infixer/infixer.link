<script lang="ts">
	import { onMount } from 'svelte';
	import { EditorState } from '@codemirror/state';
	import { EditorView, keymap, placeholder } from '@codemirror/view';
	import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
	import { autocompletion, type CompletionContext } from '@codemirror/autocomplete';
	import { lightHighlight } from '../editor/highlight.ts';

	type Props = {
		title: string;
		body: string;
		rev: string | null;
		/** 保存が反映されたあと（プレビューやバックリンクの再取得に使う） */
		onsaved?: () => void;
	};
	let { title, body, rev, onsaved }: Props = $props();

	type Status = 'saved' | 'dirty' | 'saving' | 'conflict' | 'error';
	let status: Status = $state('saved');
	let conflict: { body: string; rev: string } | null = $state(null);

	let host: HTMLDivElement;
	let view: EditorView;

	// 保存の状態（描画に関係しないので $state にしない）
	let baseRev: string | null = null;
	let lastSaved = '';
	let saving = false;
	let queued = false;
	let timer: ReturnType<typeof setTimeout> | undefined;

	const SAVE_DELAY = 800;

	function schedule() {
		status = 'dirty';
		clearTimeout(timer);
		timer = setTimeout(save, SAVE_DELAY);
	}

	async function save({ keepalive = false } = {}) {
		clearTimeout(timer);
		if (saving) {
			queued = true;
			return;
		}
		const text = view.state.doc.toString();
		if (text === lastSaved && status !== 'conflict') {
			status = 'saved';
			return;
		}
		saving = true;
		status = 'saving';
		try {
			const res = await fetch('/api/page', {
				method: 'PUT',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ title, body: text, baseRev }),
				keepalive
			});
			if (res.ok) {
				baseRev = ((await res.json()) as { rev: string | null }).rev;
				lastSaved = text;
				status = view.state.doc.toString() === text ? 'saved' : 'dirty';
				onsaved?.();
			} else if (res.status === 409) {
				const { current } = (await res.json()) as { current: { body: string; rev: string } | null };
				resolveConflict(current);
			} else {
				status = 'error';
			}
		} catch {
			status = 'error';
		} finally {
			saving = false;
			if (queued || status === 'dirty') {
				queued = false;
				schedule();
			}
		}
	}

	/**
	 * 競合の解決。RSS やショートカットからの追記は常に末尾なので、
	 * サーバー側が「最後に保存した内容 + 末尾への追加」なら追加分を手元に足して保存し直す。
	 */
	function resolveConflict(current: { body: string; rev: string } | null) {
		if (!current) {
			// どこかで削除された → 作り直す
			baseRev = null;
			lastSaved = '';
			queued = true;
			return;
		}
		const base = lastSaved.replace(/\n+$/, '');
		if (current.body.startsWith(base)) {
			const added = current.body.slice(base.length).replace(/^\n+/, '');
			const doc = view.state.doc.toString();
			const sep = doc === '' || doc.endsWith('\n') ? '' : '\n';
			view.dispatch({ changes: { from: view.state.doc.length, insert: sep + added } });
			baseRev = current.rev;
			lastSaved = current.body;
			queued = true;
			return;
		}
		conflict = current;
		status = 'conflict';
	}

	function keepMine() {
		if (!conflict) return;
		baseRev = conflict.rev;
		lastSaved = conflict.body;
		conflict = null;
		void save();
	}

	function takeTheirs() {
		if (!conflict) return;
		view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: conflict.body } });
		baseRev = conflict.rev;
		lastSaved = conflict.body;
		conflict = null;
		status = 'saved';
	}

	/** [[ で既存タイトルを補完 */
	async function completeTitles(ctx: CompletionContext) {
		const match = ctx.matchBefore(/\[\[[^\]\n]*$/);
		if (!match) return null;
		const q = match.text.slice(2);
		const res = await fetch(`/api/titles?q=${encodeURIComponent(q)}`);
		if (!res.ok) return null;
		const titles = (await res.json()) as string[];
		return {
			from: match.from + 2,
			options: titles.map((t) => ({ label: t, apply: `${t}]]` })),
			validFor: /^[^\]\n]*$/
		};
	}

	/** ページを離れる前に未保存分を送る */
	function flush() {
		if (status === 'dirty') void save({ keepalive: true });
	}

	onMount(() => {
		baseRev = rev;
		lastSaved = body;

		view = new EditorView({
			parent: host,
			state: EditorState.create({
				doc: body,
				extensions: [
					history(),
					lightHighlight,
					autocompletion({ override: [completeTitles], activateOnTyping: true }),
					keymap.of([
						{
							key: 'Mod-s',
							run: () => {
								void save();
								return true;
							}
						},
						indentWithTab,
						...defaultKeymap,
						...historyKeymap
					]),
					EditorView.lineWrapping,
					placeholder('書きはじめる…  [[ でリンク'),
					EditorView.updateListener.of((u) => {
						if (u.docChanged) schedule();
					})
				]
			})
		});

		// すぐ書けるように末尾にカーソル
		view.dispatch({ selection: { anchor: view.state.doc.length }, scrollIntoView: true });
		view.focus();

		window.addEventListener('pagehide', flush);
		return () => {
			window.removeEventListener('pagehide', flush);
			flush();
			view.destroy();
		};
	});

	const labels: Record<Status, string> = {
		saved: '保存済み',
		dirty: '編集中',
		saving: '保存中…',
		conflict: '競合',
		error: '保存に失敗しました'
	};
</script>

<div class="editor" bind:this={host}></div>
<p class="status" data-status={status} aria-live="polite">{labels[status]}</p>

{#if conflict}
	<div class="conflict" role="alert">
		<p>別の場所でこのページが更新されています。</p>
		<button type="button" onclick={keepMine}>手元の内容で上書き</button>
		<button type="button" onclick={takeTheirs}>サーバーの内容を読み込む</button>
	</div>
{/if}

<style>
	.editor {
		border: 1px solid var(--color-border);
		border-radius: var(--radius);
		background: var(--color-bg);
	}

	.editor :global(.cm-editor) {
		min-block-size: 50dvh;
		font-size: var(--text-base);
	}

	.editor :global(.cm-editor.cm-focused) {
		outline: 2px solid var(--color-focus);
		outline-offset: -1px;
	}

	.editor :global(.cm-scroller) {
		font-family: var(--font-sans);
		line-height: 1.8;
	}

	.editor :global(.cm-content) {
		padding: var(--space-4);
	}

	.editor :global(.cm-x-link),
	.editor :global(.cm-x-tag) {
		color: var(--color-link);
	}

	.editor :global(.cm-x-url) {
		color: var(--color-muted);
		text-decoration: underline;
	}

	.editor :global(.cm-x-heading) {
		font-weight: 700;
	}

	.editor :global(.cm-x-quote) {
		color: var(--color-muted);
	}

	.status {
		margin-block: var(--space-2) 0;
		font-size: var(--text-xs);
		color: var(--color-muted);
	}

	.status[data-status='error'],
	.status[data-status='conflict'] {
		color: var(--color-danger);
	}

	.conflict {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		margin-block-start: var(--space-3);
		padding: var(--space-3);
		border: 1px solid var(--color-danger);
		border-radius: var(--radius);
	}

	.conflict p {
		margin: 0;
		flex-basis: 100%;
	}
</style>
