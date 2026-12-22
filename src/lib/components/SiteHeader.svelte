<script lang="ts">
	import { page } from '$app/state';
	import { SITE_NAME } from '../config.ts';
	import type { ThemeChoice } from '../theme.ts';
	import { titleToPath } from '../title.ts';
	import FeedLink from './FeedLink.svelte';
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
	/** ページを編集しているときだけ、そのページをスライドで見るリンクを出す */
	const onPage = $derived(editable && page.route.id === '/__edit/[...title]');
	/** いま開いているところを示す（読み上げでも「現在のページ」と伝わる） */
	const onCalendar = $derived(page.url.pathname.startsWith('/calendar'));
	const todayPath = $derived(today ? titleToPath(today) : null);
	/** 「今日」のアイコンに入れる日（2026/12/05 → 5） */
	const todayDay = $derived(today ? Number(today.split('/').at(-1)) : null);
</script>

<!--
	editable：編集側（app.css がヘッダーの高さに合わせてスクロールの余白を変える）
	狭い画面（40rem 未満）では 1 行に収める：メニューはアイコンだけにし、RSS とテーマの切り替えはページの下（SiteFooter）へ
-->
<header class="site-header" class:editable>
	<a href="/" class="site-name">{SITE_NAME}</a>
	<SearchBox {q} interactive={editable} />
	<nav aria-label="メニュー">
		<a href="/calendar" aria-current={onCalendar ? 'page' : undefined}>
			<svg viewBox="0 0 24 24" aria-hidden="true">
				<rect x="3" y="4.5" width="18" height="16.5" rx="2" />
				<path d="M3 9.5h18M8 2.5v4M16 2.5v4" />
				<path d="M7.5 13.5h.01M12 13.5h.01M16.5 13.5h.01M7.5 17h.01M12 17h.01M16.5 17h.01" />
			</svg>
			<span class="label">カレンダー</span>
		</a>
		{#if todayPath}
			<a href={todayPath} aria-current={page.url.pathname === todayPath ? 'page' : undefined}>
				<!-- カレンダーのアイコンと見分けられるよう、今日の日を入れる -->
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<rect x="3" y="4.5" width="18" height="16.5" rx="2" />
					<path d="M3 9.5h18M8 2.5v4M16 2.5v4" />
					<text x="12" y="18.6" text-anchor="middle">{todayDay}</text>
				</svg>
				<span class="label">今日</span>
			</a>
		{/if}
		{#if onPage}
			<!-- 開いているページの上に重ねるだけなので、スクロールとフォーカスはそのまま -->
			<a href="?slide" data-sveltekit-reset="false">
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<rect x="3" y="4" width="18" height="12" rx="1.5" />
					<path d="M12 16v3M8 21l4-2 4 2" />
				</svg>
				<span class="label">スライド</span>
			</a>
		{/if}
		{#if publicUrl}
			<a href={publicUrl} class="public">
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<path d="M15 3h6v6M10 14 21 3" />
					<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
				</svg>
				<span class="label">公開ページ</span>
			</a>
		{/if}
	</nav>
	<div class="tools">
		{#if !editable}<FeedLink />{/if}
		<ThemeSwitch {theme} />
	</div>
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

	.tools {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}

	svg {
		display: none;
		inline-size: 22px;
		block-size: 22px;
		fill: none;
		stroke: currentcolor;
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	text {
		font-family: var(--font-sans);
		font-size: 8.5px;
		font-weight: 700;
		fill: currentcolor;
		stroke: none;
	}

	@media (width < 40rem) {
		.site-header {
			gap: var(--space-2);
			padding-inline: var(--space-3);
		}

		.site-name {
			flex: none;
		}

		/*
		 * 検索欄は残りの幅いっぱいまで縮められる（入力欄の既定の幅で押し出されないように）。
		 * 4rem より狭くなる画面（幅 300px 未満。「スライド」も出るページの編集では 360px 未満）でだけ、メニューが 2 行目に回る
		 */
		.site-header :global(search) {
			min-inline-size: 4rem;
		}

		nav {
			gap: 0;
		}

		/* 押しやすい大きさ（40px）の丸いボタンにする */
		nav a {
			display: grid;
			place-items: center;
			inline-size: 2.5rem;
			block-size: 2.5rem;
			border-radius: 999px;
		}

		nav a:hover {
			text-decoration: none;
			background: var(--color-surface);
		}

		/* 太字の代わりに、いま開いているところは背景で示す */
		[aria-current='page'] {
			background: var(--color-surface);
		}

		svg {
			display: block;
		}

		/* 文字は見せないが、読み上げではリンクの名前として読まれる */
		.label {
			position: absolute;
			inline-size: 1px;
			block-size: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}

		.tools {
			display: none;
		}

		/* 検索欄を押したら、行いっぱいに広げて打ちやすくする（候補も画面の幅で出る） */
		.site-header:has(:global(search:focus-within)) :is(.site-name, nav) {
			display: none;
		}
	}
</style>
