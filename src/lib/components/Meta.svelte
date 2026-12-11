<script lang="ts">
	import { page } from '$app/state';
	import { SITE_NAME, TWITTER_SITE } from '../config.ts';

	type Props = {
		/** ページのタイトル（サイト名は自動で付く）。省略するとサイト名だけ */
		title?: string;
		description?: string;
		/** OGP 画像のパス（/og.png や /og/ページ名.png） */
		image?: string;
		type?: 'website' | 'article';
	};
	let { title, description, image = '/og.png', type = 'article' }: Props = $props();

	const fullTitle = $derived(title ? `${title} - ${SITE_NAME}` : SITE_NAME);
	const url = $derived(page.url.origin + page.url.pathname);
	const imageUrl = $derived(new URL(image, page.url.origin).href);
</script>

<svelte:head>
	<title>{fullTitle}</title>
	<link rel="canonical" href={url} />
	{#if description}
		<meta name="description" content={description} />
		<meta property="og:description" content={description} />
		<meta name="twitter:description" content={description} />
	{/if}
	<meta property="og:url" content={url} />
	<meta property="og:title" content={title ?? SITE_NAME} />
	<meta property="og:site_name" content={SITE_NAME} />
	<meta property="og:type" content={type} />
	<meta property="og:image" content={imageUrl} />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:site" content={TWITTER_SITE} />
	<meta name="twitter:title" content={title ?? SITE_NAME} />
	<meta name="twitter:image" content={imageUrl} />
</svelte:head>
