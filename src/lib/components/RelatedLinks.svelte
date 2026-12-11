<script lang="ts">
	import { formatDate } from '../format.ts';
	import type { PageRef, TwoHopGroup } from '../server/db.ts';
	import { titleToPath } from '../title.ts';

	let { backlinks, twoHop }: { backlinks: PageRef[]; twoHop: TwoHopGroup[] } = $props();
</script>

{#if backlinks.length > 0}
	<section aria-labelledby="backlinks-heading">
		<h2 id="backlinks-heading">このページへのリンク</h2>
		<ul class="cards">
			{#each backlinks as page (page.title)}
				<li>
					<a href={titleToPath(page.title)}>{page.title}</a>
					<time>{formatDate(page.updated_at)}</time>
				</li>
			{/each}
		</ul>
	</section>
{/if}

{#each twoHop as group (group.via.title)}
	<section class="group">
		<h2>
			<a href={titleToPath(group.via.title)} class:is-missing={!group.via.exists}>
				{group.via.title}
			</a>
			<span class="hint">を経由</span>
		</h2>
		<ul class="cards">
			{#each group.pages as page (page.title)}
				<li>
					<a href={titleToPath(page.title)}>{page.title}</a>
					<time>{formatDate(page.updated_at)}</time>
				</li>
			{/each}
		</ul>
	</section>
{/each}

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

	.hint {
		font-weight: 400;
	}

	.is-missing {
		color: var(--color-link-missing);
	}

	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
		gap: var(--space-2);
		padding: 0;
		margin: 0;
		list-style: none;
	}

	.cards li {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		padding: var(--space-3);
		background: var(--color-surface);
		border-radius: var(--radius);
		min-inline-size: 0;
	}

	.cards a {
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	time {
		font-size: var(--text-xs);
		color: var(--color-muted);
	}
</style>
