import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import fp from 'fastify-plugin';
import { AppError } from '../lib/errors.js';

interface Bucket {
  count: number;
  resetAt: number;
}

declare module 'fastify' {
  interface FastifyInstance {
    rateLimit: (bucket: string, maxPerMinute: number) => preHandlerHookHandler;
  }
}

export default fp(async function rateLimitPlugin(app: FastifyInstance) {
  const buckets = new Map<string, Bucket>();
  const WINDOW_MS = 60_000;

  // Periodic cleanup prevents unbounded memory growth under many distinct IPs.
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of buckets) {
      if (v.resetAt <= now) buckets.delete(k);
    }
  }, WINDOW_MS);
  timer.unref();
  app.addHook('onClose', async () => {
    clearInterval(timer);
    buckets.clear();
  });

  app.decorate('rateLimit', (bucket: string, maxPerMinute: number): preHandlerHookHandler => {
    return async (req, reply) => {
      if (process.env['DISABLE_RATE_LIMIT'] === '1') return;
      const now = Date.now();
      const key = `${bucket}:${req.ip}`;
      const existing = buckets.get(key);
      if (!existing || existing.resetAt <= now) {
        buckets.set(key, { count: 1, resetAt: now + WINDOW_MS });
        return;
      }
      if (existing.count >= maxPerMinute) {
        const retryAfter = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
        reply.header('Retry-After', String(retryAfter));
        throw new AppError(429, 'tooManyRequests');
      }
      existing.count += 1;
    };
  });
});
