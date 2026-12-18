<script lang="ts">
	import ArrowIcon from '#lib/components/ArrowIcon.svelte';
	import MonthCalendar from '#lib/components/MonthCalendar.svelte';
	import Meta from '#lib/components/Meta.svelte';
	import { titleToPath } from '#lib/title.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<Meta
	title={data.month.label}
	description="{data.month.label}の日記（日付ごとのページ）のカレンダー。"
	type="website"
/>

<div class="container container--wide calendar-page">
	<MonthCalendar month={data.month} />

	<section class="day" aria-labelledby="day-title">
		{#if data.day}
			<header class="page-header">
				<h2 id="day-title">{data.day.label}</h2>
				<a href={titleToPath(data.day.title)}>ページを開く<ArrowIcon direction="right" /></a>
			</header>
			{#if data.day.exists}
				<!-- oxlint-disable-next-line svelte/no-at-html-tags -- markdown-it（html: false）が生成したエスケープ済み HTML -->
				<div class="prose">{@html data.day.html}</div>
			{:else}
				<p class="empty">この日はまだ書かれていません。</p>
			{/if}
		{:else}
			<p id="day-title" class="empty">日付を選ぶと、その日のページが表示されます。</p>
		{/if}
	</section>
</div>

<style>
	.empty {
		color: var(--color-muted);
	}
</style>
