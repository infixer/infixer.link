/** OGP 画像の生成をメインスレッドから外す（描画に数百 ms かかり、入力が引っかかるため） */
import { generateOg } from './generate.ts';

type Result = { ok: boolean; error?: string };
type Scope = {
	addEventListener(
		type: 'message',
		listener: (event: MessageEvent<{ title: string }>) => void
	): void;
	postMessage(message: Result): void;
};
const scope = globalThis as unknown as Scope;

function reply(result: Result) {
	// oxlint-disable-next-line unicorn/require-post-message-target-origin -- Worker の postMessage に targetOrigin はない
	scope.postMessage(result);
}

scope.addEventListener('message', async (event) => {
	try {
		await generateOg(event.data.title);
		reply({ ok: true });
	} catch (error) {
		reply({ ok: false, error: String(error) });
	}
});
