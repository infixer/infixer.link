<script lang="ts">
	import SearchResults from '#lib/components/SearchResults.svelte';
	import { SITE_NAME } from '#lib/config.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>{data.q ? `「${data.q}」の検索結果` : '検索'} - {SITE_NAME}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="container">
	<SearchResults q={data.q} words={data.words} results={data.results} exact={data.exact} editable />
</div>
