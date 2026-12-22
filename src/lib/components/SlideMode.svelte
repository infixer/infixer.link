<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import { goto } from '$app/navigation';
	import { cardUrls, parseSource } from '../markup/index.ts';
	import { buildDeck } from '../slides/build.ts';
	import { measureFit, type Fit } from '../slides/fit.ts';
	import { PROFILE_ICONS, SLIDE_PROFILE } from '../slides/profile.ts';
	import '../slides/slides.css';
	import {
		DEFAULT_SLIDE_THEME,
		nextSlideTheme,
		parseSlideTheme,
		SLIDE_THEMES,
		type SlideTheme
	} from '../slides/themes.ts';
	import type { LinkCard } from '../unfurl.ts';

	/**
	 * スライドモード（編集側）。ページの上に全画面で重ね、本文をスライドとして見せる。
	 * 裏のエディタはそのまま残るので、閉じればカーソルも取り消しの履歴も元のまま。
	 *
	 * 開いているかどうかは URL（?slide）が持ち、テンプレートと枚数も URL に残す（?slide&theme=paper#3）。
	 */
	type Props = {
		title: string;
		/** 開いたときの本文（まだ保存していない分も含む） */
		source: string;
		/** 更新日（2026/12/11） */
		updated: string | null;
		/** 公開ページの URL */
		publicUrl: string;
		/** Esc か「閉じる」で閉じたとき */
		onclose: () => void;
	};
	let { title, source, updated, publicUrl, onclose }: Props = $props();

	const THEME_KEY = 'slide-theme';
	/** マウスを止めてから操作バーを隠すまで */
	const HIDE_DELAY = 2500;
	/** 1 回に聞けるリンクカードの数（/api/cards） */
	const CARDS_PER_REQUEST = 30;

	let dialog: HTMLDialogElement;
	let root: HTMLDivElement;
	let deckElement: HTMLElement;
	const slideElements: HTMLElement[] = $state([]);

	const cards = new SvelteMap<string, LinkCard>();
	const deck = $derived(buildDeck({ title, source, publicUrl, cards: (url) => cards.get(url) }));

	let index = $state(initialIndex());
	let theme: SlideTheme = $state(initialTheme());
	let showNotes = $state(false);
	/** 最初の 1 枚を動かさずに出したあと、遷移の動きを付ける */
	let ready = $state(false);
	let showUi = $state(true);
	let hideTimer: ReturnType<typeof setTimeout> | undefined;

	const last = $derived(deck.length - 1);
	/** iPhone の Safari のように、動画しか全画面にできないところではボタンを出さない */
	let canFullscreen = $state(false);

	function initialIndex() {
		const n = Number(location.hash.slice(1));
		return Number.isInteger(n) && n > 0 ? Math.min(n, deck.length) - 1 : 0;
	}

	function initialTheme() {
		const fromUrl = new URLSearchParams(location.search).get('theme');
		return parseSlideTheme(fromUrl) ?? savedTheme() ?? DEFAULT_SLIDE_THEME;
	}

	/** 最後に使ったテンプレート（このブラウザーだけ） */
	function savedTheme() {
		try {
			return parseSlideTheme(localStorage.getItem(THEME_KEY));
		} catch {
			return null;
		}
	}

	/** 読み込み直しても同じところが開くように、URL を合わせる（履歴は増やさない） */
	function syncUrl() {
		void goto(`${location.pathname}?slide&theme=${theme}#${index + 1}`, {
			shallow: true,
			replace: true
		});
	}

	function show(next: number) {
		const to = Math.min(Math.max(next, 0), last);
		if (to === index) return;
		index = to;
		syncUrl();
	}

	const forward = () => show(index + 1);
	const backward = () => show(index - 1);

	function setTheme(next: SlideTheme) {
		theme = next;
		try {
			localStorage.setItem(THEME_KEY, next);
		} catch {
			// 残せなくても、開いている間は切り替わる
		}
		syncUrl();
	}

	function toggleFullscreen() {
		if (document.fullscreenElement) void document.exitFullscreen();
		else if (canFullscreen) void root.requestFullscreen().catch(() => {});
	}

	function wakeUi() {
		showUi = true;
		clearTimeout(hideTimer);
		hideTimer = setTimeout(() => (showUi = false), HIDE_DELAY);
	}

	// ---- 文字の大きさ。見えている前後のスライドだけを、見せる前に測る ----

	let fits: Record<number, Fit> = $state({});
	let resizeFrame = 0;

	// テンプレート・中身が変わったら測り直す
	$effect.pre(() => {
		void [theme, deck];
		fits = {};
	});

	$effect(() => {
		for (const i of [index, index + 1, index - 1]) {
			const element = slideElements[i];
			if (element && !fits[i]) fits[i] = untrack(() => measureFit(element));
		}
	});

	function refit() {
		cancelAnimationFrame(resizeFrame);
		resizeFrame = requestAnimationFrame(() => (fits = {}));
	}

	// ---- 操作 ----

	const KEYS: Record<string, () => void> = {
		ArrowRight: forward,
		ArrowDown: forward,
		PageDown: forward,
		' ': forward,
		Enter: forward,
		ArrowLeft: backward,
		ArrowUp: backward,
		PageUp: backward,
		Backspace: backward,
		Home: () => show(0),
		End: () => show(last),
		n: () => (showNotes = !showNotes),
		f: toggleFullscreen,
		t: () => setTheme(nextSlideTheme(theme))
	};

	function onkeydown(event: KeyboardEvent) {
		if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return;
		const target = event.target as Element;
		if (target.closest('select')) return;
		// ボタンやリンクにいるときの Space / Enter は、その操作を優先する
		if ((event.key === ' ' || event.key === 'Enter') && target.closest('button, a')) return;
		const action = KEYS[event.key.length === 1 ? event.key.toLowerCase() : event.key];
		if (!action) return;
		event.preventDefault();
		action();
	}

	/** スライドを押したら、左 1/3 で戻る、それ以外で進む（リンクや文字の選択は邪魔しない） */
	function onclick(event: MouseEvent) {
		const target = event.target as Element;
		if (event.button !== 0 || !target.closest('.deck') || target.closest('a, pre')) return;
		if (getSelection()?.toString()) return;
		if (event.clientX < innerWidth / 3) backward();
		else forward();
	}

	const SWIPE = 50;
	let touch: { x: number; y: number } | null = null;

	function ontouchstart(event: TouchEvent) {
		const { clientX: x, clientY: y } = event.touches[0];
		const onDeck = event.touches.length === 1 && (event.target as Element).closest('.deck');
		touch = onDeck ? { x, y } : null;
	}

	function ontouchend(event: TouchEvent) {
		if (!touch) return;
		const dx = event.changedTouches[0].clientX - touch.x;
		const dy = event.changedTouches[0].clientY - touch.y;
		touch = null;
		if (Math.abs(dx) < SWIPE || Math.abs(dx) < Math.abs(dy)) return;
		if (dx < 0) forward();
		else backward();
	}

	// ---- リンクカードの中身（URL だけの行）。取れなかったものは普通のリンクのまま ----

	async function loadCards() {
		const urls = cardUrls(parseSource(source));
		for (let i = 0; i < urls.length; i += CARDS_PER_REQUEST) {
			const res = await fetch('/api/cards', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ urls: urls.slice(i, i + CARDS_PER_REQUEST) })
			}).catch(() => null);
			if (!res?.ok) return;
			const found = ((await res.json()) as { cards: Record<string, LinkCard | null> }).cards;
			for (const [url, card] of Object.entries(found)) if (card) cards.set(url, card);
		}
	}

	onMount(() => {
		const opener = document.activeElement;
		dialog.showModal();
		deckElement.focus();
		canFullscreen = document.fullscreenEnabled;
		const frame = requestAnimationFrame(() => (ready = true));
		wakeUi();
		void loadCards();
		void document.fonts.ready.then(refit);

		return () => {
			cancelAnimationFrame(frame);
			cancelAnimationFrame(resizeFrame);
			clearTimeout(hideTimer);
			// ブラウザーの「戻る」で閉じたときも、開く前にいたところへ戻す
			if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
		};
	});
</script>

<svelte:window
	{onkeydown}
	{onclick}
	{ontouchstart}
	{ontouchend}
	onmousemove={wakeUi}
	onresize={refit}
/>

<dialog bind:this={dialog} {onclose} aria-label="{title}（スライド）">
	<div
		bind:this={root}
		class="slides"
		class:is-ready={ready}
		class:show-ui={showUi}
		data-slide-theme={theme}
	>
		<!-- 画像が読み込まれると中身の高さが変わるので、測り直す（load は伝わらないので capture で受ける） -->
		<div class="deck" bind:this={deckElement} tabindex="-1" onloadcapture={refit}>
			{#each deck as slide, i (i)}
				<section
					bind:this={slideElements[i]}
					class="slide layout-{slide.layout}"
					class:is-active={i === index}
					class:is-past={i < index}
					class:is-far={Math.abs(i - index) > 1}
					style:--fit={fits[i]?.fit ?? 1}
					inert={i !== index}
					aria-roledescription="スライド"
					aria-label="{i + 1} / {deck.length}"
				>
					<div class="slide-inner">
						{#if slide.layout === 'title'}
							<h1 class="heading anim" style="--i:1">{slide.heading}</h1>
							{#if updated}<p class="byline anim" style="--i:3">{updated}</p>{/if}
							<div class="profile anim" style="--i:4">
								<img class="profile-icon" src={SLIDE_PROFILE.icon} alt="" width="96" height="96" />
								<div>
									<p class="profile-name">{SLIDE_PROFILE.name}</p>
									<ul class="profile-links">
										{#each SLIDE_PROFILE.links as link (link.service)}
											{@const icon = PROFILE_ICONS[link.service]}
											<li>
												<a
													href={link.href}
													target="_blank"
													rel="noopener"
													aria-label="{icon.label}: {link.label}"
												>
													<svg viewBox={icon.viewBox} aria-hidden="true">
														<path fill="currentColor" d={icon.path} />
													</svg>
													<span>{link.label}</span>
												</a>
											</li>
										{/each}
									</ul>
								</div>
							</div>
						{:else}
							{#if slide.kicker}<p class="kicker anim" style="--i:0">{slide.kicker}</p>{/if}
							{#if slide.heading}<h2 class="heading anim" style="--i:0">{slide.heading}</h2>{/if}
							{#if slide.bodyHtml}
								<!-- eslint-disable-next-line svelte/no-at-html-tags -- markdown-it（html: false）で生成したもの -->
								<div class="body">{@html slide.bodyHtml}</div>
							{/if}
						{/if}
					</div>
				</section>
			{/each}
		</div>

		<div class="progress" aria-hidden="true">
			<span style:transform="scaleX({last > 0 ? index / last : 1})"></span>
		</div>

		{#if showNotes}
			<!-- eslint-disable svelte/no-at-html-tags -- markdown-it（html: false）で生成したもの -->
			<aside class="notes-panel" aria-label="スピーカーノート">
				{#if deck[index].notesHtml}
					{@html deck[index].notesHtml}
				{:else}
					<p>ノートはありません</p>
				{/if}
			</aside>
			<!-- eslint-enable svelte/no-at-html-tags -->
		{/if}

		<div class="controls" role="group" aria-label="スライドの操作">
			{#if fits[index]?.overflow}
				<span class="overflow-note">⚠ 収まっていません（--- で分けられます）</span>
			{/if}
			<button type="button" onclick={backward} disabled={index === 0} aria-label="前のスライド">
				←
			</button>
			<span class="counter" aria-live="polite">{index + 1} / {deck.length}</span>
			<button type="button" onclick={forward} disabled={index === last} aria-label="次のスライド">
				→
			</button>
			<select
				aria-label="テンプレート"
				value={theme}
				onchange={(e) => setTheme(parseSlideTheme(e.currentTarget.value) ?? theme)}
			>
				{#each SLIDE_THEMES as { name, label } (name)}<option value={name}>{label}</option>{/each}
			</select>
			<button type="button" onclick={() => (showNotes = !showNotes)} aria-pressed={showNotes}>
				ノート
			</button>
			{#if canFullscreen}
				<button type="button" onclick={toggleFullscreen}>全画面</button>
			{/if}
			<button type="button" onclick={() => dialog.close()}>閉じる</button>
		</div>
	</div>
</dialog>

<style>
	dialog {
		inline-size: 100%;
		block-size: 100%;
		max-inline-size: none;
		max-block-size: none;
		padding: 0;
		border: 0;
	}

	/* 裏のページをスクロールさせない */
	:global(html:has(dialog[open] > .slides)) {
		overflow: hidden;
	}
</style>
