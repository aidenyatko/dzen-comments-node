import type { Request, Response } from 'express';
interface PageArgs {
  first: number;
  before?: string;
  parent: string;
}
import { buildSchema, parse, validate, execute, visit } from 'graphql';
import { Pool } from 'pg';
const db = new Pool({ max: 8 });

const schema = buildSchema(`
  type Comment {
    id: ID!
    parent: ID
    root: ID
    name: String!
    email: String!
    home: String!
    body: String!
    created: Float!
    file: Boolean!
  }
  type Connection {
    items: [Comment!]!
    next: ID
  }
  type Query {
    threads(before: ID, first: Int = 25): Connection!
    replies(parent: ID!, before: ID, first: Int = 25): Connection!
    comment(id: ID!): Comment
  }
`);
const columns = "id,parent,root,name,email,home,body,created,attachment<>'' AS file";
function key(id: string) {
  if (!/^[1-9][0-9]*$/.test(id) || !Number.isSafeInteger(Number(id))) throw Error('Invalid ID');
  return Number(id);
}
async function page(statement: string, { first, before }: PageArgs, ...args: number[]) {
  if (!Number.isInteger(first) || first < 1 || first > 50)
    throw Error('Request between 1 and 50 items');
  const { rows: items } = await db.query(statement, [
    ...args,
    before == null ? 2147483648 : key(before),
    first + 1,
  ]);
  const more = items.length > first;
  if (more) items.pop();
  return { items, next: more ? items.at(-1).id : null };
}
export default function graph() {
  const latest =
    'SELECT ' +
    columns +
    ' FROM comments WHERE parent IS NULL AND id<$1::bigint ORDER BY id DESC LIMIT $2';
  const children =
    'SELECT ' +
    columns +
    ' FROM comments WHERE parent=$1 AND id<$2::bigint ORDER BY id DESC LIMIT $3';
  const one = 'SELECT ' + columns + ' FROM comments WHERE id=$1';
  const rootValue = {
    threads: (args: PageArgs) => page(latest, args),
    replies: (args: PageArgs) => page(children, args, key(args.parent)),
    comment: async ({ id }: { id: string }) => (await db.query(one, [key(id)])).rows[0],
  };
  return async (req: Request, res: Response) => {
    const { query, variables, operationName } = req.body || {};
    try {
      if (typeof query !== 'string' || query.length > 4096) throw Error();
      const document = parse(query, { maxTokens: 400 });
      let fields = 0;
      visit(document, {
        Field() {
          fields++;
        },
        FragmentSpread() {
          throw Error();
        },
      });
      if (fields > 40 || document.definitions.length !== 1) throw Error();
      const errors = validate(schema, document);
      if (errors.length) return res.status(400).json({ errors });
      const result = await execute({
        schema,
        document,
        rootValue,
        variableValues: variables,
        operationName,
      });
      res.status(result.errors ? 400 : 200).json(result);
    } catch {
      res.status(400).json({ errors: [{ message: 'Invalid or oversized query' }] });
    }
  };
}
