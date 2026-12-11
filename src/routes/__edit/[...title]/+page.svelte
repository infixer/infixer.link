<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import DailyNav from '#lib/components/DailyNav.svelte';
	import Editor from '#lib/components/Editor.svelte';
	import RelatedLinks from '#lib/components/RelatedLinks.svelte';
	import { SITE_NAME } from '#lib/config.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>✎ {data.title} - {SITE_NAME}</title>
</svelte:head>

<header class="page-header">
	<h1>{data.title}</h1>
</header>

{#if data.daily}<DailyNav prev={data.daily.prevDay} next={data.daily.nextDay} />{/if}

<div class="workspace">
	<div>
		<!-- ページが変わったらエディタを作り直す（保存後の再読み込みでは作り直さない） -->
		{#key data.title}
			<Editor title={data.title} body={data.body} rev={data.rev} onsaved={invalidateAll} />
		{/key}
	</div>
	<div class="preview prose" aria-label="プレビュー">
		<!-- oxlint-disable-next-line svelte/no-at-html-tags -- markdown-it（html: false）が生成したエスケープ済み HTML -->
		{@html data.html}
	</div>
</div>

<RelatedLinks backlinks={data.backlinks} twoHop={data.twoHop} />

<style>
	.workspace {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 26rem), 1fr));
		gap: var(--space-6);
		align-items: start;
		margin-block-start: var(--space-4);
	}

	.preview {
		position: sticky;
		inset-block-start: var(--space-4);
		padding-block-start: var(--space-4);
	}
</style>
