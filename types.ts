export interface CommentInput {
  name: string;
  email: string;
  body: string;
  home?: string;
  parent?: number | null;
  attachment?: string;
}
export interface ClientContext {
  authorId: number | null;
  fingerprint: string;
  device: string;
}
export interface PostFields {
  name: string;
  email: string;
  home: string;
  body: string;
  parent: number | null;
  root: number | null;
  author_id: number | null;
  created: number;
  ip: string;
  agent: string;
  attachment: string;
}
export interface RecordFields extends PostFields {
  publication_key: string | null;
  publication_hash: string | null;
}
