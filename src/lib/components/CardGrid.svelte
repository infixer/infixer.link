<script lang="ts">
	import type { Snippet } from 'svelte';
	import { isoDate } from '../calendar.ts';
	import type { Card } from '../cards.ts';
	import { linkHref, titleToPath } from '../title.ts';

	type Props = {
		cards: Card[];
		/** カードの飛び先を、各ページの中でこのキーのページへリンクしている箇所にする（被リンク・2-hop） */
		anchor?: string;
		/** 先頭に置く要素（「新しいページ」カードなど） */
		first?: Snippet;
		/**
		 * 先頭から何枚のカードの画像をすぐ読むか（開いてすぐ見える分）。残りは遅延読み込み。
		 * ページの下のほうに出る一覧（被リンクなど）は 0 のまま
		 */
		eager?: number;
		/** ピン留めのボタンを出す（編集側のトップ）。押すと、ピン留めする・外す */
		// oxlint-disable-next-line eslint/no-unused-vars -- 型の中の引数名
		onpin?: (title: string, pinned: boolean) => Promise<void>;
		/** 削除のボタンを出す（編集側のトップ）。確かめてから呼ぶ */
		// oxlint-disable-next-line eslint/no-unused-vars -- 型の中の引数名
		ondelete?: (title: string) => Promise<void>;
	};
	let { cards, anchor, first, eager = 0, onpin, ondelete }: Props = $props();

	/** 送っている最中のカード（二度押しを防ぐ） */
	let busy: string | null = $state(null);

	async function toggle(card: Card) {
		if (!onpin || busy) return;
		busy = card.title;
		try {
			await onpin(card.title, !card.pinned);
		} finally {
			busy = null;
		}
	}

	/** 削除してよいか確かめている最中のカード */
	let confirming: string | null = $state(null);
	/** 確かめるのをやめたとき、フォーカスを戻す先（押した削除のボタン） */
	let opener: HTMLElement | null = null;

	function askDelete(card: Card, event: MouseEvent) {
		opener = event.currentTarget as HTMLElement;
		confirming = card.title;
	}

	function cancelDelete() {
		confirming = null;
		opener?.focus();
	}

	async function remove(card: Card) {
		if (!ondelete || busy) return;
		busy = card.title;
		try {
			await ondelete(card.title);
		} finally {
			busy = null;
			confirming = null;
		}
	}
</script>

<svelte:window
	onkeydown={(event) => {
		if (confirming && event.key === 'Escape') cancelDelete();
	}}
/>

{#snippet trashIcon()}
	<svg viewBox="0 0 24 24" aria-hidden="true">
		<path d="M4 7h16" />
		<path d="M10 11v6M14 11v6" />
		<path d="M6 7l1 13h10l1-13" />
		<path d="M9 7V4h6v3" />
	</svg>
{/snippet}

{#snippet pinIcon()}
	<svg viewBox="0 0 24 24" aria-hidden="true">
		<path d="M9 3h6l-1 6 3 3v2H7v-2l3-3z" />
		<path d="M12 14v7" />
	</svg>
{/snippet}

<ul class="cards" class:pinnable={onpin} class:deletable={ondelete}>
	{#if first}<li>{@render first()}</li>{/if}
	{#each cards as card, i (card.title)}
		<li>
			<a
				class="card"
				class:pinned={card.pinned}
				href={anchor ? linkHref(card.title, anchor) : titleToPath(card.title)}
			>
				{#if card.pinned}
					<span class="label pinned-label">{@render pinIcon()}ピン留め</span>
				{:else if card.label}
					<span class="label">{card.label}</span>
				{/if}
				<span class="title">{card.title}</span>
				{#if card.image}
					<img
						src={card.image}
						alt=""
						loading={i < eager ? undefined : 'lazy'}
						decoding="async"
						referrerpolicy="no-referrer"
					/>
				{:else if card.excerpt}
					<span class="excerpt">{card.excerpt}</span>
				{/if}
				<time datetime={isoDate(card.date)}>{card.date}</time>
			</a>
			{#if onpin}
				<!-- カードのリンクの中にボタンは置けないので、横に置いて右上に重ねる -->
				<button
					type="button"
					class="pin"
					aria-pressed={card.pinned ?? false}
					aria-label="{card.title} をピン留め"
					title={card.pinned ? 'ピン留めを外す' : 'ピン留めする（トップの先頭に固定）'}
					disabled={busy === card.title}
					onclick={() => void toggle(card)}
				>
					{@render pinIcon()}
				</button>
			{/if}
			{#if ondelete}
				<button
					type="button"
					class="delete"
					aria-label="{card.title} を削除"
					title="削除する"
					aria-expanded={confirming === card.title}
					onclick={(event) => askDelete(card, event)}
				>
					{@render trashIcon()}
				</button>
				{#if confirming === card.title}
					<!-- カードの上に重ねて確かめる（Esc でやめる） -->
					<div class="confirm" role="group" aria-label="{card.title} の削除">
						<p><span class="confirm-title">「{card.title}」</span>を削除しますか？</p>
						<p class="confirm-note">元に戻せません</p>
						<div class="confirm-actions">
							<button
								type="button"
								class="danger"
								disabled={busy === card.title}
								onclick={() => void remove(card)}
							>
								削除する
							</button>
							<button type="button" onclick={cancelDelete} {@attach (el) => el.focus()}>
								やめる
							</button>
						</div>
					</div>
				{/if}
			{/if}
		</li>
	{/each}
</ul>

<style>
	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 10.5rem), 1fr));
		gap: var(--space-3);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		position: relative;
	}

	.card,
	.cards :global(.card-like) {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		block-size: 11.5rem;
		padding: var(--space-3);
		overflow: hidden;
		color: inherit;
		background: var(--color-bg);
		border: 1px solid var(--color-border);
		border-radius: var(--radius);
		box-shadow: var(--shadow-card);
		transition:
			border-color 0.15s,
			transform 0.15s;
	}

	.card:hover {
		text-decoration: none;
		border-color: var(--color-link);
	}

	@media (prefers-reduced-motion: no-preference) {
		.card:hover {
			transform: translateY(-1px);
		}
	}

	/* ピン留め：うっすら色を敷き、枠と「ピン留め」の印で示す（文字は 4.5:1 以上を保つ濃さ） */
	.card.pinned {
		background: color-mix(in srgb, var(--color-accent) 8%, var(--color-bg));
		border-color: color-mix(in srgb, var(--color-accent) 55%, var(--color-border));
	}

	.label {
		margin-block-end: calc(-1 * var(--space-2));
		font-size: var(--text-xs);
		font-weight: 600;
		color: var(--color-muted);
	}

	.pinned-label {
		display: flex;
		align-items: center;
		gap: 2px;
		color: var(--color-accent);
	}

	.pinned-label svg {
		inline-size: 1.1em;
		block-size: 1.1em;
		fill: currentcolor;
		stroke: currentcolor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	/* タイトルは縮めない（高さが足りないときは下の抜粋のほうを詰める） */
	.title {
		display: -webkit-box;
		flex-shrink: 0;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
		font-weight: 700;
		line-height: 1.4;
		overflow-wrap: anywhere;
	}

	/* 右上のボタンに文字が隠れないように */
	.pinnable .label,
	.pinnable .title {
		padding-inline-end: 1.75rem;
	}

	/* 右下の削除のボタンに日付が隠れないように */
	.deletable time {
		padding-inline-end: 1.75rem;
	}

	.excerpt {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 4;
		line-clamp: 4;
		overflow: hidden;
		font-size: var(--text-sm);
		line-height: 1.6;
		color: var(--color-muted);
		overflow-wrap: anywhere;
	}

	/* 「ピン留め」「1年前」などの印がある分、抜粋は短く（行の途中で切れないように） */
	.label ~ .excerpt {
		-webkit-line-clamp: 2;
		line-clamp: 2;
	}

	img {
		flex: 1;
		min-block-size: 0;
		inline-size: 100%;
		object-fit: cover;
		border-radius: 4px;
	}

	time {
		margin-block-start: auto;
		font-size: var(--text-xs);
		color: var(--color-muted);
	}

	/* ---- ピン留め・削除のボタン（編集側） ---- */
	.pin,
	.delete {
		position: absolute;
		inset-block-start: var(--space-2);
		inset-inline-end: var(--space-2);
		display: grid;
		place-items: center;
		inline-size: 1.75rem;
		block-size: 1.75rem;
		padding: 0;
		color: var(--color-muted);
		background: var(--color-bg);
		border: 1px solid var(--color-border);
		border-radius: 999px;
	}

	.pin:hover,
	.delete:hover {
		color: var(--color-text);
		border-color: var(--color-border-strong);
	}

	.delete {
		inset-block: auto var(--space-2);
	}

	.delete:hover {
		color: var(--color-danger);
		border-color: var(--color-danger);
	}

	.pin[aria-pressed='true'] {
		color: var(--color-on-accent);
		background: var(--color-accent);
		border-color: var(--color-accent);
	}

	.pin:disabled {
		cursor: progress;
		opacity: 0.6;
	}

	.pin svg,
	.delete svg {
		inline-size: 1rem;
		block-size: 1rem;
		fill: none;
		stroke: currentcolor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.pin[aria-pressed='true'] svg {
		fill: currentcolor;
	}

	/* マウスで使うときは、ピン留めしていないカードのボタンと削除のボタンは触れたときだけ出す（タッチ操作では常に出す） */
	@media (hover: hover) {
		li:not(:hover, :focus-within) :is(.pin[aria-pressed='false'], .delete) {
			opacity: 0;
		}
	}

	/* ---- 削除してよいかの確認（カードの上に重ねる） ---- */
	.confirm {
		position: absolute;
		inset: 0;
		z-index: 1;
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: var(--space-2);
		padding: var(--space-3);
		background: var(--color-bg);
		border: 1px solid var(--color-danger);
		border-radius: var(--radius);
		box-shadow: var(--shadow-card);
	}

	.confirm p {
		margin: 0;
		font-size: var(--text-sm);
		line-height: 1.5;
		overflow-wrap: anywhere;
	}

	/* 長いタイトルでもボタンが押し出されないように */
	.confirm-title {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
		font-weight: 700;
	}

	.confirm-note {
		color: var(--color-muted);
	}

	.confirm-actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin-block-start: var(--space-1);
	}

	.confirm-actions button {
		flex: 1;
		padding-inline: var(--space-2);
		font-size: var(--text-sm);
		white-space: nowrap;
	}

	.confirm-actions .danger {
		color: var(--color-on-accent);
		background: var(--color-danger);
		border-color: var(--color-danger);
	}

	.confirm-actions .danger:disabled {
		cursor: progress;
		opacity: 0.6;
	}

	@media (forced-colors: active) {
		.card.pinned {
			border-width: 2px;
		}

		.pin[aria-pressed='true'] {
			forced-color-adjust: none;
			color: HighlightText;
			background: Highlight;
		}
	}
</style>
