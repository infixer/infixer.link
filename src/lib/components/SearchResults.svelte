<script lang="ts">
	import { isoDate } from '../calendar.ts';
	import type { SearchResult } from '../cards.ts';
	import { splitByWords } from '../highlight.ts';
	import { titleToPath } from '../title.ts';
	import ArrowIcon from './ArrowIcon.svelte';

	type Props = {
		q: string;
		words: string[];
		results: SearchResult[];
		exact: boolean;
		/** 編集側なら、同じ名前のページがないときに「作る」を出す */
		editable?: boolean;
	};
	let { q, words, results, exact, editable = false }: Props = $props();
</script>

{#if q}
	<header class="page-header">
		<h1>「{q}」の検索結果</h1>
		<span class="count">{results.length}{results.length >= 100 ? '+' : ''} 件</span>
	</header>
	{#if editable && !exact}
		<p>
			<a href={titleToPath(q)}>「{q}」というページを新しく作る<ArrowIcon direction="right" /></a>
		</p>
	{/if}
	<ol class="results">
		{#each results as r (r.title)}
			<li>
				<a href={titleToPath(r.title)} class="title">
					{#each splitByWords(r.title, words) as part, i (i)}
						{#if part.hit}<mark>{part.text}</mark>{:else}{part.text}{/if}
					{/each}
				</a>
				{#if r.snippet}
					<p class="snippet">
						{#each splitByWords(r.snippet, words) as part, i (i)}
							{#if part.hit}<mark>{part.text}</mark>{:else}{part.text}{/if}
						{/each}
					</p>
				{/if}
				<time datetime={isoDate(r.date)}>{r.date}</time>
			</li>
		{:else}
			<li class="empty">見つかりませんでした。</li>
		{/each}
	</ol>
{:else}
	<h1>検索</h1>
	<p class="empty">
		上の検索窓にキーワードを入れてください。空白で区切るとすべてを含むページを探します。
	</p>
{/if}

<style>
	.count {
		font-size: var(--text-sm);
		color: var(--color-muted);
	}

	.results {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.results li {
		display: grid;
		gap: var(--space-1);
		padding-block: var(--space-3);
		border-block-end: 1px solid var(--color-border);
	}

	.title {
		font-weight: 700;
		overflow-wrap: anywhere;
	}

	.snippet {
		font-size: var(--text-sm);
		color: var(--color-muted);
		overflow-wrap: anywhere;
	}

	time {
		font-size: var(--text-xs);
		color: var(--color-muted);
	}

	mark {
		color: inherit;
		background: var(--color-mark);
		border-radius: 2px;
	}

	.empty {
		color: var(--color-muted);
	}
</style>
