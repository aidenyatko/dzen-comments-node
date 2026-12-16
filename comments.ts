import type { CommentInput, ClientContext, PostFields, RecordFields } from './types';
import type { DataType, Transaction, FindAttributeOptions } from 'sequelize';
import type { AttachmentService, CommentPolicy } from './validation';
import { createHash } from 'node:crypto';
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
class PublicationConflict extends Error {}
import { Sequelize, DataTypes, Model, Op, literal } from 'sequelize';
import { check } from './validation';
const db = new Sequelize(process.env.PGDATABASE!, process.env.PGUSER!, process.env.PGPASSWORD, {
  host: process.env.PGHOST,
  dialect: 'postgres',
  logging: false,
});
const required = (type: DataType) => ({ type, allowNull: false });
class Comment extends Model<RecordFields & { id: number }, RecordFields> {
  declare id: number;
  declare publication_hash: string | null;
  declare root: number | null;
  declare created: number;
  declare attachment: string;
}
Comment.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    publication_key: { type: DataTypes.STRING(64), unique: true },
    publication_hash: DataTypes.STRING(64),
    author_id: DataTypes.INTEGER,
    name: required(DataTypes.STRING(64)),
    email: required(DataTypes.STRING(254)),
    home: required(DataTypes.STRING(500)),
    created: required(DataTypes.BIGINT),
    body: required(DataTypes.TEXT),
    attachment: required(DataTypes.TEXT),
    parent: { type: DataTypes.INTEGER, references: { model: 'comments', key: 'id' } },
    root: { type: DataTypes.INTEGER, references: { model: 'comments', key: 'id' } },
    ip: required(DataTypes.STRING(64)),
    agent: required(DataTypes.STRING(512)),
  },
  { sequelize: db, tableName: 'comments', timestamps: false },
);

class CommentRepository {
  constructor(private readonly model = Comment) {}
  get(id: number, transaction?: Transaction) {
    return this.model.findByPk(id, { transaction });
  }
  async publishOnce(
    key: string | null,
    hash: string | null,
    prepare: (tx: Transaction) => Promise<PostFields>,
  ) {
    return db.transaction(async (transaction) => {
      if (key) {
        await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', {
          bind: [key],
          transaction,
        });
        const prior = await this.model.findOne({
          where: { publication_key: key },
          attributes: ['id', 'publication_hash'],
          transaction,
        });
        if (prior) {
          if (prior.publication_hash !== hash) throw new PublicationConflict();
          return prior;
        }
      }
      const fields = await prepare(transaction);
      return this.model.create(
        { ...fields, publication_key: key, publication_hash: hash },
        { transaction },
      );
    });
  }
  async list(query: Record<string, unknown>) {
    const { sort = 'created', direction = 'desc', page = '1' } = query;
    check(
      typeof sort === 'string' &&
        typeof direction === 'string' &&
        typeof page === 'string' &&
        ['name', 'email', 'created'].includes(sort) &&
        ['asc', 'desc'].includes(direction) &&
        /^[1-9]\d{0,6}$/.test(page),
    );
    const { rows, count } = await this.model.findAndCountAll({
      where: { root: null },
      attributes: this.fields(),
      order: [
        [sort, direction],
        ['id', direction],
      ],
      limit: 25,
      offset: (Number(page) - 1) * 25,
    });
    return { count, rows: this.serialize(rows) };
  }
  fields(): FindAttributeOptions {
    return [
      'id',
      'name',
      'email',
      'home',
      'created',
      'body',
      'parent',
      'root',
      [literal("attachment <> ''"), 'file'],
      [
        literal('EXISTS (SELECT 1 FROM comments AS child WHERE child.parent = "Comment".id)'),
        'hasReplies',
      ],
    ];
  }
  serialize(rows: Comment[]) {
    return rows.map((row) => ({ ...row.toJSON(), created: Number(row.created) }));
  }
  async children(parent: number, before?: number) {
    check(Number.isSafeInteger(parent) && parent > 0 && parent <= 2147483647);
    check(
      before === undefined || (Number.isSafeInteger(before) && before > 0 && before <= 2147483647),
    );
    const rows = await this.model.findAll({
      attributes: this.fields(),
      where: { parent, ...(before ? { id: { [Op.lt]: before } } : {}) },
      order: [['id', 'DESC']],
      limit: 21,
    });
    return { rows: this.serialize(rows.slice(0, 20)), next: rows.length > 20 ? rows[19].id : null };
  }
}

class CommentService {
  constructor(
    private readonly repository: CommentRepository,
    private readonly policy: CommentPolicy,
    private readonly files: AttachmentService,
  ) {}
  async publish(
    data: CommentInput,
    client: ClientContext,
    requestKey: string | undefined,
    verify: () => void,
  ) {
    const { name, email, home = '', body, parent = null, attachment } = data;
    check(requestKey === undefined || /^[A-Za-z0-9_-]{16,128}$/.test(requestKey));
    const key = requestKey ? digest([client.authorId, requestKey]) : null;
    const hash = key ? digest([name, email, home, body, parent, attachment ?? '']) : null;
    return this.repository.publishOnce(key, hash, async (transaction) => {
      verify();
      this.policy.validate(data);
      check(parent === null || Number.isSafeInteger(parent));
      const target = parent === null ? null : await this.repository.get(parent, transaction);
      check(parent === null || target);
      return {
        author_id: client.authorId,
        name,
        email,
        home,
        body,
        parent,
        root: target?.root ?? parent,
        created: Date.now(),
        ip: client.fingerprint,
        agent: client.device,
        attachment: await this.files.decode(attachment),
      };
    });
  }
}
export { PublicationConflict, db, CommentRepository, CommentService };
