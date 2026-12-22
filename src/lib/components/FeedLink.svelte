<script lang="ts">
	import { FEED_PATH } from '../config.ts';
</script>

<!-- RSS へのリンク。RSS は公開ホストにしかないので、公開側だけに出す -->
<a href={FEED_PATH} type="application/rss+xml" aria-label="RSS" title="RSS">
	<svg viewBox="0 0 24 24" aria-hidden="true">
		<path d="M4 11a9 9 0 0 1 9 9M4 4a16 16 0 0 1 16 16" />
		<circle cx="5" cy="19" r="1" />
	</svg>
</a>

<style>
	a {
		display: grid;
		place-items: center;
		/* となりのテーマの切り替えと同じくらいの高さ */
		padding: 7px;
		color: var(--color-muted);
		border-radius: 999px;
	}

	a:hover {
		color: var(--color-text);
	}

	svg {
		inline-size: 18px;
		block-size: 18px;
		fill: none;
		stroke: currentcolor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	circle {
		fill: currentcolor;
	}
</style>
