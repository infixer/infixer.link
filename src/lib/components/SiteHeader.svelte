<script lang="ts">
	import { page } from '$app/state';
	import { SITE_NAME } from '../config.ts';
	import { titleToPath } from '../title.ts';
	import SearchBox from './SearchBox.svelte';

	type Props = {
		/** 編集側（検索の候補・今日・公開ページへのリンクを出す） */
		editable?: boolean;
		/** 今日の日付ページのタイトル */
		today?: string | null;
	};
	let { editable = false, today = null }: Props = $props();

	const q = $derived(page.url.pathname === '/search' ? (page.url.searchParams.get('q') ?? '') : '');
	/** 公開側の同じページ（edit. を外したホスト） */
	const publicUrl = $derived(editable ? page.url.href.replace('//edit.', '//') : null);
</script>

<header class="site-header">
	<a href="/" class="site-name">{SITE_NAME}</a>
	<SearchBox {q} interactive={editable} />
	<nav aria-label="メニュー">
		<a href="/calendar">カレンダー</a>
		{#if today}<a href={titleToPath(today)}>今日</a>{/if}
		{#if publicUrl}<a href={publicUrl} class="public">公開ページ</a>{/if}
	</nav>
</header>

<style>
	nav {
		display: flex;
		gap: var(--space-4);
		margin-inline-start: auto;
		font-size: var(--text-sm);
		white-space: nowrap;
	}

	.public {
		color: var(--color-muted);
	}
</style>
