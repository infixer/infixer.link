<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { EditorState } from '@codemirror/state';
	import {
		EditorView,
		drawSelection,
		highlightActiveLine,
		keymap,
		placeholder
	} from '@codemirror/view';
	import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
	import { autocompletion, type CompletionContext } from '@codemirror/autocomplete';
	import { reachableField, linkKeys, livePreview, setCards, setReachable } from '../editor/live.ts';
	import { renameLinks } from '../markup/rename.ts';
	import { linkWrap } from '../editor/link-wrap.ts';
	import { listIndent } from '../editor/list-indent.ts';
	import { linkReveal, revealLink } from '../editor/reveal.ts';
	import { iconKey } from '../editor/icon.ts';
	import { contentName, prepareImage } from '../editor/image.ts';
	import { aboveKeyboard } from '../editor/keyboard.ts';
	import { insertPickedImages, pasteHandlers } from '../editor/paste.ts';
	import type { LinkCard } from '../unfurl.ts';
	import type { XPost } from '../x-post.ts';
	import ImageDialog from './ImageDialog.svelte';

	type Props = {
		title: string;
		body: string;
		rev: string | null;
		/** 本文中のリンク先のうち行き先があるもののキー（ページがある、またはほかのページからも張られている） */
		reachable: string[];
		/**
		 * 開いたときにカーソルを末尾に置いてすぐ書けるようにするか。
		 * 'end' は末尾までスクロール、'quiet' はスクロールしない（カレンダーの下に置くとき）
		 */
		autofocus?: 'end' | 'quiet' | false;
		/**
		 * 被リンクから飛んできたとき、その先のページのキー。開いたときに、そのページへリンクしている箇所まで送る
		 * （autofocus より優先）
		 */
		reveal?: string | null;
		/** 保存が反映されたあと */
		onsaved?: () => void;
		/** 保存した本文のリンク先が変わったとき（関連ページを取り直す） */
		onlinkschange?: () => void;
	};
	let {
		title,
		body,
		rev,
		reachable,
		autofocus = false,
		reveal = null,
		onsaved,
		onlinkschange
	}: Props = $props();

	type Status = 'saved' | 'dirty' | 'saving' | 'conflict' | 'error';
	let status: Status = $state('saved');
	let conflict: { body: string; rev: string } | null = $state(null);
	/** 画像を送れなかったときなどの一時的なお知らせ */
	let notice: string | null = $state(null);
	let noticeTimer: ReturnType<typeof setTimeout> | undefined;

	function showNotice(message: string) {
		notice = message;
		clearTimeout(noticeTimer);
		noticeTimer = setTimeout(() => (notice = null), 6000);
	}

	let host: HTMLDivElement;
	let view: EditorView | undefined;

	/**
	 * 保存先のタイトル。開いたときに決め、名前を変えたとき（renamed）だけ変わる。
	 * props の title はページを移る瞬間に次のページの値になるので、閉じるときの保存には使えない。
	 */
	let currentTitle = '';

	// 保存の状態（描画に関係しないので $state にしない）
	let baseRev: string | null = null;
	let lastSaved = '';
	let lastLinks = new Set<string>();
	let saving = false;
	let queued = false;
	let timer: ReturnType<typeof setTimeout> | undefined;

	const SAVE_DELAY = 800;

	function schedule() {
		status = 'dirty';
		clearTimeout(timer);
		timer = setTimeout(save, SAVE_DELAY);
	}

	function sameSet(a: Set<string>, b: Set<string>) {
		return a.size === b.size && [...a].every((k) => b.has(k));
	}

	async function save({ keepalive = false } = {}) {
		clearTimeout(timer);
		if (!view) return;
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
				body: JSON.stringify({ title: currentTitle, body: text, baseRev }),
				keepalive
			});
			if (res.ok) {
				baseRev = ((await res.json()) as { rev: string | null }).rev;
				lastSaved = text;
				status = view.state.doc.toString() === text ? 'saved' : 'dirty';
				onsaved?.();
				const links = linkKeys(text);
				if (!sameSet(links, lastLinks)) {
					lastLinks = links;
					onlinkschange?.();
				}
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
	 * 競合の解決。ショートカットからの追記は常に末尾なので、
	 * サーバー側が「最後に保存した内容 + 末尾への追加」なら追加分を手元に足して保存し直す。
	 */
	function resolveConflict(current: { body: string; rev: string } | null) {
		if (!view) return;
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
		if (!conflict || !view) return;
		view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: conflict.body } });
		baseRev = conflict.rev;
		lastSaved = conflict.body;
		conflict = null;
		status = 'saved';
	}

	// ---- リンクカード（URL だけの行）の中身。まとめて聞き、まだ取れていない分はあとでもう一度 ----

	// 描画に使わない（保存の状態と同じく $state にしない）
	// oxlint-disable-next-line svelte/prefer-svelte-reactivity -- 描画に使わない
	const cardQueue = new Set<string>();
	// oxlint-disable-next-line svelte/prefer-svelte-reactivity -- 描画に使わない
	const cardTries = new Map<string, number>();
	let cardTimer: ReturnType<typeof setTimeout> | undefined;
	const MAX_CARD_TRIES = 4;

	function loadCards(urls: string[], delay = 300) {
		for (const u of urls) {
			const tries = cardTries.get(u) ?? 0;
			if (tries >= MAX_CARD_TRIES) continue;
			cardTries.set(u, tries + 1);
			cardQueue.add(u);
		}
		clearTimeout(cardTimer);
		if (cardQueue.size > 0) cardTimer = setTimeout(flushCards, delay);
	}

	async function flushCards() {
		const urls = [...cardQueue].slice(0, 30);
		for (const u of urls) cardQueue.delete(u);
		const res = await fetch('/api/cards', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ urls })
		}).catch(() => null);
		const cards = res?.ok
			? ((await res.json()) as { cards: Record<string, LinkCard | null> }).cards
			: {};
		view?.dispatch({ effects: setCards.of(new Map(Object.entries(cards))) });
		// 1 回で取りに行ける数には上限があるので、残りは続けて聞く
		loadCards(
			urls.filter((u) => !(u in cards)),
			1000
		);
		if (cardQueue.size > 0) loadCards([], 1000);
	}

	// ---- 貼り付け ----

	async function uploadImage(file: File): Promise<string> {
		const image = await prepareImage(file);
		const res = await fetch(`/api/files?name=${await contentName(image)}`, {
			method: 'PUT',
			headers: { 'content-type': image.blob.type },
			body: image.blob
		});
		if (!res.ok) throw new Error(`画像を送れませんでした（${res.status}）`);
		return ((await res.json()) as { path: string }).path;
	}

	async function fetchXPost(url: string): Promise<XPost | null> {
		const res = await fetch(`/api/x?url=${encodeURIComponent(url)}`);
		return res.ok ? ((await res.json()) as { post: XPost }).post : null;
	}

	const pasteOptions = { uploadImage, fetchXPost, onError: showNotice };

	// ---- 画像を選ぶボタン（ドロップできないスマホ用） ----

	let imageInput: HTMLInputElement;
	let imageButton: HTMLButtonElement;

	function onpick() {
		const files = [...(imageInput.files ?? [])];
		// 同じ画像をもう一度選んでも change が起きるように空にする
		imageInput.value = '';
		if (view && files.length > 0) void insertPickedImages(view, files, pasteOptions);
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

	function navigate(href: string, newTab: boolean) {
		if (newTab) window.open(href, '_blank', 'noopener,noreferrer');
		else void goto(href);
	}

	// ---- 画像のクリックで大きく見せる ----

	let imageDialog: ImageDialog;
	/** 開いている画像の、本文での位置 */
	let imagePos = 0;

	function openImage(image: { src: string; alt: string }, pos: number) {
		imagePos = pos;
		imageDialog.open(image);
	}

	function editImage() {
		if (!view) return;
		const anchor = Math.min(imagePos, view.state.doc.length);
		view.dispatch({ selection: { anchor }, scrollIntoView: true });
		view.focus();
	}

	/**
	 * 保存待ちのものを今すぐ保存し、終わるまで待つ（名前を変える前に使う）。
	 * 保存できた（または保存するものがない）なら true
	 */
	export async function flushNow(): Promise<boolean> {
		clearTimeout(timer);
		for (let i = 0; i < 100; i++) {
			if (status === 'saved' && !saving) return true;
			if (status === 'conflict' || status === 'error') return false;
			if (saving) await new Promise((resolve) => setTimeout(resolve, 50));
			else await save();
		}
		return false;
	}

	/**
	 * 名前を変えたあとに呼ぶ。以後の保存先を新しい名前にし、
	 * 本文中の自分自身へのリンクも書き換える
	 */
	export function renamed(to: string, fromKey: string) {
		currentTitle = to;
		if (view) {
			const doc = view.state.doc;
			const before = doc.toString().split('\n');
			const after = renameLinks(doc.toString(), fromKey, to).split('\n');
			// 変わった行だけ置き換える（カーソルの位置を保つ）
			const changes = after.flatMap((text, i) => {
				if (text === before[i]) return [];
				const line = doc.line(i + 1);
				return [{ from: line.from, to: line.to, insert: text }];
			});
			if (changes.length > 0) view.dispatch({ changes });
		}
	}

	/** いまの本文（まだ保存していない分も含む） */
	export function source(): string {
		return view?.state.doc.toString() ?? body;
	}

	/** 本文にカーソルを置く */
	export function focus() {
		view?.focus();
	}

	/** ページを離れる前に未保存分を送る */
	function flush() {
		if (status === 'dirty') void save({ keepalive: true });
	}

	// 保存後の再読み込みで行き先のあるリンク先が変わったら、リンクの色を塗り直す
	$effect(() => {
		const keys = new Set(reachable);
		view?.dispatch({ effects: setReachable.of(keys) });
	});

	onMount(() => {
		currentTitle = title;
		baseRev = rev;
		lastSaved = body;
		lastLinks = linkKeys(body);

		const editor = new EditorView({
			parent: host,
			state: EditorState.create({
				doc: body,
				extensions: [
					reachableField.init(() => new Set(reachable)),
					history(),
					drawSelection({ cursorBlinkRate: 1000 }),
					highlightActiveLine(),
					livePreview({ navigate, openImage, loadCards }),
					linkWrap(),
					listIndent(),
					linkReveal(),
					iconKey(),
					pasteHandlers(pasteOptions),
					// 書いている行が画像のボタンの下に隠れないようにスクロールする（ボタンが出ていなければ高さは 0）
					EditorView.coveredMargins.of(() => {
						const { top, height } = imageButton.getBoundingClientRect();
						return height > 0 ? { elt: imageButton, bottom: top } : null;
					}),
					autocompletion({ override: [completeTitles], activateOnTyping: true }),
					keymap.of([
						{
							key: 'Mod-s',
							run: () => {
								void save();
								return true;
							}
						},
						...defaultKeymap,
						...historyKeymap
					]),
					EditorView.lineWrapping,
					EditorView.contentAttributes.of({ 'aria-label': `${title} の本文` }),
					placeholder('書きはじめる…  [[ でリンク（選んで [ でも）、# で見出し'),
					EditorView.updateListener.of((u) => {
						if (u.docChanged) schedule();
					})
				]
			})
		});
		view = editor;

		const revealed = reveal !== null && revealLink(editor, reveal);
		if (autofocus && !revealed) {
			// すぐ書けるように末尾にカーソル
			editor.dispatch({
				selection: { anchor: editor.state.doc.length },
				scrollIntoView: autofocus === 'end'
			});
			editor.contentDOM.focus({ preventScroll: autofocus === 'quiet' });
		}

		window.addEventListener('pagehide', flush);
		return () => {
			clearTimeout(cardTimer);
			clearTimeout(noticeTimer);
			window.removeEventListener('pagehide', flush);
			flush();
			editor.destroy();
			view = undefined;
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
<!--
	保存状態は目で見る用。打つたびに「編集中」「保存中」と読み上げられないよう、
	読み上げは保存に失敗したときだけ（競合は下の role="alert" が伝える）
-->
<div class="dock" {@attach aboveKeyboard}>
	<p class="status" data-status={status}>{labels[status]}</p>
	<!-- 押しても本文のフォーカスを外さない（外れるとキーボードが閉じ、このボタンも消える） -->
	<button
		bind:this={imageButton}
		type="button"
		class="add-image"
		aria-label="画像を追加"
		onmousedown={(e) => e.preventDefault()}
		onclick={() => imageInput.click()}
	>
		<svg viewBox="0 0 24 24" aria-hidden="true">
			<path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7" />
			<path d="m21 16-3.1-3.1a2 2 0 0 0-2.8 0L7 21M18 2v6M15 5h6" />
			<circle cx="9" cy="9" r="2" />
		</svg>
	</button>
</div>
<input bind:this={imageInput} type="file" accept="image/*" multiple hidden onchange={onpick} />
<p class="visually-hidden" role="status">{status === 'error' ? labels.error : ''}</p>
{#if notice}<p class="notice" role="alert">{notice}</p>{/if}

<ImageDialog bind:this={imageDialog} onedit={editImage} />

{#if conflict}
	<div class="conflict" role="alert">
		<p>別の場所でこのページが更新されています。</p>
		<button type="button" onclick={keepMine}>手元の内容で上書き</button>
		<button type="button" onclick={takeTheirs}>サーバーの内容を読み込む</button>
	</div>
{/if}

<style>
	/* 本文の表示（.prose）と同じ見た目にして、ページそのものを編集している感覚にする */
	.editor :global(.cm-editor) {
		font-size: var(--text-base);
		color: inherit;
		background: transparent;
	}

	.editor :global(.cm-editor.cm-focused) {
		outline: none;
	}

	.editor :global(.cm-scroller) {
		font-family: var(--font-sans);
		line-height: 1.75;
	}

	.editor :global(.cm-content) {
		min-block-size: 12rem;
		padding-block: 0 var(--space-8);
	}

	.editor :global(.cm-line) {
		padding-inline: var(--space-2);
		border-radius: 4px;
	}

	/* ---- カーソルと選択範囲（ダークモードでも見えるように色を明示する） ---- */
	.editor :global(.cm-content) {
		caret-color: var(--color-caret);
	}

	.editor :global(.cm-cursor),
	.editor :global(.cm-dropCursor) {
		border-inline-start: 2px solid var(--color-caret);
		margin-inline-start: -1px;
	}

	.editor :global(.cm-selectionBackground),
	.editor :global(.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground) {
		background: var(--color-selection);
	}

	/* カーソルのある行（＝記法が見えている行）をうっすら示す */
	.editor :global(.cm-activeLine) {
		background: transparent;
	}

	.editor :global(.cm-focused .cm-activeLine) {
		background: var(--color-active-line);
	}

	/* 被リンクから飛んできたときのリンク（公開側の :target と同じ見え方。書きはじめると消える） */
	.editor :global(.cm-reveal) {
		background: var(--color-mark);
		border-radius: 2px;
		box-shadow: 0 0 0 3px var(--color-mark);
	}

	@media (forced-colors: active) {
		.editor :global(.cm-reveal) {
			outline: 2px solid Highlight;
			outline-offset: 2px;
		}
	}

	.editor :global(.cm-placeholder) {
		color: var(--color-muted);
	}

	/* ---- 貼り付けた画像・ポストを待っている間 ---- */
	.editor :global(.cm-pending) {
		margin-inline: var(--space-1);
		padding: 0 var(--space-2);
		font-size: var(--text-sm);
		color: var(--color-muted);
		background: var(--color-surface);
		border-radius: var(--radius);
	}

	.notice {
		font-size: var(--text-sm);
		color: var(--color-danger);
	}

	/* ---- ライブプレビュー ---- */
	/* 行の中に置くので inline。箇条書きの点の横に並ぶように */
	.editor :global(.cm-live-card) {
		display: inline-flex;
		inline-size: min(36rem, calc(100% - 2em));
		margin-block: var(--space-1);
		vertical-align: top;
		cursor: text;
	}
	.editor :global(.cm-live-marker) {
		color: var(--color-muted);
	}

	.editor :global(.cm-live-h) {
		font-weight: 700;
		line-height: 1.4;
		padding-block: var(--space-3) var(--space-1);
	}

	.editor :global(.cm-live-h1) {
		font-size: var(--text-xl);
	}

	.editor :global(.cm-live-h2) {
		font-size: var(--text-lg);
	}

	/* 引用（公開側の blockquote と同じ見え方。続く行は色と線がつながって 1 つのかたまりに見える） */
	.editor :global(.cm-live-quote) {
		color: var(--color-muted);
		background: var(--color-quote-bg);
		border-inline-start: 3px solid var(--color-quote-bar);
		border-radius: 0;
		padding-inline-start: var(--space-3);
	}

	/* 入れ子（>>）は内側にもう 1 本線を引く */
	.editor :global(.cm-live-quote-nested) {
		padding-inline-start: calc(var(--space-3) * 2 + 3px);
		background-image: linear-gradient(var(--color-quote-bar) 0 0);
		background-position: var(--space-3) 0;
		background-size: 3px 100%;
		background-repeat: no-repeat;
	}

	/*
	 * 箇条書きの中の引用（- > … と、続きの字下げした > …）。
	 * 項目の文字の始まりから、行頭の引用と同じ線と背景を引いて 1 つのかたまりに見せる。
	 * 折り返した行も線の内側にそろえる（ぶら下げ字下げ）。
	 * --quote-at は線より前にある空白の数（live.ts が渡す）。点は 1ch、空白は 0.26em で数える
	 */
	.editor :global(.cm-live-quote-list) {
		--quote-lead: calc(var(--quote-at) * 0.26em + 1ch);
		--quote-bar-at: calc(var(--space-2) + var(--quote-lead));
		--quote-pad: calc(var(--quote-lead) + 3px + var(--space-3));
		--quote-bar: linear-gradient(
			to right,
			transparent var(--quote-bar-at),
			var(--color-quote-bar) 0 calc(var(--quote-bar-at) + 3px),
			transparent 0
		);
		padding-inline-start: calc(var(--space-2) + var(--quote-pad));
		text-indent: calc(-1 * var(--quote-pad));
		color: var(--color-muted);
		background:
			var(--quote-bar),
			linear-gradient(to right, transparent var(--quote-bar-at), var(--color-quote-bg) 0);
		border-radius: 0;
	}

	/* カーソルのある行も線は残す */
	.editor :global(.cm-focused .cm-activeLine.cm-live-quote-list) {
		background: var(--quote-bar), var(--color-active-line);
	}

	/* ぶら下げ字下げは行そのものだけ（中の画像・カード・幅をそろえる箱には効かせない） */
	.editor :global(.cm-live-quote-list *) {
		text-indent: 0;
	}

	/* 線より前（字下げと項目の点）。幅をそろえて、折り返した行と文字の位置を合わせる */
	.editor :global(.cm-live-quote-lead) {
		display: inline-block;
		min-inline-size: var(--quote-lead);
	}

	/*
	 * 引用の印（> ）の代わりの隙間と、編集中の行で見せる印。線の右から始める。
	 * inline-block にすると、クリックした位置がこの手前に吸い寄せられるので inline のまま余白で幅を取る
	 */
	.editor :global(.cm-live-quote-gap) {
		padding-inline-start: calc(3px + var(--space-3));
	}

	.editor :global(.cm-live-quote-mark) {
		padding-inline-start: 3px;
	}

	.editor :global(.cm-live-fence),
	.editor :global(.cm-live-codeblock) {
		font-family: var(--font-mono);
		font-size: 0.9em;
		background: var(--color-code-bg);
		border-radius: 0;
	}

	.editor :global(.cm-live-fence) {
		color: var(--color-muted);
	}

	.editor :global(.cm-live-code) {
		font-family: var(--font-mono);
		font-size: 0.9em;
		padding: 0.1em 0.2em;
		background: var(--color-code-bg);
		border-radius: 4px;
	}

	/* 公開側の .prose と同じく、リンクは下線でも示す */
	.editor :global(.cm-live-link),
	.editor :global(.cm-live-ext) {
		color: var(--color-link);
		font-weight: 500;
		text-decoration: underline;
		text-decoration-thickness: 1px;
		text-decoration-color: color-mix(in srgb, currentcolor 40%, transparent);
		text-underline-offset: 0.2em;
	}

	.editor :global(.cm-live-link.is-missing) {
		color: var(--color-link-missing);
	}

	.editor :global(.cm-live-url) {
		color: var(--color-link);
		text-decoration: underline;
		text-decoration-color: color-mix(in srgb, currentColor 40%, transparent);
	}

	.editor :global([data-href]) {
		cursor: pointer;
	}

	.editor :global([data-href]:hover) {
		text-decoration: underline;
		text-decoration-color: currentcolor;
	}

	.editor :global(.cm-live-strong) {
		font-weight: 700;
	}

	.editor :global(.cm-live-strike) {
		text-decoration: line-through;
		color: var(--color-muted);
	}

	.editor :global(.cm-live-bullet) {
		display: inline-block;
		inline-size: 1ch;
		color: var(--color-muted);
	}

	.editor :global(.cm-live-hr) {
		display: block;
		block-size: 0.875em;
		border-block-end: 1px solid var(--color-border);
		margin-block-end: 0.875em;
	}

	/* 編集中の行にも出るので、読み込みの前後で幅が変わらないよう大きさを決めておく
	   （変わるとカーソルが描き直されず、ずれて見える）。横長のアイコンも欠けずに収める */
	.editor :global(.cm-live-image.icon) {
		block-size: 1.4em;
		inline-size: 1.4em;
		object-fit: contain;
		margin: 0;
		vertical-align: text-bottom;
		border-radius: 50%;
	}

	.editor :global(.cm-live-image) {
		display: inline-block;
		vertical-align: text-top;
		max-inline-size: 100%;
		max-block-size: 24rem;
		border-radius: var(--radius);
		margin-block: var(--space-1);
	}

	/* クリックで大きく見せる */
	.editor :global(.cm-live-image:not(.icon)) {
		cursor: zoom-in;
	}

	/* ---- 補完 ---- */
	.editor :global(.cm-tooltip) {
		color: var(--color-text);
		background: var(--color-bg);
		border: 1px solid var(--color-border);
		border-radius: var(--radius);
		box-shadow: var(--shadow-pop);
	}

	.editor :global(.cm-tooltip-autocomplete ul li[aria-selected]) {
		color: var(--color-on-accent);
		background: var(--color-accent);
	}

	/*
	 * ---- 右下に固定（保存状態と、画像のボタン）。キーボードが出ているときはそのすぐ上 ----
	 * 画面の上から下まで広げて、中身を下に寄せる（高さを editor/keyboard.ts が測る）
	 */
	.dock {
		position: fixed;
		inset-block: 0 var(--keyboard-inset, 0px);
		inset-inline-end: 0;
		z-index: 10;
		display: grid;
		grid-auto-flow: column;
		gap: var(--space-2);
		align-content: end;
		align-items: center;
		padding: var(--space-4);
		pointer-events: none;
	}

	.status {
		margin: 0;
		padding: var(--space-1) var(--space-3);
		font-size: var(--text-xs);
		color: var(--color-muted);
		background: var(--color-bg);
		border: 1px solid var(--color-border);
		border-radius: 999px;
	}

	/* タッチの端末で、本文を書いている間だけ出す */
	.add-image {
		display: none;
		place-items: center;
		inline-size: 2.75rem;
		block-size: 2.75rem;
		padding: 0;
		background: var(--color-bg);
		border-color: var(--color-border-strong);
		border-radius: 50%;
		box-shadow: var(--shadow-pop);
		pointer-events: auto;
	}

	@media (pointer: coarse) {
		.editor:focus-within ~ .dock .add-image,
		.add-image:focus {
			display: grid;
		}
	}

	.add-image svg {
		inline-size: 1.375rem;
		fill: none;
		stroke: currentcolor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.status[data-status='error'],
	.status[data-status='conflict'] {
		color: var(--color-danger);
		border-color: var(--color-danger);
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
