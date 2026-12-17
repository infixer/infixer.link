<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import type { SearchResult } from '../cards.ts';
	import { splitByWords } from '../highlight.ts';
	import { titleToPath } from '../title.ts';

	type Props = {
		/** 検索ページでは現在のクエリを入れておく */
		q?: string;
		/**
		 * 入力しながら候補を出す（編集側）。公開側は JS を送らないので、
		 * ただのフォームとして /search に送信される。
		 */
		interactive?: boolean;
	};
	let { q = '', interactive = false }: Props = $props();

	type Item = { href: string; kind: 'page' | 'create' | 'all'; result?: SearchResult };

	const listId = 'search-suggestions';
	let input: HTMLInputElement;
	let ready = $state(false);
	let value = $derived(q);
	let results: SearchResult[] = $state([]);
	let words: string[] = $state([]);
	let exact = $state(true);
	let open = $state(false);
	let active = $state(-1);
	let seq = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;

	const query = $derived(value.trim());
	const items: Item[] = $derived.by(() => {
		if (!query) return [];
		const list: Item[] = results.map((r) => ({
			href: titleToPath(r.title),
			kind: 'page',
			result: r
		}));
		if (!exact) list.push({ href: titleToPath(query), kind: 'create' });
		list.push({ href: `/search?q=${encodeURIComponent(query)}`, kind: 'all' });
		return list;
	});

	/** ⌘K を案内するか（マウスのある端末だけ。スマホでは入力欄が狭く ⌘K も使えないので「検索」だけにする） */
	let keyboard = $state(false);

	onMount(() => {
		ready = interactive;
		keyboard = matchMedia('(pointer: fine)').matches;
	});

	function oninput(event: Event & { currentTarget: HTMLInputElement }) {
		value = event.currentTarget.value;
		if (!ready) return;
		clearTimeout(timer);
		timer = setTimeout(fetchSuggestions, 80);
	}

	async function fetchSuggestions() {
		const text = query;
		const id = ++seq;
		if (!text) {
			results = [];
			open = false;
			return;
		}
		const res = await fetch(`/api/search?limit=8&q=${encodeURIComponent(text)}`);
		if (!res.ok || id !== seq) return;
		const data = (await res.json()) as { results: SearchResult[]; words: string[]; exact: boolean };
		results = data.results;
		words = data.words;
		exact = data.exact;
		active = -1;
		open = true;
	}

	function close() {
		open = false;
		active = -1;
	}

	function go(href: string) {
		close();
		value = '';
		results = [];
		input.blur();
		void goto(href);
	}

	function onsubmit(event: SubmitEvent) {
		if (!ready) return; // JS なし：そのまま /search へ送信
		event.preventDefault();
		if (active >= 0 && items[active]) go(items[active].href);
		else if (query) go(`/search?q=${encodeURIComponent(query)}`);
	}

	function onkeydown(event: KeyboardEvent) {
		if (event.isComposing) return; // 変換確定の Enter などは無視
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			if (!open || items.length === 0) return;
			event.preventDefault();
			const step = event.key === 'ArrowDown' ? 1 : -1;
			active = (active + step + items.length + 1) % (items.length + 1);
			if (active === items.length) active = -1;
		} else if (event.key === 'Escape') {
			if (open) close();
			else input.blur();
		}
	}

	function onfocusout(event: FocusEvent) {
		const form = event.currentTarget as HTMLElement;
		if (!form.contains(event.relatedTarget as Node | null)) close();
	}

	/** ⌘K（Ctrl+K）でどこからでも検索窓へ */
	function onwindowkeydown(event: KeyboardEvent) {
		if (ready && (event.metaKey || event.ctrlKey) && event.key === 'k') {
			event.preventDefault();
			input.focus();
			input.select();
		}
	}
</script>

<svelte:window onkeydown={onwindowkeydown} />

<!-- 検索の目印は role="search" ではなく <search> 要素で付ける -->
<search class="search">
	<form action="/search" method="get" {onsubmit} {onfocusout}>
		<input
			bind:this={input}
			{value}
			{oninput}
			{onkeydown}
			onfocus={() => query && results.length > 0 && (open = true)}
			name="q"
			type="search"
			placeholder={ready && keyboard ? '検索・ページを開く（⌘K）' : '検索'}
			aria-label="検索"
			autocomplete="off"
			enterkeyhint="search"
			role={ready ? 'combobox' : undefined}
			aria-expanded={ready ? open : undefined}
			aria-controls={ready ? listId : undefined}
			aria-autocomplete={ready ? 'list' : undefined}
			aria-activedescendant={ready && active >= 0 ? `${listId}-${active}` : undefined}
		/>
		{#if open && items.length > 0}
			<!-- クリックで入力欄のフォーカスが外れて候補が消えないようにする -->
			<ul id={listId} role="listbox" aria-label="候補" onpointerdown={(e) => e.preventDefault()}>
				{#each items as item, i (item.href)}
					<li id="{listId}-{i}" role="option" aria-selected={i === active} class={item.kind}>
						<a
							href={item.href}
							tabindex="-1"
							onclick={(e) => {
								e.preventDefault();
								go(item.href);
							}}
						>
							{#if item.result}
								<span class="title">
									{#each splitByWords(item.result.title, words) as part, j (j)}
										{#if part.hit}<mark>{part.text}</mark>{:else}{part.text}{/if}
									{/each}
								</span>
								{#if !item.result.titleHit && item.result.snippet}
									<span class="snippet">
										{#each splitByWords(item.result.snippet, words) as part, j (j)}
											{#if part.hit}<mark>{part.text}</mark>{:else}{part.text}{/if}
										{/each}
									</span>
								{/if}
							{:else if item.kind === 'create'}
								<span class="title">「{query}」を新しく作る</span>
							{:else}
								<span class="title">「{query}」をすべての本文から探す</span>
							{/if}
						</a>
					</li>
				{/each}
			</ul>
		{/if}
	</form>
</search>

<style>
	.search {
		position: relative;
		flex: 1;
		max-inline-size: 28rem;
	}

	input {
		inline-size: 100%;
		padding: var(--space-1) var(--space-3);
		font: inherit;
		font-size: var(--text-sm);
		color: inherit;
		background: var(--color-surface);
		/* 入力欄の場所がわかるよう、枠は背景と 3:1 以上の濃さにする */
		border: 1px solid var(--color-border-strong);
		border-radius: 999px;
	}

	/* iPhone などは 16px 未満の入力欄を押すと画面を拡大するので、タッチの端末では 16px 以上にする */
	@media (pointer: coarse) {
		input {
			font-size: max(1rem, 1em);
		}
	}

	/* 目に見えるラベルの代わりなので、ブラウザ既定の薄い色にしない */
	input::placeholder {
		color: var(--color-muted);
		opacity: 1;
	}

	input:focus-visible {
		outline-offset: 0;
	}

	ul {
		position: absolute;
		inset-inline: 0;
		inset-block-start: calc(100% + var(--space-1));
		z-index: 10;
		max-block-size: min(70dvh, 32rem);
		overflow-y: auto;
		margin: 0;
		padding: var(--space-1);
		list-style: none;
		background: var(--color-bg);
		border: 1px solid var(--color-border);
		border-radius: var(--radius);
		box-shadow: var(--shadow-pop);
	}

	li a {
		display: flex;
		flex-direction: column;
		padding: var(--space-1) var(--space-2);
		color: inherit;
		border-radius: 4px;
		text-decoration: none;
	}

	li[aria-selected='true'] a,
	li a:hover {
		background: var(--color-surface);
	}

	.title {
		font-size: var(--text-sm);
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	.create .title,
	.all .title {
		font-weight: 400;
		color: var(--color-link);
	}

	.snippet {
		font-size: var(--text-xs);
		color: var(--color-muted);
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	mark {
		color: inherit;
		background: var(--color-mark);
		border-radius: 2px;
	}
</style>
