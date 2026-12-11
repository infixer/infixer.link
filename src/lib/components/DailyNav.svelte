<script lang="ts">
	import { titleToPath } from '../title.ts';

	let { prev, next }: { prev: string | null; next: string | null } = $props();
</script>

<nav aria-label="前後の日">
	{#if prev}<a href={titleToPath(prev)} rel="prev">← {prev}</a>{/if}
	{#if next}<a href={titleToPath(next)} rel="next">{next} →</a>{/if}
</nav>

<style>
	nav {
		display: flex;
		justify-content: space-between;
		gap: var(--space-4);
		font-size: var(--text-sm);
	}

	a[rel='next'] {
		margin-inline-start: auto;
	}
</style>
