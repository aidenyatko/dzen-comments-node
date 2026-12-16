import type { CommentInput } from './types';
import { SaxesParser } from 'saxes';
import sharp from 'sharp';
import validator from 'validator';
function check(ok: unknown): asserts ok {
  if (!ok) throw Error('Invalid input');
}
function link(url: unknown) {
  return typeof url === 'string' && /^https?:\/\/[^\s\\]+$/i.test(url) && new URL(url).hostname;
}
class CommentPolicy {
  validate({ name, email, home = '', body }: CommentInput) {
    check(typeof name === 'string' && /^[a-zA-Z0-9]{1,64}$/.test(name));
    check(typeof email === 'string' && validator.isEmail(email) && email.length <= 254);
    check(home === '' || (link(home) && home.length <= 500));
    check(typeof body === 'string' && body.length <= 5000 && !/<[!?]|<[^>]*\/>/.test(body));
    let anchor = false,
      content = '';
    const parser = new SaxesParser({ fragment: true });
    parser.on('opentag', ({ name, attributes: a }) => {
      if (name === 'a') {
        check(
          !anchor && link(a.href) && Object.keys(a).every((k) => ['href', 'title'].includes(k)),
        );
        anchor = true;
      } else check(['strong', 'code', 'i'].includes(name) && !Object.keys(a).length);
    });
    parser.on('closetag', (tag) => {
      if (tag.name === 'a') anchor = false;
    });
    parser.on('text', (s) => (content += s));
    parser.write(body).close();
    check(content.trim());
  }
}
class AttachmentService {
  async decode(value = '') {
    if (!value) return '';
    const match = /^data:(text\/plain|image\/(?:png|jpeg|gif));base64,([A-Za-z0-9+/]+=*)$/.exec(
      value,
    );
    check(match);
    const [, type, data] = match;
    const buffer = Buffer.from(data, 'base64');
    if (type === 'text/plain') {
      check(buffer.length <= 102400 && !buffer.includes(0));
      new TextDecoder('utf8', { fatal: true }).decode(buffer);
      return value;
    }
    const image = sharp(buffer, { limitInputPixels: 20000000 });
    check(type === 'image/' + (await image.metadata()).format);
    return (
      'data:image/png;base64,' +
      (
        await image
          .rotate()
          .resize(320, 240, { fit: 'inside', withoutEnlargement: true })
          .png()
          .toBuffer()
      ).toString('base64')
    );
  }
}
export { check, CommentPolicy, AttachmentService };
