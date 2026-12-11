import { todayTitle } from '#lib/server/date.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = () => ({ today: todayTitle() });
