import { buildApp } from './app.js';
import { getEnv } from './lib/env.js';

const app = buildApp();

app.listen({ port: getEnv().PORT, host: '0.0.0.0' }).catch((err: unknown) => {
  app.log.error(err);
  process.exit(1);
});
