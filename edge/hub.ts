import type { WebSocket, WebSocketServer } from 'ws';
class DiscussionHub {
  private readonly channels: Map<number, Set<WebSocket>>;
  private readonly pending: Map<number, Set<number>>;
  private timer?: NodeJS.Timeout;
  constructor(server: WebSocketServer) {
    this.channels = new Map();
    this.pending = new Map();
    server.on('connection', (socket) => {
      let roots = new Set([0]);
      const leave = () => {
        for (const id of roots) {
          const members = this.channels.get(id);
          if (members?.delete(socket) && !members.size) this.channels.delete(id);
        }
      };
      const join = () => {
        for (const id of roots) {
          if (!this.channels.has(id)) this.channels.set(id, new Set());
          this.channels.get(id)!.add(socket);
        }
      };
      join();
      socket.on('close', leave);
      socket.on('error', () => socket.terminate());
      socket.on('message', (raw) => {
        try {
          const frame = JSON.parse(raw.toString());
          if (
            !Array.isArray(frame.roots) ||
            frame.roots.length > 25 ||
            !frame.roots.every((id: number) => Number.isSafeInteger(id) && id > 0)
          )
            throw Error();
          leave();
          roots = new Set(frame.roots);
          if (frame.listing) roots.add(0);
          join();
        } catch {
          socket.close(1008);
        }
      });
    });
  }
  enqueue(payload: string) {
    const change: { root: number | null; parent: number | null } = JSON.parse(payload);
    const root = change.root ?? 0;
    if (!this.channels.has(root)) return;
    if (!this.pending.has(root)) this.pending.set(root, new Set());
    this.pending.get(root)!.add(change.parent ?? 0);
    this.timer ??= setTimeout(() => this.flush(), 300);
  }
  flush() {
    this.timer = undefined;
    for (const [root, parents] of this.pending) {
      const frame = JSON.stringify({ root, parents: [...parents] });
      for (const socket of this.channels.get(root) || []) {
        if (socket.bufferedAmount > 65536) socket.terminate();
        else if (socket.readyState === 1) socket.send(frame);
      }
    }
    this.pending.clear();
  }
}
export default DiscussionHub;
