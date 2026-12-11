<script lang="ts">
	import type { Card } from '../cards.ts';
	import { SITE_NAME } from '../config.ts';
	import CardGrid from './CardGrid.svelte';
	import NewPageCard from './NewPageCard.svelte';

	type Props = {
		cards: Card[];
		prevHref: string | null;
		nextHref: string | null;
		/** 編集側：先頭に「新しいページ」カードを出す */
		editable?: boolean;
	};
	let { cards, prevHref, nextHref, editable = false }: Props = $props();
</script>

<h1 class="visually-hidden">{SITE_NAME}</h1>

{#if editable}
	<CardGrid {cards}>
		{#snippet first()}<NewPageCard />{/snippet}
	</CardGrid>
{:else if cards.length > 0}
	<CardGrid {cards} />
{:else}
	<p class="empty">まだページがありません</p>
{/if}

{#if prevHref || nextHref}
	<nav aria-label="ページ送り">
		{#if prevHref}<a href={prevHref} rel="prev">← 新しいページ</a>{/if}
		{#if nextHref}<a href={nextHref} rel="next">古いページ →</a>{/if}
	</nav>
{/if}

<style>
	.empty {
		color: var(--color-muted);
	}

	nav {
		display: flex;
		justify-content: space-between;
		margin-block-start: var(--space-6);
		font-size: var(--text-sm);
	}

	a[rel='next'] {
		margin-inline-start: auto;
	}
</style>
