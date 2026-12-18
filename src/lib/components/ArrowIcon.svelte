<script lang="ts">
	/**
	 * リンクに添える矢印（← → ‹ › の代わり）。飾りなので読み上げない（行き先はリンクの文字か aria-label が伝える）。
	 * arrow は文字の前（left）か後ろ（right）に置き、文字とのあいだを空ける。chevron は文字のないボタン用
	 */
	type Props = { direction: 'left' | 'right'; kind?: 'arrow' | 'chevron' };
	let { direction, kind = 'arrow' }: Props = $props();
</script>

<svg viewBox="0 0 24 24" aria-hidden="true" class={[kind, direction]}>
	{#if kind === 'chevron'}
		<path d={direction === 'left' ? 'm15 6-6 6 6 6' : 'm9 6 6 6-6 6'} />
	{:else}
		<path d={direction === 'left' ? 'M19 12H5m6-6-6 6 6 6' : 'M5 12h14m-6-6 6 6-6 6'} />
	{/if}
</svg>

<style>
	svg {
		/* app.css のリセットは svg をブロックにするので、文字と並ぶよう戻す */
		display: inline-block;
		inline-size: 1em;
		block-size: 1em;
		/* 文字の高さの真ん中にそろえる */
		vertical-align: -0.125em;
		fill: none;
		stroke: currentcolor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	/* 空白の文字ではなく余白で離す（ホバーの下線が矢印との間に伸びないように） */
	.arrow.left {
		margin-inline-end: 0.3em;
	}

	.arrow.right {
		margin-inline-start: 0.3em;
	}
</style>
