import { randomBytes, randomUUID } from 'node:crypto';
import fs from 'node:fs';

function signingKey() {
  const path = '/run/margin/signing.key';
  let key = process.env.JWT_SIGNING_KEY;
  if (!key) {
    if (!fs.existsSync(path)) {
      const temp = path + '.' + randomUUID();
      fs.writeFileSync(temp, randomBytes(48).toString('hex'), { flag: 'wx', mode: 0o600 });
      try {
        fs.linkSync(temp, path);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      } finally {
        fs.unlinkSync(temp);
      }
    }
    key = fs.readFileSync(path, 'utf8').trim();
  }
  if (key.length < 48) throw Error('Signing key is too short');
  return key;
}
export { signingKey };
