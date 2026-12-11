<script lang="ts">
	import { goto } from '$app/navigation';
	import { normalizeTitle, titleToPath } from '../title.ts';

	let title = $state('');

	/** そのタイトルのページを開く（なければ空のページ。書きはじめたときに作られる） */
	function onsubmit(event: SubmitEvent) {
		event.preventDefault();
		const name = normalizeTitle(title);
		if (!name) return;
		title = '';
		void goto(titleToPath(name));
	}
</script>

<form class="card-like new" {onsubmit}>
	<label for="new-page-title">＋ 新しいページ</label>
	<input
		id="new-page-title"
		bind:value={title}
		type="text"
		placeholder="タイトルを入れて Enter"
		autocomplete="off"
		enterkeyhint="go"
	/>
	<p class="hint">同じ名前のページがあればそれを開きます</p>
</form>

<style>
	.new {
		border-style: dashed;
		box-shadow: none;
	}

	.new:focus-within {
		border-style: solid;
		border-color: var(--color-link);
	}

	label {
		font-weight: 700;
		color: var(--color-link);
		cursor: text;
	}

	input {
		inline-size: 100%;
		padding: var(--space-1) var(--space-2);
		font: inherit;
		font-size: var(--text-sm);
		color: inherit;
		background: var(--color-surface);
		border: 1px solid var(--color-border);
		border-radius: 4px;
	}

	.hint {
		margin-block-start: auto;
		font-size: var(--text-xs);
		color: var(--color-muted);
	}
</style>
