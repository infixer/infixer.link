<script lang="ts">
	import { afterNavigate, invalidateAll } from '$app/navigation';
	import ArrowIcon from '#lib/components/ArrowIcon.svelte';
	import Editor from '#lib/components/Editor.svelte';
	import MonthCalendar from '#lib/components/MonthCalendar.svelte';
	import { SITE_NAME } from '#lib/config.ts';
	import { titleToPath } from '#lib/title.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	/*
	 * 日付を選ぶリンクは、カレンダーの位置を保つためスクロールしない（data-sveltekit-noscroll）。
	 * ただ PC でカレンダーを止めているときは、選び直した日のページを頭から見せる（app.css と同じ条件）
	 */
	afterNavigate(({ type }) => {
		if (type === 'link' && matchMedia('(width >= 72rem) and (height >= 40rem)').matches) {
			window.scrollTo({ top: 0 });
		}
	});
</script>

<svelte:head>
	<title>✎ {data.month.label} - {SITE_NAME}</title>
</svelte:head>

<div class="container container--wide calendar-page">
	<MonthCalendar month={data.month} />

	<section class="day" aria-labelledby="day-title">
		{#if data.day}
			<header class="page-header">
				<h2 id="day-title">{data.day.label}</h2>
				<a href={titleToPath(data.day.title)}>ページを開く<ArrowIcon direction="right" /></a>
			</header>
			<!-- 日付を選び直したらエディタを作り直す。保存のたびにカレンダーの抜粋を取り直す -->
			{#key data.day.title}
				<Editor
					title={data.day.title}
					body={data.day.body}
					rev={data.day.rev}
					reachable={data.day.reachable}
					autofocus="quiet"
					onsaved={invalidateAll}
				/>
			{/key}
		{:else}
			<p id="day-title" class="empty">日付を選ぶと、その日のページをここで書けます。</p>
		{/if}
	</section>
</div>

<style>
	.empty {
		color: var(--color-muted);
	}
</style>
