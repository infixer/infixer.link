import { OG_VERSION } from '../og/constants.ts';
import { titleKey } from '../title.ts';

/** R2 のキー（タイトルのキーで引く。大文字小文字・_ と空白の違いは同じ画像） */
export function ogObjectKey(title: string): string {
	return `og/${OG_VERSION}/${titleKey(title)}.png`;
}

export async function hasOg(bucket: R2Bucket, title: string): Promise<boolean> {
	return (await bucket.head(ogObjectKey(title))) !== null;
}
