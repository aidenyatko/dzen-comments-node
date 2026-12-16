import { Pool } from 'pg';
const db = new Pool();
import amqp from 'amqplib';
import { createClient } from 'redis';
import { writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

const redis = createClient({ url: 'redis://redis:6379' });
const queue = 'comments.created';
const fatal = (error: unknown): never => {
  console.error(error);
  process.exit(1);
};
redis.on('error', fatal);

async function run() {
  await redis.connect();
  const connection = await amqp.connect({
    hostname: 'rabbit',
    username: 'board',
    password: process.env.BROKER_PASSWORD,
  });
  connection.on('close', () => fatal('Broker disconnected'));
  const channel = await connection.createConfirmChannel();
  channel.on('close', () => fatal('Queue closed'));
  await channel.assertQueue(queue, { durable: true });
  await channel.prefetch(1);
  await channel.consume(queue, async (message) => {
    if (!message) return fatal('Consumer cancelled');
    try {
      const payload = message.content.toString();
      const { id } = JSON.parse(payload);
      await redis.eval(
        `
        if redis.call('SET','event:'..ARGV[1],'1','NX','EX',86400) then
          redis.call('INCR','generation')
          redis.call('PUBLISH','updates',ARGV[2])
        end
        return 1`,
        { arguments: [String(id), payload] },
      );
      channel.ack(message);
    } catch (error) {
      fatal(error);
    }
  });
  let heartbeat = 0;
  while (true) {
    const { rows } = await db.query(
      'SELECT c.id,c.parent,c.root FROM comment_events e JOIN comments c ON e.id=c.id ORDER BY e.id LIMIT 128',
    );
    for (const event of rows) {
      channel.sendToQueue(queue, Buffer.from(JSON.stringify(event)), {
        persistent: true,
        messageId: String(event.id),
        type: 'comment.created',
      });
    }
    if (rows.length) {
      await channel.waitForConfirms();
      await db.query('DELETE FROM comment_events WHERE id=ANY($1::int[])', [
        rows.map((row) => row.id),
      ]);
    }
    if (Date.now() - heartbeat > 3000) {
      heartbeat = Date.now();
      writeFileSync('/tmp/ready', String(heartbeat));
      await redis.set('worker', 'ready', { EX: 15 });
    }
    if (rows.length < 128) await sleep(250);
  }
}
run().catch(fatal);
