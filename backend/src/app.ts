import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import Fastify, { type FastifyInstance } from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { getEnv } from './lib/env.js';
import authPlugin from './plugins/auth.js';
import errorsPlugin from './plugins/errors.js';
import rateLimitPlugin from './plugins/rateLimit.js';
import auditRoutes from './routes/audit.js';
import authRoutes from './routes/auth.js';
import reportRoutes from './routes/reports.js';
import roomRoutes from './routes/rooms.js';
import scanRoutes from './routes/scans.js';
import staffRoutes from './routes/staff.js';

export function buildApp(): FastifyInstance {
  const env = getEnv();
  const app = Fastify({
    logger: { level: process.env['LOG_LEVEL'] ?? 'info', redact: ['req.headers.authorization'] },
    bodyLimit: 1024 * 1024,
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  app.register(cors, {
    origin: env.CORS_ORIGINS.length > 0 ? env.CORS_ORIGINS : false,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type', 'Accept-Language'],
    exposedHeaders: ['Content-Disposition'],
  });
  app.register(multipart, { limits: { fileSize: 4 * 1024 * 1024, files: 1, fields: 5 } });
  app.register(errorsPlugin);
  app.register(rateLimitPlugin);
  app.register(authPlugin);

  app.get('/health', async () => ({ status: 'ok' }));

  app.register(authRoutes);
  app.register(roomRoutes);
  app.register(scanRoutes);
  app.register(reportRoutes);
  app.register(auditRoutes);
  app.register(staffRoutes);

  return app;
}
