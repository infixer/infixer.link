<script lang="ts">
	import type { PastDay } from '../cards.ts';
	import CardGrid from './CardGrid.svelte';

	/** 日付ページの「n年前の今日」（前の年の同じ日に書いたページ） */
	let { days }: { days: PastDay[] } = $props();
</script>

{#if days.length > 0}
	<section aria-labelledby="on-this-day-heading">
		<h2 id="on-this-day-heading">n年前の今日</h2>
		<CardGrid cards={days} />
	</section>
{/if}

<style>
	section {
		margin-block-start: var(--space-8);
	}

	h2 {
		font-size: var(--text-sm);
		font-weight: 600;
		color: var(--color-muted);
		margin-block: 0 var(--space-3);
	}
</style>
