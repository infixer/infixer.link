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

<div class="container">
	<article>
		<header class="page-header">
			<h1>{data.title}</h1>
			{#if data.updated}<time>{data.updated}</time>{/if}
		</header>

		{#if data.daily}
			<DailyNav
				prev={data.daily.prevDay}
				next={data.daily.nextDay}
				calendar={data.daily.calendar}
			/>
		{/if}

		<!-- ページが変わったらエディタを作り直す（保存後の再読み込みでは作り直さない） -->
		{#key data.title}
			<Editor
				title={data.title}
				body={data.body}
				rev={data.rev}
				existing={data.existing}
				og={data.og}
				autofocus={!data.exists || data.daily ? 'end' : false}
				onlinkschange={invalidateAll}
			/>
		{/key}
	</article>

	<RelatedLinks backlinks={data.backlinks} twoHop={data.twoHop} />
</div>
