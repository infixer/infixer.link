<script lang="ts">
	import { tick } from 'svelte';
	import { isUntitled, normalizeTitle } from '../title.ts';

	type Props = {
		title: string;
		/** 名前を変えられるか（日付のページは変えない） */
		editable: boolean;
		/** 名前を変える。うまくいかなければ理由を返す */
		// oxlint-disable-next-line eslint/no-unused-vars -- 型の中の引数名
		onrename: (to: string) => Promise<string | null>;
		/** Enter で確定したあと（本文に移る） */
		ondone?: () => void;
	};
	let { title, editable, onrename, ondone }: Props = $props();

	let el: HTMLHeadingElement | undefined = $state();
	let error: string | null = $state(null);
	let busy = false;
	/** 打ちかけを捨てて元の名前に戻すときに増やす（見出しを作り直す） */
	let resets = $state(0);

	/** Esc で取り消したあとのフォーカス移動（blur）では確定しない */
	let discarding = false;

	function revert() {
		error = null;
		resets++;
	}

	async function commit({ fromEnter = false } = {}) {
		if (!el || busy || discarding) return;
		const text = normalizeTitle(el.textContent ?? '');
		if (text === title) {
			error = null;
			if (fromEnter) ondone?.();
			return;
		}
		if (!text) {
			// 空にしたら元に戻す（タイトルなしのページは仮の名前のまま）
			revert();
			return;
		}
		busy = true;
		error = await onrename(text);
		busy = false;
		if (!error && fromEnter) ondone?.();
	}

	function onkeydown(event: KeyboardEvent) {
		if (event.isComposing) return;
		if (event.key === 'Enter') {
			event.preventDefault();
			void commit({ fromEnter: true });
		} else if (event.key === 'Escape') {
			event.preventDefault();
			discarding = true;
			revert();
			// 見出しを作り直してから本文に移る
			void tick().then(() => {
				discarding = false;
				ondone?.();
			});
		}
	}

	/** 仮の名前（無題 …）は、触ったら全体を選んですぐ打ち替えられるようにする */
	function onfocus() {
		if (!el || !isUntitled(normalizeTitle(el.textContent ?? ''))) return;
		const range = document.createRange();
		range.selectNodeContents(el);
		const selection = window.getSelection();
		selection?.removeAllRanges();
		selection?.addRange(range);
	}
</script>

<!-- 名前が変わったら作り直す（打ちかけの文字を新しい名前で置き換える） -->
{#key `${resets}:${title}`}
	{#if editable}
		<h1
			bind:this={el}
			class="title"
			class:untitled={isUntitled(title)}
			class:invalid={error}
			contenteditable="plaintext-only"
			spellcheck="false"
			enterkeyhint="done"
			aria-describedby={error ? 'title-error' : undefined}
			{onkeydown}
			{onfocus}
			onblur={() => void commit()}
		>
			{title}
		</h1>
	{:else}
		<h1>{title}</h1>
	{/if}
{/key}
{#if error}
	<p id="title-error" class="error" role="alert">{error}</p>
{/if}

<style>
	.title {
		margin-inline: calc(var(--space-2) * -1);
		padding-inline: var(--space-2);
		border-radius: 4px;
		outline: none;
		cursor: text;
	}

	.title:hover {
		background: var(--color-active-line);
	}

	.title:focus {
		background: var(--color-active-line);
		box-shadow: inset 0 -2px 0 var(--color-link);
		caret-color: var(--color-caret);
	}

	.untitled {
		color: var(--color-muted);
	}

	.invalid {
		box-shadow: inset 0 -2px 0 var(--color-danger);
	}

	.error {
		flex-basis: 100%;
		font-size: var(--text-sm);
		color: var(--color-danger);
	}
</style>
