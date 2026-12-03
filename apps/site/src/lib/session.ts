import { SignJWT } from 'jose/jwt/sign';
import { jwtVerify } from 'jose/jwt/verify';

export const cookieName = 'yunyue-studio-session';
export const maxAge = 60 * 60 * 12;
const issuer = 'yunyue-studio';
const audience = 'yunyue-admin';

function signingKey() {
  const value = process.env.SESSION_SECRET;
  if (!value || new TextEncoder().encode(value).length < 32)
    throw new Error('请先运行 npm run setup 配置会话密钥');
  return new TextEncoder().encode(value);
}

export async function signSession(id: string, version: number) {
  return new SignJWT({ version })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(id)
    .setIssuer(issuer)
    .setAudience(audience)
    .setIssuedAt()
    .setExpirationTime(`${maxAge}s`)
    .sign(signingKey());
}

export async function readSessionToken(token?: string) {
  if (!token) return null;
  const key = signingKey();
  try {
    const { payload } = await jwtVerify(token, key, { algorithms: ['HS256'], issuer, audience });
    if (!payload.sub || !Number.isInteger(payload.version)) return null;
    return { id: payload.sub, version: payload.version as number };
  } catch {
    return null;
  }
}
