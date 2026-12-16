import type { createClient } from 'redis';
export type Cache = ReturnType<typeof createClient>;
export type User = { id: number; name: string; email: string };
import { Pool } from 'pg';
import { randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
function derive(password: string, salt: string, size: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, size, (error, hash) => (error ? reject(error) : resolve(hash)));
  });
}
import jwt from 'jsonwebtoken';

class SessionService {
  private readonly db = new Pool();
  constructor(
    private readonly redis: Cache,
    private readonly secret: string,
  ) {}
  async issue(account: User) {
    const sid = randomUUID();
    await this.redis.set('session:' + sid, String(account.id), { EX: 604800 });
    const tokens = [];
    for (const [kind, path, ttl] of [
      ['access', '/', 900],
      ['refresh', '/auth', 604800],
    ] as const) {
      const token = jwt.sign({ sid, sub: String(account.id) }, this.secret, {
        issuer: 'margin',
        audience: kind,
        expiresIn: ttl,
      });
      tokens.push({ kind, path, ttl, token });
    }
    return tokens;
  }
  async resolve(token: string | undefined, kind = 'access', consume = false): Promise<User | null> {
    if (!token) return null;
    let claims;
    try {
      claims = jwt.verify(token, this.secret, {
        issuer: 'margin',
        audience: kind,
        algorithms: ['HS256'],
      });
      if (typeof claims === 'string' || !claims.sid || !claims.sub) return null;
    } catch {
      return null;
    }
    const key = 'session:' + claims.sid;
    if ((consume ? await this.redis.getDel(key) : await this.redis.get(key)) !== claims.sub)
      return null;
    return (
      await this.db.query<User>('SELECT id,name,email FROM accounts WHERE id=$1', [claims.sub])
    ).rows[0];
  }
  async authenticate(action: string, data: Record<string, unknown>): Promise<User | null> {
    const { password, name } = data;
    const email = String(data.email || '')
      .trim()
      .toLowerCase();
    if (
      typeof password !== 'string' ||
      password.length < 12 ||
      password.length > 128 ||
      !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ||
      email.length > 254
    ) {
      throw new TypeError('Invalid account details');
    }
    if (action === 'register') {
      if (typeof name !== 'string' || !/^[A-Za-z0-9]{1,64}$/.test(name))
        throw new TypeError('Invalid account details');
      const salt = randomBytes(16).toString('hex');
      const hash = salt + ':' + (await derive(password, salt, 64)).toString('hex');
      const user = (
        await this.db.query<User>(
          'INSERT INTO accounts(name,email,password_hash) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id,name,email',
          [name, email, hash],
        )
      ).rows[0];
      if (!user) throw new AccountConflict();
      return user;
    }
    if (action !== 'login') throw new TypeError('Invalid action');
    const user = (
      await this.db.query<User & { password_hash: string }>(
        'SELECT * FROM accounts WHERE email=$1',
        [email],
      )
    ).rows[0];
    const [salt, hash] = (user?.password_hash || 'unused:').split(':');
    const attempt = await derive(password, salt, 64);
    if (!user || !timingSafeEqual(attempt, Buffer.from(hash, 'hex'))) return null;
    return { id: user.id, name: user.name, email: user.email };
  }
}
class AccountConflict extends Error {}
export { SessionService, AccountConflict };
