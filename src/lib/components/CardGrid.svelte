<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { Card } from '../cards.ts';
	import { linkHref, titleToPath } from '../title.ts';

	type Props = {
		cards: Card[];
		/** カードの飛び先を、各ページの中でこのキーのページへリンクしている箇所にする（被リンク・2-hop） */
		anchor?: string;
		/** 先頭に置く要素（「新しいページ」カードなど） */
		first?: Snippet;
		/** ピン留めのボタンを出す（編集側のトップ）。押すと、ピン留めする・外す */
		// oxlint-disable-next-line eslint/no-unused-vars -- 型の中の引数名
		onpin?: (title: string, pinned: boolean) => Promise<void>;
	};
	let { cards, anchor, first, onpin }: Props = $props();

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
</script>

{#snippet pinIcon()}
	<svg viewBox="0 0 24 24" aria-hidden="true">
		<path d="M9 3h6l-1 6 3 3v2H7v-2l3-3z" />
		<path d="M12 14v7" />
	</svg>
{/snippet}

<ul class="cards" class:pinnable={onpin}>
	{#if first}<li>{@render first()}</li>{/if}
	{#each cards as card (card.title)}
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
						loading="lazy"
						decoding="async"
						referrerpolicy="no-referrer"
					/>
				{:else if card.excerpt}
					<span class="excerpt">{card.excerpt}</span>
				{/if}
				<time>{card.date}</time>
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

	/* ---- ピン留めのボタン（編集側） ---- */
	.pin {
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

	.pin:hover {
		color: var(--color-text);
		border-color: var(--color-border-strong);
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

	.pin svg {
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

	/* マウスで使うときは、ピン留めしていないカードのボタンは触れたときだけ出す（タッチ操作では常に出す） */
	@media (hover: hover) {
		li:not(:hover, :focus-within) .pin[aria-pressed='false'] {
			opacity: 0;
		}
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
