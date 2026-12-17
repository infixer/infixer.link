<script lang="ts">
	import type { ThemeChoice } from '../theme.ts';
	import ThemeSwitch from './ThemeSwitch.svelte';

	let { theme }: { theme: ThemeChoice | null } = $props();
</script>

<!--
	狭い画面（40rem 未満）では、ヘッダーに入りきらないテーマの切り替えをページの下に置く。
	広い画面ではヘッダー（SiteHeader）にあるので出さない
-->
<footer class="site-footer">
	<!-- 読み上げでは切り替えのグループ名（テーマ）が読まれるので、ここは見た目だけ -->
	<span aria-hidden="true">テーマ</span>
	<ThemeSwitch {theme} />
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
