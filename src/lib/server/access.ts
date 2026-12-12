import { createRemoteJWKSet, jwtVerify } from 'jose';

let jwks: ReturnType<typeof createRemoteJWKSet> | undefined;
let jwksTeam: string | undefined;

/**
 * Cloudflare Access が付けた JWT（Cf-Access-Jwt-Assertion）を検証する。
 * Access 側の設定ミスで編集ホストが素通しになっても、ここで止める（多層防御）。
 * 設定値が無いときは必ず false（fail closed）。
 */
export async function verifyAccess(
	request: Request,
	config: { teamDomain?: string; aud?: string | (string | undefined)[] }
): Promise<boolean> {
	const { teamDomain } = config;
	// 複数の Access アプリ（パスごと）のどれかが出した JWT なら通す。空の値は数えない
	const aud = [config.aud].flat().filter((a): a is string => Boolean(a));
	if (!teamDomain || aud.length === 0) return false;

	const token = request.headers.get('cf-access-jwt-assertion');
	if (!token) return false;

	if (!jwks || jwksTeam !== teamDomain) {
		jwks = createRemoteJWKSet(new URL(`https://${teamDomain}/cdn-cgi/access/certs`));
		jwksTeam = teamDomain;
	}
	try {
		await jwtVerify(token, jwks, { issuer: `https://${teamDomain}`, audience: aud });
		return true;
	} catch {
		return false;
	}
}
