<script lang="ts">
	/**
	 * リンクやボタンに添える向きの印（＜ ＞）。飾りなので読み上げない（行き先はリンクの文字か aria-label が伝える）。
	 * 文字の前（left）か後ろ（right）に置き、文字とのあいだを空ける。文字のないボタンでは alone を付けて余白をなくす
	 */
	type Props = { direction: 'left' | 'right'; alone?: boolean };
	let { direction, alone = false }: Props = $props();
</script>

<!-- 印の左右の余りを切り落とした横幅（24 のうち真ん中の 12）。文字の端とそろい、間が空きすぎない -->
<svg viewBox="6 0 12 24" aria-hidden="true" class={[direction, { alone }]}>
	<path d={direction === 'left' ? 'm15 6-6 6 6 6' : 'm9 6 6 6-6 6'} />
</svg>

<style>
	svg {
		/* app.css のリセットは svg をブロックにするので、文字と並ぶよう戻す */
		display: inline-block;
		inline-size: 0.5em;
		block-size: 1em;
		/* 文字の高さの真ん中にそろえる */
		vertical-align: -0.125em;
		fill: none;
		stroke: currentcolor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	/* 空白の文字ではなく余白で離す（ホバーの下線が印との間に伸びないように） */
	.left:not(.alone) {
		margin-inline-end: 0.3em;
	}

	.right:not(.alone) {
		margin-inline-start: 0.3em;
	}
</style>
