<script lang="ts">
	import { SITE_NAME } from '#lib/config.ts';
	import { formatDate } from '#lib/format.ts';
	import { titleToPath } from '#lib/title.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>{SITE_NAME}</title>
</svelte:head>

<h1 class="visually-hidden">{SITE_NAME}</h1>

<ul class="recent">
	{#each data.recent as page (page.title)}
		<li>
			<a href={titleToPath(page.title)}>{page.title}</a>
			<time>{formatDate(page.updated_at)}</time>
		</li>
	{:else}
		<li>まだページがありません</li>
	{/each}
</ul>

<style>
	.recent {
		padding: 0;
		margin: 0;
		list-style: none;
	}

	.recent li {
		display: flex;
		justify-content: space-between;
		gap: var(--space-4);
		padding-block: var(--space-2);
		border-block-end: 1px solid var(--color-border);
	}

	time {
		flex-shrink: 0;
		font-size: var(--text-sm);
		color: var(--color-muted);
	}
</style>
