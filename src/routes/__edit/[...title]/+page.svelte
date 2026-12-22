<script lang="ts">
	import { browser } from '$app/env';
	import { afterNavigate, goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import DailyNav from '#lib/components/DailyNav.svelte';
	import Editor from '#lib/components/Editor.svelte';
	import OnThisDay from '#lib/components/OnThisDay.svelte';
	import RelatedLinks from '#lib/components/RelatedLinks.svelte';
	import TitleField from '#lib/components/TitleField.svelte';
	import { isoDate } from '#lib/calendar.ts';
	import { SITE_NAME } from '#lib/config.ts';
	import { anchorKey, titleKey, titleProblem, titleToPath } from '#lib/title.ts';
	import type SlideModeType from '#lib/components/SlideMode.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let editor: Editor | undefined = $state();

	/*
	 * ページを移ったらエディタを作り直す。ただし自分で名前を変えたときは作り直さない
	 * （カーソル・取り消しの履歴・打ちかけの内容をそのまま残す）
	 */
	let editorKey = $state(0);
	let shownKey = titleKey(initialTitle());
	let renamedTo: string | null = null;

	function initialTitle() {
		return data.title;
	}

	$effect.pre(() => {
		const key = titleKey(data.title);
		if (key === shownKey) return;
		shownKey = key;
		if (key === renamedTo) {
			renamedTo = null;
			return;
		}
		editorKey++;
	});

	const RENAME_ERRORS: Record<string, string> = {
		exists: 'その名前のページがもうあります',
		conflict: 'ほかの場所で更新されたので変えられませんでした。もう一度試してください'
	};

	async function rename(input: string): Promise<string | null> {
		const problem = titleProblem(input);
		if (problem) return problem;
		const from = data.title;
		if (!(await editor?.flushNow())) return '本文を保存できていないので、名前を変えられません';

		const res = await fetch('/api/rename', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ from, to: input })
		}).catch(() => null);
		if (!res) return '名前を変えられませんでした（通信エラー）';
		const result = (await res.json().catch(() => ({}))) as { title?: string; error?: string };
		if (!res.ok || !result.title) {
			return RENAME_ERRORS[result.error ?? ''] ?? result.error ?? '名前を変えられませんでした';
		}

		const fromKey = titleKey(from);
		const toKey = titleKey(result.title);
		editor?.renamed(result.title, fromKey);
		if (toKey !== fromKey) renamedTo = toKey;
		// 履歴を置き換え、スクロールとフォーカスはそのまま（本文を書いている途中でも邪魔しない）
		await goto(titleToPath(result.title), { replace: true, reset: false });
		return null;
	}

	// ---- スライドモード（ヘッダーの「スライド」から ?slide で開く。開いたときに初めて読み込む） ----

	const slideOpen = $derived(page.url.searchParams.has('slide'));
	let SlideMode: typeof SlideModeType | null = $state.raw(null);
	/** このページから開いたか（閉じるときに履歴を戻せばよいか） */
	let openedHere = false;

	$effect(() => {
		if (slideOpen && !SlideMode) {
			void import('#lib/components/SlideMode.svelte').then((m) => (SlideMode = m.default));
		}
	});

	afterNavigate(({ from, to }) => {
		if (!from || !to || from.url.searchParams.has('slide')) return;
		openedHere = to.url.searchParams.has('slide') && from.url.pathname === to.url.pathname;
	});

	function closeSlides() {
		if (openedHere) history.back();
		else void goto(page.url.pathname, { replace: true, reset: false });
	}
</script>

<svelte:head>
	<title>✎ {data.title} - {SITE_NAME}</title>
</svelte:head>

<div class="container">
	<article>
		<header class="page-header">
			<TitleField
				title={data.title}
				editable={!data.daily}
				onrename={rename}
				ondone={() => editor?.focus()}
			/>
			{#if data.updated}<time datetime={isoDate(data.updated)}>{data.updated}</time>{/if}
		</header>

		{#if data.daily}
			<DailyNav
				prev={data.daily.prevDay}
				next={data.daily.nextDay}
				calendar={data.daily.calendar}
			/>
		{/if}

		{#key editorKey}
			<Editor
				bind:this={editor}
				title={data.title}
				body={data.body}
				rev={data.rev}
				reachable={data.reachable}
				autofocus={!data.exists || data.daily ? 'end' : false}
				reveal={browser ? anchorKey(page.url.hash) : null}
				onlinkschange={invalidateAll}
			/>
		{/key}
	</article>

	{#if slideOpen && SlideMode && editor}
		<SlideMode
			title={data.title}
			source={editor.source()}
			updated={data.updated}
			publicUrl={page.url.origin.replace('//edit.', '//') + page.url.pathname}
			onclose={closeSlides}
		/>
	{/if}

	{#if data.daily}<OnThisDay days={data.daily.past} />{/if}
	<RelatedLinks title={data.title} backlinks={data.backlinks} twoHop={data.twoHop} />
</div>
