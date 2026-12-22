/**
 * スライドの中身が枠からはみ出さないように、文字の大きさを決める（infixer.net のスライドと同じやり方）。
 *
 * - スライドの文字の大きさは、すべて `--fit`（既定 1）を掛けて決めている（slides.css）
 * - はみ出すスライドだけ、収まる最大の `--fit` を二分探索で探す（MIN_FIT まで）
 * - MIN_FIT でも収まらなければ overflow。本文に `---` を入れてスライドを分けてもらう
 *
 * 複製したスライドで測る（表示中のスライドのアニメーションを止めたり、やり直したりしないため）。
 */
const MIN_FIT = 0.6;
const PRECISION = 0.02;
const TOLERANCE = 1;

export type Fit = { fit: number; overflow: boolean };

/** 1 枚のスライドに収まる --fit を探す（slide 自体は書き換えない） */
export function measureFit(slide: HTMLElement): Fit {
	const clone = slide.cloneNode(true) as HTMLElement;
	clone.classList.add('is-active', 'is-measuring');
	clone.classList.remove('is-past', 'is-far');
	clone.inert = true;
	slide.insertAdjacentElement('afterend', clone);

	const inner = clone.querySelector<HTMLElement>('.slide-inner')!;
	const fitsAt = (fit: number) => {
		clone.style.setProperty('--fit', String(fit));
		return !overflows(inner);
	};
	try {
		if (fitsAt(1)) return { fit: 1, overflow: false };
		if (!fitsAt(MIN_FIT)) return { fit: MIN_FIT, overflow: true };
		let low = MIN_FIT;
		let high = 1;
		while (high - low > PRECISION) {
			const mid = (low + high) / 2;
			if (fitsAt(mid)) low = mid;
			else high = mid;
		}
		return { fit: Math.floor(low * 100) / 100, overflow: false };
	} finally {
		clone.remove();
	}
}

/** 中身が .slide-inner（の余白の内側）・.body・.block に収まっていなければ true */
function overflows(inner: HTMLElement): boolean {
	for (const container of [inner, ...inner.querySelectorAll<HTMLElement>('.body, .block')]) {
		const style = getComputedStyle(container);
		const box = container.getBoundingClientRect();
		const bottom = box.bottom - (container === inner ? Number.parseFloat(style.paddingBottom) : 0);
		const right = box.right - (container === inner ? Number.parseFloat(style.paddingRight) : 0);
		for (const child of container.children) {
			// 表紙の自己紹介は、余白にかかる位置に置いてある
			if (child.matches('.profile')) continue;
			const rect = child.getBoundingClientRect();
			if (rect.bottom > bottom + TOLERANCE || rect.right > right + TOLERANCE) return true;
		}
	}
	for (const el of inner.querySelectorAll<HTMLElement>('*')) {
		const style = getComputedStyle(el);
		if (style.overflowX === 'visible' && style.overflowY === 'visible') {
			// 折り返せない長い文字列で横にはみ出していないか
			const block = style.display !== 'none' && !style.display.startsWith('inline');
			if (block && el.scrollWidth - el.clientWidth > TOLERANCE) return true;
			continue;
		}
		// 行数を決めて切っているもの（リンクカードの説明）は、切れていてよい
		if (el.closest('.link-card')) continue;
		// スクロールや切り取りが起きるもの（コード・表）
		if (
			el.scrollHeight - el.clientHeight > TOLERANCE ||
			el.scrollWidth - el.clientWidth > TOLERANCE
		) {
			return true;
		}
	}
	return false;
}
