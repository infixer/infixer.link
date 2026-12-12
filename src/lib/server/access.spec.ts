import { describe, expect, it } from 'vitest';
import { verifyAccess } from './access.ts';

const request = new Request('https://edit.example.com/api/sync/pages', {
	headers: { 'cf-access-jwt-assertion': 'x.y.z' }
});

describe('verifyAccess', () => {
	it('aud が 1 つもなければ通さない（空の値は数えない）', async () => {
		expect(
			await verifyAccess(request, { teamDomain: 'team.example.com', aud: [undefined, ''] })
		).toBe(false);
		expect(await verifyAccess(request, { teamDomain: 'team.example.com', aud: '' })).toBe(false);
	});

	it('JWT が無ければ通さない', async () => {
		const bare = new Request('https://edit.example.com/api/sync/pages');
		expect(await verifyAccess(bare, { teamDomain: 'team.example.com', aud: ['a', 'b'] })).toBe(
			false
		);
	});
});
