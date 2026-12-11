import { env } from 'cloudflare:workers';
import { api } from '#lib/server/api.ts';
import type { RequestHandler } from './$types';

const handle: RequestHandler = ({ request }) => api.fetch(request, env);

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const DELETE = handle;
