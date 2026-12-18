import type { FastifyError, FastifyInstance } from 'fastify';
import fp from 'fastify-plugin';
import { hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod';
import { ZodError } from 'zod';
import { isMessageKey, langOf, tr, type Lang } from '../i18n/index.js';
import { AppError, errorBody } from '../lib/errors.js';

interface Issue {
  path: string;
  message: string;
}

/** Route-level refine() messages are catalog keys (translated); other issues become "Invalid request: <fields>". */
function validationMessage(lang: Lang, issues: readonly Issue[]): string {
  const custom = issues.find((i) => isMessageKey(i.message));
  if (custom && isMessageKey(custom.message)) {
    return tr(lang, custom.message, { days: 92 });
  }
  const fields = [...new Set(issues.map((i) => i.path).filter(Boolean))].join(', ');
  return fields ? tr(lang, 'invalidRequest', { fields }) : tr(lang, 'invalidRequestGeneric');
}

/** Global error + 404 handlers. Always responds `{ statusCode, error, message }`; never leaks internals. */
export default fp(async function errorsPlugin(app: FastifyInstance) {
  app.setNotFoundHandler((req, reply) => {
    const message = tr(langOf(req), 'routeNotFound', { method: req.method, path: req.url.split('?')[0] ?? '' });
    reply.status(404).send(errorBody(404, message));
  });

  app.setErrorHandler((err: FastifyError | Error, req, reply) => {
    const lang = langOf(req);

    if (hasZodFastifySchemaValidationErrors(err)) {
      const issues = err.validation.map((v) => ({
        path: v.instancePath.replace(/^\//, '').replace(/\//g, '.'),
        message: v.message ?? '',
      }));
      return reply.status(400).send(errorBody(400, validationMessage(lang, issues)));
    }
    if (err instanceof ZodError) {
      const issues = err.issues.map((i) => ({ path: i.path.map(String).join('.'), message: i.message }));
      return reply.status(400).send(errorBody(400, validationMessage(lang, issues)));
    }
    if (err instanceof AppError) {
      return reply.status(err.statusCode).send(errorBody(err.statusCode, tr(lang, err.key, err.params)));
    }

    // Fastify/plugin errors that carry a 4xx status (bad JSON, payload too large, wrong media type...).
    const status = (err as FastifyError).statusCode;
    if (typeof status === 'number' && status >= 400 && status < 500) {
      const key =
        status === 413 ? 'payloadTooLarge' : status === 415 ? 'unsupportedMediaType' : status === 400 ? 'malformedRequest' : 'requestFailed';
      return reply.status(status).send(errorBody(status, tr(lang, key)));
    }

    req.log.error({ err }, 'unhandled error');
    return reply.status(500).send(errorBody(500, tr(lang, 'internal')));
  });
});
