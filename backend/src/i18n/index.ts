import type { FastifyRequest } from 'fastify';
import { ar } from './ar.js';
import { en, type MessageKey } from './en.js';

export type Lang = 'en' | 'ar';
export type { MessageKey };
export type MessageParams = Record<string, string | number>;

const catalogs: Record<Lang, Record<MessageKey, string>> = { en, ar };

export function isMessageKey(v: string): v is MessageKey {
  return Object.prototype.hasOwnProperty.call(en, v);
}

/** `ar*` as the first (preferred) language of Accept-Language -> Arabic, anything else -> English. */
export function langFromHeader(header: string | undefined): Lang {
  const first = header?.split(',')[0]?.trim().toLowerCase() ?? '';
  return first === 'ar' || first.startsWith('ar-') || first.startsWith('ar_') ? 'ar' : 'en';
}

export function tr(lang: Lang, key: MessageKey, params: MessageParams = {}): string {
  return catalogs[lang][key].replace(/\{(\w+)\}/g, (m, name: string) =>
    name in params ? String(params[name]) : m,
  );
}

export const langOf = (req: FastifyRequest): Lang => langFromHeader(req.headers['accept-language']);
