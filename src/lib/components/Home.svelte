<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import type { Card } from '../cards.ts';
	import { SITE_NAME } from '../config.ts';
	import ArrowIcon from './ArrowIcon.svelte';
	import CardGrid from './CardGrid.svelte';
	import NewPageCard from './NewPageCard.svelte';

	type Props = {
		cards: Card[];
		prevHref: string | null;
		nextHref: string | null;
		/** 編集側：先頭に「新しいページ」カードを出す */
		editable?: boolean;
	};
	let { cards, prevHref, nextHref, editable = false }: Props = $props();

	/** 開いてすぐ見える分（スマホで 2 列 × 4 段ほど）のカードの画像は、遅延読み込みにしない */
	const EAGER = 8;

	/** うまくいかなかったときのお知らせ（読み上げにも伝える） */
	let message = $state('');

	/** ピン留めする・外す（編集側）。並びが変わるので一覧を取り直す */
	async function pin(title: string, pinned: boolean) {
		message = '';
		const res = await fetch('/api/pin', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ title, pinned })
		}).catch(() => null);
		if (!res?.ok) {
			message = pinned ? 'ピン留めできませんでした' : 'ピン留めを外せませんでした';
			return;
		}
		await invalidateAll();
	}

	/** ページを消す（編集側。カードで確かめてから呼ばれる）。消えたカードを除くため一覧を取り直す */
	async function remove(title: string) {
		message = '';
		const res = await fetch('/api/page', {
			method: 'DELETE',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ title })
		}).catch(() => null);
		// もう無かった（ほかで消した）ときも、一覧から除けばよい
		if (!res?.ok && res?.status !== 404) {
			message = `「${title}」を削除できませんでした`;
			return;
		}
		await invalidateAll();
	}
</script>

<h1 class="visually-hidden">{SITE_NAME}</h1>

{#if editable}
	<p class="message" role="status">{message}</p>
	<CardGrid {cards} eager={EAGER} onpin={pin} ondelete={remove}>
		{#snippet first()}<NewPageCard />{/snippet}
	</CardGrid>
{:else if cards.length > 0}
	<CardGrid {cards} eager={EAGER} />
{:else}
	<p class="empty">まだページがありません</p>
{/if}

{#if prevHref || nextHref}
	<nav aria-label="ページ送り">
		{#if prevHref}<a href={prevHref} rel="prev"><ArrowIcon direction="left" />新しいページ</a>{/if}
		{#if nextHref}<a href={nextHref} rel="next">古いページ<ArrowIcon direction="right" /></a>{/if}
	</nav>
{/if}

<style>
	.empty {
		color: var(--color-muted);
	}

	/* 読み上げ用の領域は消さずに置いておき、文字があるときだけ場所を取る */
	.message:not(:empty) {
		margin-block-end: var(--space-3);
		font-size: var(--text-sm);
		color: var(--color-danger);
	}

	nav {
		display: flex;
		justify-content: space-between;
		margin-block-start: var(--space-6);
		font-size: var(--text-sm);
	}

	a[rel='next'] {
		margin-inline-start: auto;
	}
</style>
