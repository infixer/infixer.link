<script lang="ts">
	import type { Card, TwoHopGroup } from '../cards.ts';
	import { titleKey, titleToPath } from '../title.ts';
	import CardGrid from './CardGrid.svelte';

	type Props = {
		/** いま開いているページ（被リンクのカードは、各ページの中でここへリンクしている箇所へ飛ぶ） */
		title: string;
		backlinks: Card[];
		twoHop: TwoHopGroup[];
	};
	let { title, backlinks, twoHop }: Props = $props();
</script>

{#if backlinks.length > 0}
	<section aria-labelledby="backlinks-heading">
		<h2 id="backlinks-heading">このページへのリンク</h2>
		<CardGrid cards={backlinks} anchor={titleKey(title)} />
	</section>
{/if}

{#each twoHop as group (group.via.title)}
	<section>
		<h2>
			<a href={titleToPath(group.via.title)} class:is-missing={!group.via.exists}>
				{group.via.title}
			</a>
			<span class="hint">を経由</span>
		</h2>
		<!-- 経由するページへリンクしている箇所へ飛ぶ -->
		<CardGrid cards={group.pages} anchor={titleKey(group.via.title)} />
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

	/* 「を経由」と並ぶので、本文と同じく下線でもリンクとわかるようにする */
	h2 a {
		text-decoration: underline;
		text-decoration-thickness: 1px;
		text-decoration-color: color-mix(in srgb, currentcolor 40%, transparent);
		text-underline-offset: 0.2em;
	}

	.is-missing {
		color: var(--color-link-missing);
	}
</style>
