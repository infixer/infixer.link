<script lang="ts">
	import type { ThemeChoice } from '../theme.ts';
	import FeedLink from './FeedLink.svelte';
	import ThemeSwitch from './ThemeSwitch.svelte';

	type Props = {
		/** 編集側（RSS へのリンクを出さない） */
		editable?: boolean;
		/** 選ばれているテーマ（null はシステムの設定に従う） */
		theme: ThemeChoice | null;
	};
	let { editable = false, theme }: Props = $props();
</script>

<!--
	狭い画面（40rem 未満）では、ヘッダーに入りきらないテーマの切り替えと RSS をページの下に置く。
	広い画面ではヘッダー（SiteHeader）にあるので出さない
-->
<footer class="site-footer">
	<!-- 読み上げでは切り替えのグループ名（テーマ）が読まれるので、ここは見た目だけ -->
	<span aria-hidden="true">テーマ</span>
	<ThemeSwitch {theme} />
	{#if !editable}<FeedLink />{/if}
</footer>

<style>
	footer {
		display: none;
	}

	@media (width < 40rem) {
		footer {
			display: flex;
			align-items: center;
			justify-content: center;
			gap: var(--space-3);
			margin-block-start: var(--space-8);
			padding: var(--space-6) var(--space-4) var(--space-8);
			font-size: var(--text-sm);
			color: var(--color-muted);
			border-block-start: 1px solid var(--color-border);
		}
	}
</style>
