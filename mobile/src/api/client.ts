import { Platform } from 'react-native';
import { API_URL } from '../config';
import type {
  AuthResult,
  CreateScanResult,
  MyRoom,
  Paginated,
  Profile,
  RegisterResult,
  ScanInput,
  ScanView,
  SyncResponse,
} from './types';

/** Server answered with a non-2xx status. Body shape: { statusCode, error, message }. */
export class ApiError extends Error {
  readonly statusCode: number;
  readonly error: string;
  constructor(statusCode: number, error: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.error = error;
  }
}

let lang = 'en';
let networkMessage = 'Cannot reach the server.';

/** Language for Accept-Language and the localized offline message (set by I18nProvider). */
export function configureLocale(l: string, network: string): void {
  lang = l;
  networkMessage = network;
}

/** No response at all (offline, DNS, timeout, server unreachable). */
export class NetworkError extends Error {
  constructor(message = networkMessage) {
    super(message);
    this.name = 'NetworkError';
  }
}

export function isNetworkError(e: unknown): e is NetworkError {
  return e instanceof NetworkError;
}

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError || e instanceof NetworkError || e instanceof Error) return e.message;
  return 'Something went wrong';
}

let tokenGetter: () => string | null = () => null;
let unauthorizedHandler: () => void = () => undefined;

export function configureClient(opts: {
  getToken: () => string | null;
  onUnauthorized: () => void;
}): void {
  tokenGetter = opts.getToken;
  unauthorizedHandler = opts.onUnauthorized;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT';
  body?: unknown;
  /** false for public routes (login/register/forgot) — a 401 there is not a session expiry */
  auth?: boolean;
  signal?: AbortSignal;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

async function parseError(res: Response): Promise<ApiError> {
  let error = res.statusText || 'Error';
  let message = `Request failed (${res.status})`;
  try {
    const data: unknown = await res.json();
    if (isRecord(data)) {
      if (typeof data.error === 'string') error = data.error;
      if (typeof data.message === 'string') message = data.message;
    }
  } catch {
    /* non-JSON body */
  }
  return new ApiError(res.status, error, message);
}

async function send(path: string, init: RequestInit, auth: boolean): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  headers.set('Accept-Language', lang);
  if (auth) {
    const token = tokenGetter();
    if (token) headers.set('Authorization', `Bearer ${token}`);
  }
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { ...init, headers });
  } catch {
    throw new NetworkError();
  }
  if (!res.ok) {
    const err = await parseError(res);
    if (err.statusCode === 401 && auth) unauthorizedHandler();
    throw err;
  }
  return res;
}

async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const init: RequestInit = { method: opts.method ?? 'GET', signal: opts.signal };
  if (opts.body !== undefined) {
    init.body = JSON.stringify(opts.body);
    init.headers = { 'Content-Type': 'application/json' };
  }
  const res = await send(path, init, opts.auth ?? true);
  return (await res.json()) as T;
}

export const api = {
  login: (email: string, password: string) =>
    request<AuthResult>('/auth/login', { method: 'POST', body: { email, password }, auth: false }),

  register: (name: string, email: string, password: string) =>
    request<RegisterResult>('/auth/register', {
      method: 'POST',
      body: { name, email, password },
      auth: false,
    }),

  forgotPassword: (email: string) =>
    request<{ message: string }>('/auth/forgot-password', {
      method: 'POST',
      body: { email },
      auth: false,
    }),

  me: () => request<Profile>('/auth/me'),

  setPushToken: (token: string) =>
    request<unknown>('/auth/me/push-token', { method: 'PUT', body: { token } }),

  myRooms: (signal?: AbortSignal) => request<MyRoom[]>('/rooms/my', { signal }),

  createScan: (input: ScanInput) => request<CreateScanResult>('/scans', { method: 'POST', body: input }),

  syncScans: (scans: ScanInput[]) =>
    request<SyncResponse>('/scans/sync', { method: 'POST', body: { scans } }),

  myScans: (page: number, pageSize = 20, signal?: AbortSignal) =>
    request<Paginated<ScanView>>(`/scans/my?page=${page}&page_size=${pageSize}`, { signal }),

  async uploadPhoto(scanId: string, uri: string): Promise<{ scan: ScanView }> {
    const form = new FormData();
    if (Platform.OS === 'web') {
      const blob = await (await fetch(uri)).blob();
      form.append('file', blob, 'photo.jpg');
    } else {
      // React Native's FormData accepts a { uri, name, type } descriptor.
      form.append('file', { uri, name: 'photo.jpg', type: 'image/jpeg' } as unknown as Blob);
    }
    const res = await send(`/scans/${scanId}/photo`, { method: 'POST', body: form }, true);
    return (await res.json()) as { scan: ScanView };
  },
};
