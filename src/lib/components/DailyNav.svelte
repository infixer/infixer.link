<script lang="ts">
	import { titleToPath } from '../title.ts';
	import ArrowIcon from './ArrowIcon.svelte';

	type Props = { prev: string | null; next: string | null; calendar: string };
	let { prev, next, calendar }: Props = $props();
</script>

<nav aria-label="前後の日">
	{#if prev}<a href={titleToPath(prev)} rel="prev">
			<ArrowIcon direction="left" />{prev}
		</a>{:else}<span></span>{/if}
	<a href={calendar} class="calendar">カレンダー</a>
	{#if next}<a href={titleToPath(next)} rel="next">
			{next}<ArrowIcon direction="right" />
		</a>{:else}<span></span>{/if}
</nav>

<style>
	nav {
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		gap: var(--space-4);
		margin-block-end: var(--space-4);
		font-size: var(--text-sm);
	}

	.calendar {
		color: var(--color-muted);
	}

	a[rel='next'] {
		justify-self: end;
	}
</style>
