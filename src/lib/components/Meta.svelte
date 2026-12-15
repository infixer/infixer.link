<script lang="ts">
	import { page } from '$app/state';
	import { SITE_DESCRIPTION, SITE_NAME, TWITTER_SITE } from '../config.ts';

	type Props = {
		/** ページのタイトル（サイト名は自動で付く）。省略するとサイト名だけ */
		title?: string;
		/** 検索結果やリンクのカードに出る説明。省略するか空なら、サイトの説明 */
		description?: string;
		/** OGP 画像（カード一覧のサムネと同じもの）。無いページとトップ・カレンダーはアバター */
		image?: string | null;
		type?: 'website' | 'article';
	};
	let { title, description, image = null, type = 'article' }: Props = $props();

	/** 画像のないときに出すアバター（static/avatar.jpg、正方形） */
	const AVATAR = { src: '/avatar.jpg', size: '400' };

	const fullTitle = $derived(title ? `${title} - ${SITE_NAME}` : SITE_NAME);
	const summary = $derived(description || SITE_DESCRIPTION);
	const url = $derived(page.url.origin + page.url.pathname);
	const imageUrl = $derived(new URL(image ?? AVATAR.src, page.url.origin).href);
</script>

<svelte:head>
	<title>{fullTitle}</title>
	<link rel="canonical" href={url} />
	<meta name="description" content={summary} />
	<meta property="og:description" content={summary} />
	<meta name="twitter:description" content={summary} />
	<meta property="og:url" content={url} />
	<meta property="og:title" content={title ?? SITE_NAME} />
	<meta property="og:site_name" content={SITE_NAME} />
	<meta property="og:type" content={type} />
	<meta property="og:image" content={imageUrl} />
	{#if !image}
		<meta property="og:image:width" content={AVATAR.size} />
		<meta property="og:image:height" content={AVATAR.size} />
	{/if}
	<!-- 大きな画像ではなく、右（X では左）に小さな画像が付くカード。画像は本文のものなので形がまちまち -->
	<meta name="twitter:card" content="summary" />
	<meta name="twitter:site" content={TWITTER_SITE} />
	<meta name="twitter:title" content={title ?? SITE_NAME} />
	<meta name="twitter:image" content={imageUrl} />
</svelte:head>
