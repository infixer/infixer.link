<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { Card } from '../cards.ts';
	import { titleToPath } from '../title.ts';

	/** first: 先頭に置く要素（「新しいページ」カードなど） */
	let { cards, first }: { cards: Card[]; first?: Snippet } = $props();
</script>

<ul class="cards">
	{#if first}<li>{@render first()}</li>{/if}
	{#each cards as card (card.title)}
		<li>
			<a class="card" href={titleToPath(card.title)}>
				{#if card.label}<span class="label">{card.label}</span>{/if}
				<span class="title">{card.title}</span>
				{#if card.image}
					<img
						src={card.image}
						alt=""
						loading="lazy"
						decoding="async"
						referrerpolicy="no-referrer"
					/>
				{:else if card.excerpt}
					<span class="excerpt">{card.excerpt}</span>
				{/if}
				<time>{card.date}</time>
			</a>
		</li>
	{/each}
</ul>

<style>
	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 10.5rem), 1fr));
		gap: var(--space-3);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.card,
	.cards :global(.card-like) {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		block-size: 11.5rem;
		padding: var(--space-3);
		overflow: hidden;
		color: inherit;
		background: var(--color-bg);
		border: 1px solid var(--color-border);
		border-radius: var(--radius);
		box-shadow: var(--shadow-card);
		transition:
			border-color 0.15s,
			transform 0.15s;
	}

	.card:hover {
		text-decoration: none;
		border-color: var(--color-link);
	}

	@media (prefers-reduced-motion: no-preference) {
		.card:hover {
			transform: translateY(-1px);
		}
	}

	.label {
		margin-block-end: calc(-1 * var(--space-2));
		font-size: var(--text-xs);
		font-weight: 600;
		color: var(--color-muted);
	}

	.title {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
		font-weight: 700;
		line-height: 1.4;
		overflow-wrap: anywhere;
	}

	.excerpt {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 4;
		line-clamp: 4;
		overflow: hidden;
		font-size: var(--text-sm);
		line-height: 1.6;
		color: var(--color-muted);
		overflow-wrap: anywhere;
	}

	img {
		flex: 1;
		min-block-size: 0;
		inline-size: 100%;
		object-fit: cover;
		border-radius: 4px;
	}

	time {
		margin-block-start: auto;
		font-size: var(--text-xs);
		color: var(--color-muted);
	}
</style>
