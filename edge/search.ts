import type { Request, Response } from 'express';
type Hits = { hits: { total: { value: number }; hits: { _id: string }[] } };
type Bulk = { items: ({ index: { status: number } } | { delete: { status: number } })[] };
import { Pool } from 'pg';
import { setTimeout as sleep } from 'node:timers/promises';

class CommentIndex {
  private readonly db: Pool;
  constructor() {
    this.db = new Pool();
  }
  async call<T = unknown>(path = '', method = 'GET', payload?: unknown): Promise<T> {
    const bulk = typeof payload === 'string';
    const auth = Buffer.from('elastic:' + process.env.SEARCH_PASSWORD).toString('base64');
    const response = await fetch('http://elastic:9200/discussion' + path, {
      method,
      headers: {
        Authorization: 'Basic ' + auth,
        'Content-Type': bulk ? 'application/x-ndjson' : 'application/json',
      },
      body: bulk ? payload : JSON.stringify(payload),
      signal: AbortSignal.timeout(12000),
    });
    if (method === 'HEAD') return (response.status === 200) as T;
    if (!response.ok) throw Error('Search unavailable');
    return response.json() as Promise<T>;
  }
  async create() {
    if (await this.call('', 'HEAD')) return;
    await this.call('', 'PUT', {
      settings: { number_of_replicas: 0 },
      mappings: {
        dynamic: 'strict',
        properties: { body: { type: 'text' }, name: { type: 'text' } },
      },
    });
    await this.db.query(
      'INSERT INTO search_queue(id) SELECT id FROM comments ON CONFLICT DO NOTHING',
    );
  }
  async sync() {
    const { rows } = await this.db.query(
      'SELECT q.id,q.version,c.name,c.body FROM search_queue q LEFT JOIN comments c ON c.id=q.id ORDER BY q.id LIMIT 250',
    );
    if (!rows.length) return false;
    const lines = [];
    for (const { id, name, body } of rows) {
      if (body == null) lines.push({ delete: { _id: String(id) } });
      else
        lines.push({ index: { _id: String(id) } }, { name, body: body.replace(/<[^>]+>/g, ' ') });
    }
    const batch = await this.call<Bulk>(
      '/_bulk',
      'POST',
      lines.map((line) => JSON.stringify(line)).join('\n') + '\n',
    );
    if (
      batch.items.some((item) =>
        'index' in item
          ? item.index.status >= 300
          : item.delete.status >= 300 && item.delete.status !== 404,
      )
    )
      throw Error('Indexing failed');
    await this.db.query(
      'DELETE FROM search_queue q USING unnest($1::int[],$2::bigint[]) AS sent(id,version) WHERE q.id=sent.id AND q.version=sent.version',
      [rows.map((r) => r.id), rows.map((r) => r.version)],
    );
    return true;
  }
  async run() {
    await this.create();
    while (true) if (!(await this.sync())) await sleep(750);
  }
  async query(req: Request, res: Response) {
    const { q, page = '1' } = req.query;
    if (
      typeof page !== 'string' ||
      typeof q !== 'string' ||
      !q.trim() ||
      q.length > 150 ||
      !/^\d+$/.test(page) ||
      +page < 1 ||
      +page > 400
    )
      return res.status(400).json({ error: 'Check search terms and page' });
    const result = await this.call<Hits>('/_search', 'POST', {
      _source: false,
      from: (Number(page) - 1) * 25,
      size: 25,
      query: { multi_match: { query: q, fields: ['body', 'name^2'], operator: 'and' } },
    });
    const ids = result.hits.hits.map((hit) => Number(hit._id));
    const { rows } = await this.db.query(
      "SELECT id,parent,root,name,email,home,body,created,attachment<>'' AS file FROM comments WHERE id=ANY($1::int[]) ORDER BY array_position($1::int[],id)",
      [ids],
    );
    res.json({
      count: Math.min(10000, result.hits.total.value),
      rows: rows.map((r) => ({ ...r, created: Number(r.created) })),
    });
  }
}

export default CommentIndex;
if (require.main === module)
  new CommentIndex().run().catch(() => {
    console.error('{"event":"indexer_failed"}');
    process.exit(1);
  });
