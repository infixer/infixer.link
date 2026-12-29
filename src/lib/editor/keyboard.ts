/**
 * 画面の下に固定したものを、スマホのキーボードのすぐ上に出す（{@attach aboveKeyboard}）。
 * キーボードが出ても position: fixed の下端は動かず裏に隠れる（縮むのは visualViewport だけ）ので、
 * 隠れている高さを測って --keyboard-inset に入れる。
 * 付ける要素は position: fixed で、inset-block を 0 var(--keyboard-inset, 0px) にしておく
 */
export function aboveKeyboard(el: HTMLElement) {
	const viewport = window.visualViewport;
	if (!viewport) return;
	let inset = 0;

	function update() {
		// 固定した要素の範囲の高さは、要素そのものから求める。iOS では、innerHeight はツールバーやスクロールで、
		// getBoundingClientRect() の位置は見えている範囲で変わり、どちらも当てにならない
		const height = el.offsetHeight + inset;
		inset = Math.max(0, Math.round(height - viewport!.offsetTop - viewport!.height));
		el.style.setProperty('--keyboard-inset', `${inset}px`);
	}

	update();
	viewport.addEventListener('resize', update);
	viewport.addEventListener('scroll', update);
	return () => {
		viewport.removeEventListener('resize', update);
		viewport.removeEventListener('scroll', update);
	};
}
