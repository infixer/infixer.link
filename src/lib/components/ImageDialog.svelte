<script lang="ts">
	/**
	 * 本文の画像を大きく見せるダイアログ（編集側）。
	 * 公開側には JS がないので、同じ形の HTML を lib/markup/syntax.ts が書き出す。見た目は app.css の .image-dialog
	 */
	type Image = { src: string; alt: string };
	/** onedit：画像の行を編集する（画像のクリックで開くので、記法を直す入口をここに置く） */
	let { onedit }: { onedit: () => void } = $props();

	let dialog: HTMLDialogElement;
	let closeButton: HTMLButtonElement;
	let image: Image | null = $state.raw(null);

	export function open(next: Image) {
		image = next;
		dialog.showModal();
		// 何もしないと先頭の「行を編集」に当たる。公開側と同じく「閉じる」から始める
		closeButton.focus();
	}

	function edit() {
		// 先に閉じる（閉じるとフォーカスが元の場所へ戻るので、そのあとで行に置く）
		dialog.close();
		onedit();
	}
</script>

<dialog
	bind:this={dialog}
	class="image-dialog"
	aria-label={image?.alt || '画像'}
	onclose={() => (image = null)}
>
	<div class="image-dialog-actions">
		<button type="button" onclick={edit}>行を編集</button>
		<button
			bind:this={closeButton}
			type="button"
			class="image-dialog-close"
			onclick={() => dialog.close()}
		>
			閉じる
		</button>
	</div>
	{#if image}<img src={image.src} alt={image.alt} referrerpolicy="no-referrer" />{/if}
</dialog>
