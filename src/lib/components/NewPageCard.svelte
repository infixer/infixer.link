<script lang="ts">
	import { enhance } from '$app/forms';
</script>

<!-- タイトルなしで新しいページを開く。名前はページの上で後から付けられる -->
<form method="POST" action="/?/new" use:enhance>
	<button type="submit" class="card-like new">
		<span class="label">＋ 新しいページ</span>
		<span class="hint">押すとすぐ書きはじめられます。タイトルはあとから</span>
	</button>
</form>

<style>
	form {
		display: contents;
	}

	.new {
		inline-size: 100%;
		font: inherit;
		color: inherit;
		text-align: start;
		cursor: pointer;
		background: transparent;
		border-style: dashed;
		box-shadow: none;
	}

	.new:hover,
	.new:focus-visible {
		border-style: solid;
		border-color: var(--color-link);
	}

	.label {
		font-weight: 700;
		color: var(--color-link);
	}

	.hint {
		margin-block-start: auto;
		font-size: var(--text-xs);
		color: var(--color-muted);
	}
</style>
