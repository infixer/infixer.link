<script lang="ts">
	import { invalidate } from '$app/navigation';
	import { page } from '$app/state';
	import { THEME_ACTION, parseTheme, type ThemeChoice } from '../theme.ts';

	/**
	 * テーマの切り替え（infixer.net と同じ 3 状態）。どちらも押されていなければシステムの設定に従う。
	 * 押されているほうをもう一度押すと、システムの設定に戻る。
	 *
	 * 公開側は JS がないので、ただのフォームとして送ってページを読み込み直す（クッキーに残る）。
	 * 編集側はページを移らずにその場で切り替え、裏で同じフォームを送る。
	 */
	let { theme }: { theme: ThemeChoice | null } = $props();

	let choice = $derived(theme);
	let form: HTMLFormElement;

	const OPTIONS = [
		{ value: 'light', name: 'ライトモード' },
		{ value: 'dark', name: 'ダークモード' }
	] as const;

	const back = $derived(page.url.pathname + page.url.search);
	const status = $derived(
		choice === 'light'
			? 'ライトモードに固定しています'
			: choice === 'dark'
				? 'ダークモードに固定しています'
				: 'システムの設定に従っています'
	);

	async function onsubmit(event: SubmitEvent) {
		event.preventDefault();
		const button = event.submitter as HTMLButtonElement | null;
		choice = parseTheme(button?.value);
		document.documentElement.dataset.theme = choice ?? 'system';
		const body = new FormData(form, button);
		// 送り返されるリダイレクトはたどらない（ページはこのまま）
		await fetch(THEME_ACTION, { method: 'POST', body, redirect: 'manual' }).catch(() => null);
		await invalidate('app:theme');
	}
</script>

<form bind:this={form} method="POST" action={THEME_ACTION} {onsubmit}>
	<input type="hidden" name="back" value={back} />
	<div class="switch" role="group" aria-label="テーマ">
		{#each OPTIONS as option (option.value)}
			{@const pressed = choice === option.value}
			{@const label = pressed
				? `${option.name}に固定中。もう一度押すとシステムの設定に戻ります`
				: `${option.name}に固定する`}
			<button
				type="submit"
				name="theme"
				value={pressed ? 'system' : option.value}
				aria-pressed={pressed}
				aria-label={label}
				title={label}
			>
				{#if option.value === 'light'}
					<svg viewBox="0 0 24 24" aria-hidden="true">
						<circle cx="12" cy="12" r="5" />
						<path
							d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"
						/>
					</svg>
				{:else}
					<svg viewBox="0 0 24 24" aria-hidden="true">
						<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
					</svg>
				{/if}
			</button>
		{/each}
	</div>
	<p class="visually-hidden" role="status">{status}</p>
</form>

<style>
	.switch {
		display: flex;
		gap: 2px;
		padding: 2px;
		background: var(--color-surface);
		border: 1px solid var(--color-border);
		border-radius: 999px;
	}

	button {
		display: grid;
		place-items: center;
		padding: 5px;
		color: var(--color-muted);
		background: transparent;
		border: none;
		border-radius: 999px;
	}

	button:hover {
		color: var(--color-text);
	}

	/* 固定中のほうは反転させる（infixer.net のヘッダーと同じ見せ方） */
	button[aria-pressed='true'] {
		color: var(--color-bg);
		background: var(--color-text);
	}

	/* 強制カラー（Windows のハイコントラストなど）では背景が消えるので、色の組み合わせで示す */
	@media (forced-colors: active) {
		button[aria-pressed='true'] {
			forced-color-adjust: none;
			color: HighlightText;
			background: Highlight;
		}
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
</style>
