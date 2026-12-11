<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { SITE_NAME } from '#lib/config.ts';
	import { titleToPath } from '#lib/title.ts';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	let jump: HTMLInputElement;
	let query = $state('');
	let suggestions: string[] = $state([]);

	/** 公開側の同じページ（edit. を外したホスト） */
	const publicUrl = $derived(page.url.href.replace('//edit.', '//'));

	async function suggest() {
		const q = query.trim();
		if (!q) return (suggestions = []);
		const res = await fetch(`/api/titles?q=${encodeURIComponent(q)}`);
		if (res.ok) suggestions = await res.json();
	}

	/** 既存ページに移動、無ければその名前で新規作成（Cosense と同じ） */
	function open(event: SubmitEvent) {
		event.preventDefault();
		const title = query.trim();
		if (!title) return;
		query = '';
		suggestions = [];
		jump.blur();
		void goto(titleToPath(title));
	}

	function onkeydown(event: KeyboardEvent) {
		if ((event.metaKey || event.ctrlKey) && event.key === 'k') {
			event.preventDefault();
			jump.focus();
		}
	}
</script>

<svelte:window {onkeydown} />

<header class="site-header">
	<a href="/" class="site-name">{SITE_NAME}</a>
	<form role="search" onsubmit={open}>
		<input
			bind:this={jump}
			bind:value={query}
			oninput={suggest}
			list="title-suggestions"
			type="search"
			placeholder="ページを開く / 作る（⌘K）"
			aria-label="ページを開く / 作る"
			autocomplete="off"
		/>
		<datalist id="title-suggestions">
			{#each suggestions as title (title)}<option value={title}></option>{/each}
		</datalist>
	</form>
	<a href={publicUrl} class="public-link">公開ページ</a>
</header>

<main class="container container--wide">
	{@render children()}
</main>

<style>
	form {
		flex: 1;
		max-inline-size: 24rem;
	}

	input {
		inline-size: 100%;
		padding: var(--space-1) var(--space-2);
		font: inherit;
		font-size: var(--text-sm);
		color: inherit;
		background: var(--color-surface);
		border: 1px solid var(--color-border);
		border-radius: var(--radius);
	}

	.public-link {
		margin-inline-start: auto;
		font-size: var(--text-sm);
	}
</style>
