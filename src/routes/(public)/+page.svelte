<script lang="ts">
	import Home from '#lib/components/Home.svelte';
	import Meta from '#lib/components/Meta.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<Meta type="website" />

<div class="container container--wide">
	<Home cards={data.cards} prevHref={data.prevHref} nextHref={data.nextHref} />
</div>
