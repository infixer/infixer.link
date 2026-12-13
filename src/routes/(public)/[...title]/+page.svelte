<script lang="ts">
	import DailyNav from '#lib/components/DailyNav.svelte';
	import RelatedLinks from '#lib/components/RelatedLinks.svelte';
	import Meta from '#lib/components/Meta.svelte';
	import OnThisDay from '#lib/components/OnThisDay.svelte';
	import { titleToPath } from '#lib/title.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<Meta
	title={data.title}
	description={data.description}
	image={data.exists ? `/og${titleToPath(data.title)}.png` : '/og.png'}
/>

<div class="container">
	<article>
		<header class="page-header">
			<h1>{data.title}</h1>
			{#if data.updated}<time>{data.updated}</time>{/if}
		</header>

		{#if data.daily}
			<DailyNav prev={data.daily.prev} next={data.daily.next} calendar={data.daily.calendar} />
		{/if}

		{#if data.exists}
			<!-- oxlint-disable-next-line svelte/no-at-html-tags -- markdown-it（html: false）が生成したエスケープ済み HTML -->
			<div class="prose">{@html data.html}</div>
		{:else}
			<p class="empty">このページはまだ書かれていません。</p>
		{/if}
	</article>

	{#if data.daily}<OnThisDay days={data.daily.past} />{/if}
	<RelatedLinks title={data.title} backlinks={data.backlinks} twoHop={data.twoHop} />
</div>

<style>
	.empty {
		color: var(--color-muted);
	}
</style>
