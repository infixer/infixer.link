<script lang="ts">
	import { page } from '$app/state';
	import { SITE_NAME } from '../config.ts';
	import type { ThemeChoice } from '../theme.ts';
	import { titleToPath } from '../title.ts';
	import SearchBox from './SearchBox.svelte';
	import ThemeSwitch from './ThemeSwitch.svelte';

	type Props = {
		/** 編集側（検索の候補・今日・公開ページへのリンクを出す） */
		editable?: boolean;
		/** 今日の日付ページのタイトル */
		today?: string | null;
		/** 選ばれているテーマ（null はシステムの設定に従う） */
		theme: ThemeChoice | null;
	};
	let { editable = false, today = null, theme }: Props = $props();

	const q = $derived(page.url.pathname === '/search' ? (page.url.searchParams.get('q') ?? '') : '');
	/** 公開側の同じページ（edit. を外したホスト） */
	const publicUrl = $derived(editable ? page.url.href.replace('//edit.', '//') : null);
	/** いま開いているところを示す（読み上げでも「現在のページ」と伝わる） */
	const onCalendar = $derived(page.url.pathname.startsWith('/calendar'));
	const todayPath = $derived(today ? titleToPath(today) : null);
</script>

<!-- editable：編集側（app.css がヘッダーの高さに合わせてスクロールの余白を変える） -->
<header class="site-header" class:editable>
	<a href="/" class="site-name">{SITE_NAME}</a>
	<SearchBox {q} interactive={editable} />
	<nav aria-label="メニュー">
		<a href="/calendar" aria-current={onCalendar ? 'page' : undefined}>カレンダー</a>
		{#if todayPath}
			<a href={todayPath} aria-current={page.url.pathname === todayPath ? 'page' : undefined}>
				今日
			</a>
		{/if}
		{#if publicUrl}<a href={publicUrl} class="public">公開ページ</a>{/if}
	</nav>
	<ThemeSwitch {theme} />
</header>

<style>
	nav {
		display: flex;
		align-items: center;
		gap: var(--space-4);
		margin-inline-start: auto;
		font-size: var(--text-sm);
		white-space: nowrap;
	}

	[aria-current='page'] {
		font-weight: 700;
	}

	.public {
		color: var(--color-muted);
	}
</style>
