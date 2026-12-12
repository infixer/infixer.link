export const SITE_NAME = 'infixer.link';

/** 日付ページの「今日」を決めるタイムゾーン */
export const TIME_ZONE = 'Asia/Tokyo';

/** X（Twitter）のアカウント（twitter:site） */
export const TWITTER_SITE = '@ryo__kts';

/**
 * 外のサイトから OGP や X のポストを取るときの User-Agent。
 * Workers の fetch は User-Agent を付けないので、明示しないと断るサイトがある（X の syndication は 400 を返す）
 */
export const CARD_USER_AGENT = 'Mozilla/5.0 (compatible; infixer.link/1.0; +https://infixer.link)';
