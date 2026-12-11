<script lang="ts">
	import DailyNav from '#lib/components/DailyNav.svelte';
	import RelatedLinks from '#lib/components/RelatedLinks.svelte';
	import { SITE_NAME } from '#lib/config.ts';
	import { formatDate } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>{data.title} - {SITE_NAME}</title>
</svelte:head>

<article>
	<header class="page-header">
		<h1>{data.title}</h1>
		{#if data.updatedAt}<time>{formatDate(data.updatedAt)}</time>{/if}
	</header>

	{#if data.daily}<DailyNav prev={data.daily.prev} next={data.daily.next} />{/if}

	{#if data.exists}
		<!-- oxlint-disable-next-line svelte/no-at-html-tags -- markdown-it（html: false）が生成したエスケープ済み HTML -->
		<div class="prose">{@html data.html}</div>
	{:else}
		<p class="empty">このページはまだ書かれていません。</p>
	{/if}
</article>

<RelatedLinks backlinks={data.backlinks} twoHop={data.twoHop} />

<style>
	.empty {
		color: var(--color-muted);
	}
</style>
