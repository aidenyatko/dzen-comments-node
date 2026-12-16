import React, { useState, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';

let renewing;
async function api(path, data, signal, retry = true) {
  const result = await fetch(path, {
    signal,
    ...(data && {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(data.publicationKey ? { 'Idempotency-Key': data.publicationKey } : {}),
        ...(data.token ? { Authorization: 'Bearer ' + data.token } : {}),
      },
      body: JSON.stringify({ ...data, token: undefined, publicationKey: undefined }),
    }),
  });
  const json = await result.json();
  if (result.status === 401 && retry && (path === '/auth/me' || json.code === 'session_expired')) {
    renewing ??= api('/auth/refresh', {}, null, false).finally(() => {
      renewing = null;
    });
    await renewing;
    return api(path, data, signal, false);
  }
  if (!result.ok) throw Error(json.error || 'Request failed');
  return json;
}

function message(body) {
  const doc = new DOMParser().parseFromString('<root>' + body + '</root>', 'application/xml');
  if (doc.querySelector('parsererror')) throw Error('Close all tags and escape & as &amp;');
  function render(node, key) {
    if (node.nodeType === 3) return node.textContent;
    const tag = node.nodeName;
    const props = { key };
    const attributes = Array.from(node.attributes || [], (a) => a.name);
    if (
      tag === 'a'
        ? node.parentElement?.closest('a') ||
          attributes.some((name) => !['href', 'title'].includes(name))
        : attributes.length
    )
      throw Error('Unsupported markup');
    if (tag === 'a' && /^https?:\/\//i.test(node.getAttribute('href'))) {
      Object.assign(props, {
        href: node.getAttribute('href'),
        title: node.getAttribute('title'),
        target: '_blank',
        rel: 'noreferrer nofollow',
      });
    } else if (!['strong', 'i', 'code'].includes(tag)) throw Error('Unsupported markup');
    return React.createElement(tag, props, Array.from(node.childNodes, render));
  }
  return Array.from(doc.documentElement.childNodes, render);
}

function read(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(Error('Cannot open this file'));
    reader.readAsDataURL(file);
  });
}

function Account({ user, setUser }) {
  const [view, open] = useState('');
  const [error, fail] = useState('');
  const [busy, wait] = useState(false);
  async function action(mode, body) {
    fail('');
    wait(true);
    try {
      const result = await api('/auth/' + mode, body);
      setUser(mode === 'logout' ? null : result);
      open('');
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="account">
      {user ? (
        <>
          <strong>{user.name}</strong>
          <button onClick={() => action('logout', {})}>Sign out</button>
        </>
      ) : (
        <button
          onClick={() => {
            fail('');
            open(view ? '' : 'login');
          }}
        >
          {view ? 'Close' : 'Sign in'}
        </button>
      )}
      {view && (
        <form
          className="session"
          onSubmit={(e) => {
            e.preventDefault();
            action(view, Object.fromEntries(new FormData(e.currentTarget)));
          }}
        >
          <h2>{view === 'login' ? 'Sign in' : 'Create account'}</h2>
          {view === 'register' && (
            <label>
              User name
              <input name="name" required pattern="[A-Za-z0-9]+" maxLength="64" />
            </label>
          )}
          <label>
            Email
            <input type="email" name="email" autoComplete="username" required maxLength="254" />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              required
              minLength="12"
              maxLength="128"
              autoComplete={view === 'login' ? 'current-password' : 'new-password'}
            />
          </label>
          <small>12–128 characters. Comment emails are public.</small>
          {error && <p role="alert">{error}</p>}
          <div className="row">
            <button
              type="button"
              onClick={() => {
                fail('');
                open(view === 'login' ? 'register' : 'login');
              }}
            >
              {view === 'login' ? 'Create account' : 'Sign in'}
            </button>
            <button className="primary" disabled={busy}>
              Continue
            </button>
          </div>
        </form>
      )}
      {user && error && <p role="alert">{error}</p>}
    </div>
  );
}

function Composer({ target, cancel, done, user }) {
  const [captcha, setCaptcha] = useState({});
  const [error, fail] = useState('');
  const [preview, show] = useState(null);
  const [busy, setBusy] = useState(false);
  const publication = useRef(null);
  const editor = useRef();
  const form = useRef();
  async function refresh() {
    if (!form.current) return;
    form.current.elements.code.value = '';
    try {
      setCaptcha(await api('/captcha'));
    } catch {
      fail('Could not load CAPTCHA');
    }
  }
  useEffect(() => {
    refresh();
  }, []);
  useEffect(() => {
    if (target) editor.current.focus();
  }, [target]);
  function wrap(tag) {
    const el = editor.current;
    const start = el.selectionStart;
    const text = el.value.slice(start, el.selectionEnd) || 'text';
    const open = tag === 'a' ? '<a href="https://example.org" title="">' : '<' + tag + '>';
    el.setRangeText(open + text + '</' + tag + '>');
    el.focus();
    el.setSelectionRange(start + open.length, start + open.length + text.length);
    show(null);
  }
  async function submit(e) {
    e.preventDefault();
    const el = form.current;
    const draft = e.nativeEvent.submitter.value === 'preview';
    const { file, ...data } = Object.fromEntries(new FormData(el));
    fail('');
    setBusy(true);
    try {
      message(data.body);
      if (file.size) {
        const allowed = {
          'image/jpeg': /\.jpe?g$/i,
          'image/png': /\.png$/i,
          'image/gif': /\.gif$/i,
          'text/plain': /\.txt$/i,
        };
        if (
          !allowed[file.type]?.test(file.name) ||
          file.size > (file.type === 'text/plain' ? 102400 : 5242880)
        )
          throw Error('Use PNG, GIF or JPG up to 5 MB or TXT up to 100 KB');
        data.attachment = await read(file);
      }
      if (draft) {
        await api('/preview', data);
        if (el.elements.body.value === data.body && el.elements.name.value === data.name)
          show(data);
      } else {
        if (!/^[a-z0-9]{5}$/i.test(data.code)) throw Error('Enter the five CAPTCHA characters');
        const signature = JSON.stringify([
          data.name,
          data.email,
          data.home,
          data.body,
          data.attachment,
          target?.id,
        ]);
        if (publication.current?.signature !== signature)
          publication.current = { signature, key: crypto.randomUUID() };
        await api('/comments', {
          ...data,
          publicationKey: publication.current.key,
          id: captcha.id,
          token: captcha.token,
          member: Boolean(user),
          parent: target?.id ?? null,
        });
        publication.current = null;
        el.elements.body.value = '';
        el.elements.file.value = '';
        show(null);
        done();
      }
    } catch (err) {
      fail(err.message);
    } finally {
      setBusy(false);
      if (!draft) refresh();
    }
  }
  return (
    <form
      ref={form}
      onSubmit={submit}
      onChange={(event) => {
        if (['name', 'body'].includes(event.target.name)) show(null);
      }}
    >
      <h2>{target ? 'Reply to ' + target.name : 'Join the discussion'}</h2>
      {target && (
        <button type="button" onClick={cancel}>
          Cancel reply ×
        </button>
      )}
      <label>
        User name
        <input
          required
          pattern="[A-Za-z0-9]+"
          maxLength="64"
          placeholder="Your name"
          name="name"
          defaultValue={user?.name}
          readOnly={!!user}
        />
      </label>
      <label>
        Email <small>Public on comments</small>
        <input
          required
          type="email"
          name="email"
          defaultValue={user?.email}
          readOnly={!!user}
          maxLength="254"
          placeholder="you@example.com"
        />
      </label>
      <label>
        Home page <small>Optional</small>
        <input
          type="url"
          pattern="https?://.+"
          name="home"
          maxLength="500"
          placeholder="https://"
        />
      </label>
      <label htmlFor="body">Comment</label>
      <div className="tools">
        {['strong', 'i', 'code', 'a'].map((tag, i) => (
          <button type="button" key={tag} onClick={() => wrap(tag)}>
            {['Bold', 'Italic', 'Code', 'Link'][i]}
          </button>
        ))}
      </div>
      <textarea
        id="body"
        name="body"
        required
        ref={editor}
        maxLength="5000"
        placeholder="Write a comment…"
      />
      <input type="file" name="file" aria-label="Attachment" accept=".txt,.gif,.jpg,.jpeg,.png" />
      <label>Verification code</label>
      <div className="row">
        <button className="captcha" type="button" onClick={refresh} title="Refresh code">
          <img src={captcha.image} alt="CAPTCHA" />
        </button>
        <input
          name="code"
          aria-label="Verification code"
          placeholder="5 characters"
          autoComplete="off"
          maxLength="5"
        />
      </div>
      {error && <p role="alert">{error}</p>}
      {preview && (
        <article>
          <small>Preview · {preview.name}</small>
          <p>{message(preview.body)}</p>
        </article>
      )}
      <div className="row">
        <button disabled={busy} value="preview">
          Preview
        </button>
        <button className="primary" disabled={busy} value="post">
          {target ? 'Post reply' : 'Post comment'} ↗
        </button>
      </div>
    </form>
  );
}

function Thread({ row, depth = 0, parent, open, reply, events, flat = false }) {
  const [visible, show] = useState(false);
  const [available, mark] = useState(row.hasReplies);
  const [items, setItems] = useState([]);
  const [next, advance] = useState(null);
  const [error, fail] = useState('');
  const [busy, wait] = useState(false);
  const [revision, invalidate] = useState(0);
  const request = useRef(null);
  useEffect(() => {
    const notify = (event) => {
      mark(true);
      if (event.detail?.local) show(true);
      invalidate((n) => n + 1);
    };
    events.addEventListener(String(row.id), notify);
    const reconnect = () => invalidate((n) => n + 1);
    events.addEventListener('reconnect', reconnect);
    return () => {
      events.removeEventListener(String(row.id), notify);
      events.removeEventListener('reconnect', reconnect);
    };
  }, [row.id, events]);
  async function load(cursor = null) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    wait(true);
    fail('');
    try {
      const data = await api(
        '/replies/' + row.id + (cursor ? '?before=' + cursor : ''),
        null,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (!cursor && items.length && data.rows.some((item) => item.id === items[0].id)) {
        const ids = new Set(data.rows.map((row) => row.id));
        setItems([...data.rows, ...items.filter((item) => !ids.has(item.id))]);
      } else {
        setItems((old) => (cursor ? [...old, ...data.rows] : data.rows));
        advance(data.next);
      }
    } catch (e) {
      if (!controller.signal.aborted) fail(e.message);
    } finally {
      if (!controller.signal.aborted) wait(false);
    }
  }
  useEffect(() => {
    if (visible) load();
    return () => request.current?.abort();
  }, [visible, revision, row.id]);
  return (
    <>
      <tr>
        <td colSpan="3">
          <article
            id={'post-' + row.id}
            tabIndex={-1}
            style={{ marginLeft: Math.min(depth, 5) * 16 }}
            className={depth ? 'reply' : ''}
          >
            <div className="by">
              <b>{row.name[0].toUpperCase()}</b>
              {row.home ? (
                <a href={row.home} rel="noreferrer" target="_blank">
                  {row.name}
                </a>
              ) : (
                <strong>{row.name}</strong>
              )}
              <small>{row.email}</small>
              <time>{new Date(row.created).toLocaleString()}</time>
            </div>
            {parent && (
              <a className="parent" href={'#post-' + parent.id}>
                ↑ In reply to {parent.name} · #{parent.id}
              </a>
            )}
            <p>{message(row.body)}</p>
            {!flat && (available || row.hasReplies) && (
              <button aria-expanded={visible} onClick={() => show(!visible)}>
                {visible ? 'Hide replies' : 'Show replies'}
              </button>
            )}
            <button
              onClick={() => {
                reply(row);
                document.querySelector('main>form').scrollIntoView({ block: 'nearest' });
              }}
            >
              ↩ Reply
            </button>
            {row.file && <button onClick={() => open(row.id)}>View attachment</button>}
          </article>
        </td>
      </tr>
      {visible &&
        items.map((child) => (
          <Thread
            key={child.id}
            row={child}
            parent={row}
            depth={depth + 1}
            open={open}
            reply={reply}
            events={events}
          />
        ))}
      {visible && (busy || error || next) && (
        <tr>
          <td colSpan="3">
            {error && <p role="alert">{error}</p>}
            <button disabled={busy} onClick={() => load(next)}>
              {busy ? 'Loading…' : error ? 'Retry' : 'Load more replies'}
            </button>
          </td>
        </tr>
      )}
    </>
  );
}

function App() {
  const [events] = useState(() => new EventTarget());
  const [user, setUser] = useState(null);
  useEffect(() => {
    api('/auth/me')
      .then(setUser)
      .catch(() => setUser(null));
  }, []);
  const [search, find] = useState('');
  const [sort, order] = useState('created');
  const [direction, flip] = useState('desc');
  const [page, go] = useState(1);
  const [version, reload] = useState(0);
  const [result, set] = useState({ rows: [], count: 0 });
  const [target, reply] = useState(null);
  const [file, view] = useState('');
  const [live, status] = useState(false);
  const [error, fail] = useState('');
  const modal = useRef();
  const update = () => reload((n) => n + 1);
  useEffect(() => {
    const controller = new AbortController();
    const url = search
      ? '/search?' + new URLSearchParams({ q: search, page })
      : '/comments?' + new URLSearchParams({ page, sort, direction });
    api(url, null, controller.signal)
      .then((data) => {
        set(data);
        fail('');
      })
      .catch((e) => {
        if (e.name !== 'AbortError') fail('Unable to load comments');
      });
    return () => controller.abort();
  }, [page, sort, direction, version, search]);
  const connection = useRef(null);
  const subscription = useRef('');
  useEffect(() => {
    const roots = search ? [] : result.rows.map((row) => row.id);
    subscription.current = JSON.stringify({ roots, listing: !search });
    if (connection.current?.readyState === 1) connection.current.send(subscription.current);
  }, [result, search]);
  useEffect(() => {
    let disposed = false,
      timer,
      flush,
      reconnected = false;
    function connect() {
      const socket = new WebSocket(location.origin.replace(/^http/, 'ws') + '/ws');
      connection.current = socket;
      socket.onopen = () => {
        if (disposed) return;
        status(true);
        socket.send(subscription.current);
        if (reconnected) {
          update();
          events.dispatchEvent(new Event('reconnect'));
        }
        reconnected = true;
      };
      socket.onmessage = (event) => {
        const { root, parents } = JSON.parse(event.data);
        if (!root) {
          flush ??= setTimeout(() => {
            flush = undefined;
            update();
          }, 400);
        } else for (const parent of parents) events.dispatchEvent(new Event(String(parent)));
      };
      socket.onclose = () => {
        if (disposed) return;
        status(false);
        timer = setTimeout(connect, 2000);
      };
    }
    connect();
    return () => {
      disposed = true;
      clearTimeout(flush);
      clearTimeout(timer);
      connection.current?.close();
    };
  }, [events]);
  async function open(id) {
    try {
      const { data } = await api('/files/' + id);
      view(data);
      modal.current.showModal();
    } catch {
      fail('Could not open attachment');
    }
  }
  const rows = result.rows.map((row) => (
    <Thread
      key={(search ? 'hit' : 'root') + row.id}
      row={row}
      open={open}
      reply={reply}
      events={events}
      flat={Boolean(search)}
    />
  ));
  return (
    <>
      <header>
        <div>
          <em>“</em> Margin
        </div>
        <small>{live ? '● Live updates' : 'Connecting…'}</small>
        <Account user={user} setUser={setUser} />
      </header>
      <main>
        <section>
          <h1>
            {search ? 'Search results' : 'Discussion'} <sup>{result.count}</sup>
          </h1>
          <form
            className="search"
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              go(1);
              find(event.currentTarget.elements.q.value.trim());
            }}
          >
            <input
              type="search"
              name="q"
              placeholder="Search comments and authors"
              aria-label="Search comments"
              maxLength="150"
            />
            <button>Search</button>
            {search && (
              <button
                type="reset"
                onClick={() => {
                  find('');
                  go(1);
                }}
              >
                Clear
              </button>
            )}
          </form>
          {error && <p role="alert">{error}</p>}
          <table>
            {!search && (
              <thead>
                <tr>
                  {['name', 'email', 'created'].map((field, i) => (
                    <th key={field}>
                      <button
                        onClick={() => {
                          go(1);
                          order(field);
                          flip(sort === field && direction === 'asc' ? 'desc' : 'asc');
                        }}
                      >
                        {['User name', 'Email', 'Date added'][i]}{' '}
                        {sort === field ? (direction === 'asc' ? '↑' : '↓') : '↕'}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
            )}
            <tbody>{rows}</tbody>
          </table>
          {!rows.length && search && (
            <aside>
              <h2>No matching comments</h2>
              <p>Try another word or author.</p>
            </aside>
          )}
          {!rows.length && !search && (
            <aside>
              <span>“</span>
              <h2>Start the conversation</h2>
              <p>Be the first to share a thought or ask a question.</p>
            </aside>
          )}
          {result.count > 25 && (
            <div className="row">
              <button disabled={page === 1} onClick={() => go(page - 1)}>
                Previous
              </button>
              {page} / {Math.ceil(result.count / 25)}
              <button disabled={page * 25 >= result.count} onClick={() => go(page + 1)}>
                Next
              </button>
            </div>
          )}
        </section>
        <Composer
          key={user?.id || 0}
          user={user}
          target={target}
          cancel={() => reply(null)}
          done={() => {
            if (target && !search)
              events.dispatchEvent(new CustomEvent(String(target.id), { detail: { local: true } }));
            else update();
            reply(null);
          }}
        />
      </main>
      <dialog ref={modal} onClick={() => modal.current.close()}>
        <button>Close ×</button>
        {file.startsWith('data:image/') ? (
          <img src={file} alt="Attachment" />
        ) : (
          <pre>
            {new TextDecoder().decode(
              Uint8Array.from(atob(file.split(',')[1] || ''), (c) => c.charCodeAt(0)),
            )}
          </pre>
        )}
      </dialog>
    </>
  );
}
createRoot(document.getElementById('root')).render(<App />);
