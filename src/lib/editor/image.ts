/**
 * 貼り付けた画像を送る前に、ブラウザで縮めて WebP にする（Cosense から移した画像と同じ：長い辺 1600px・画質 0.8）。
 * 位置情報などの EXIF もここで落ちる。GIF は動きを残すためそのまま送る。
 */

const MAX_SIDE = 1600;
const QUALITY = 0.8;
const MAX_GIF_BYTES = 10_000_000;

export type PreparedImage = { blob: Blob; ext: 'webp' | 'jpg' | 'png' | 'gif' };

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
	return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

export async function prepareImage(file: File): Promise<PreparedImage> {
	if (file.type === 'image/gif') {
		if (file.size > MAX_GIF_BYTES) throw new Error('GIF は 10MB までです');
		return { blob: file, ext: 'gif' };
	}
	if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') {
		throw new Error('この種類の画像は貼れません');
	}
	// ブラウザが開けない形式（Android の HEIC など）はここで失敗する
	const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => {
		throw new Error('この画像は開けませんでした');
	});
	const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
	const canvas = document.createElement('canvas');
	canvas.width = Math.max(1, Math.round(bitmap.width * scale));
	canvas.height = Math.max(1, Math.round(bitmap.height * scale));
	canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
	bitmap.close();

	const webp = await toBlob(canvas, 'image/webp', QUALITY);
	if (webp?.type === 'image/webp') return { blob: webp, ext: 'webp' };
	// WebP を書き出せないブラウザでは、透明を使う PNG はそのまま PNG、ほかは JPEG
	const png = file.type === 'image/png';
	const blob = await toBlob(canvas, png ? 'image/png' : 'image/jpeg', 0.85);
	if (!blob) throw new Error('画像を変換できませんでした');
	return { blob, ext: png ? 'png' : 'jpg' };
}

/** 中身のハッシュで名前を付ける（同じ画像は同じ URL になる） */
export async function contentName(image: PreparedImage): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', await image.blob.arrayBuffer());
	const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
	return `${hex.slice(0, 32)}.${image.ext}`;
}
