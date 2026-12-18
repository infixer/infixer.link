<script lang="ts">
	import { WEEKDAYS, type CalendarMonth } from '../calendar.ts';
	import ArrowIcon from './ArrowIcon.svelte';

	let { month }: { month: CalendarMonth } = $props();
</script>

<section class="calendar" aria-labelledby="calendar-title">
	<header>
		<h1 id="calendar-title">{month.label}</h1>
		<nav aria-label="月の移動">
			<a href={month.prevHref} data-sveltekit-noscroll aria-label={month.prevLabel}>
				<ArrowIcon direction="left" kind="chevron" />
			</a>
			<a href="/calendar" data-sveltekit-noscroll class="today-link">今日</a>
			<a href={month.nextHref} data-sveltekit-noscroll aria-label={month.nextLabel}>
				<ArrowIcon direction="right" kind="chevron" />
			</a>
		</nav>
	</header>

	<!-- 表の名前は月の見出し（2026年12月） -->
	<table aria-labelledby="calendar-title">
		<thead>
			<tr>
				{#each WEEKDAYS as name, i (name)}
					<th scope="col" data-weekday={i}>{name}</th>
				{/each}
			</tr>
		</thead>
		<tbody>
			{#each month.weeks as week (week[0].title)}
				<tr>
					{#each week as cell (cell.title)}
						<td
							data-weekday={cell.weekday}
							class:out={!cell.inMonth}
							class:today={cell.isToday}
							class:selected={cell.isSelected}
						>
							<a
								href={cell.href}
								data-sveltekit-noscroll
								aria-current={cell.isSelected ? 'page' : undefined}
							>
								<span class="day">
									{cell.day}{#if cell.isToday}<span class="visually-hidden">（今日）</span>{/if}
								</span>
								{#if cell.excerpt !== null}
									<span class="excerpt">{cell.excerpt || '…'}</span>
								{/if}
							</a>
						</td>
					{/each}
				</tr>
			{/each}
		</tbody>
	</table>
</section>

<style>
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-4);
		margin-block-end: var(--space-3);
	}

	nav {
		display: flex;
		align-items: center;
		gap: var(--space-1);
	}

	nav a {
		display: grid;
		place-items: center;
		min-inline-size: 2.25rem;
		block-size: 2.25rem;
		padding-inline: var(--space-2);
		font-size: var(--text-sm);
		color: var(--color-text);
		border: 1px solid var(--color-border);
		border-radius: var(--radius);
	}

	nav a:hover {
		text-decoration: none;
		background: var(--color-surface);
	}

	table {
		inline-size: 100%;
		table-layout: fixed;
		border-collapse: collapse;
	}

	th {
		padding-block: var(--space-1);
		font-size: var(--text-xs);
		font-weight: 600;
		color: var(--color-muted);
	}

	td {
		block-size: 6.5rem;
		padding: 0;
		vertical-align: top;
		border: 1px solid var(--color-border);
	}

	td a {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		block-size: 100%;
		padding: var(--space-1) var(--space-2);
		color: inherit;
		overflow: hidden;
	}

	td a:hover {
		text-decoration: none;
		background: var(--color-surface);
	}

	.day {
		align-self: flex-start;
		display: grid;
		place-items: center;
		min-inline-size: 1.75rem;
		block-size: 1.75rem;
		font-size: var(--text-sm);
		font-variant-numeric: tabular-nums;
		border-radius: 999px;
	}

	/* 日曜は赤、土曜は青（日本のカレンダーの慣習） */
	[data-weekday='0'] {
		--weekday-color: var(--color-sunday);
	}

	[data-weekday='6'] {
		--weekday-color: var(--color-saturday);
	}

	th,
	.day {
		color: var(--weekday-color, inherit);
	}

	/*
	 * 前後の月の日は、曜日の色をやめて薄い灰色にする。
	 * 半透明にすると文字が読めない濃さ（コントラスト 2:1 前後）まで落ちるので、色で薄くする
	 */
	.out {
		--weekday-color: var(--color-muted);
	}

	/*
	 * 今日は塗りつぶした丸。土日でも曜日の色を使わない（以前は曜日の色のほうが強く効いて、
	 * 土曜は青い丸に青い数字で読めなくなっていた）。.today .day は .day より詳細度が高いので必ず勝つ
	 */
	.today .day {
		font-weight: 700;
		color: var(--color-on-accent);
		background: var(--color-accent);
	}

	.selected a {
		background: var(--color-surface);
		box-shadow: inset 0 0 0 2px var(--color-accent);
	}

	.excerpt {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		overflow: hidden;
		font-size: var(--text-xs);
		line-height: 1.5;
		color: var(--color-muted);
		overflow-wrap: anywhere;
	}

	/*
	 * PC（横に並べて左に止めるとき）は、マスの高さを画面の高さに合わせて、6 週ぶんが画面に収まるようにする。
	 * 12rem はヘッダー・月の見出し・曜日の行・余白の分
	 */
	@media (width >= 72rem) and (height >= 40rem) {
		td {
			block-size: clamp(4.5rem, calc((100dvh - 12rem) / 6), 6.5rem);
		}
	}

	/* 強制カラー（Windows のハイコントラストなど）では背景と影が消えるので、枠で示す */
	@media (forced-colors: active) {
		.today .day {
			outline: 2px solid CanvasText;
		}

		.selected a {
			outline: 2px solid Highlight;
			outline-offset: -2px;
		}
	}

	/* 狭い画面では本文の代わりに点だけ */
	@media (width < 40rem) {
		td {
			block-size: 3.25rem;
		}

		td a {
			align-items: center;
			padding: var(--space-1) 0;
		}

		.day {
			align-self: center;
		}

		.excerpt {
			inline-size: 0.375rem;
			block-size: 0.375rem;
			font-size: 0;
			background: var(--color-accent);
			border-radius: 999px;
			forced-color-adjust: none;
		}
	}
</style>
