import { IS_DEMO } from './env';
import { demoRequest, demoUpload } from './demo';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = 'ApiError';
  }
}

async function runDemo<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err && typeof err === 'object' && 'status' in err) {
      const e = err as { status?: unknown; message?: unknown };
      throw new ApiError(Number(e.status) || 500, String(e.message || '请求失败'));
    }
    throw err;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  if (IS_DEMO) {
    const method = (options.method || 'GET').toUpperCase();
    let body: unknown;
    if (typeof options.body === 'string') {
      try {
        body = JSON.parse(options.body);
      } catch {
        body = options.body;
      }
    }
    return runDemo(() => demoRequest<T>(method, path, body));
  }

  let res: Response;
  try {
    res = await fetch(path, {
      ...options,
      headers: {
        ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
        ...(options.headers || {}),
      },
    });
  } catch {
    throw new ApiError(0, '网络连接失败，请检查网络后重试');
  }
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data
        ? String((data as { error: unknown }).error)
        : data && typeof data === 'object' && 'message' in data
          ? String((data as { message: unknown }).message)
          : `请求失败（${res.status}）`;
    throw new ApiError(res.status, message);
  }
  return data as T;
}

export const api = {
  get<T>(path: string): Promise<T> {
    return request<T>(path);
  },
  post<T>(path: string, body?: unknown): Promise<T> {
    return request<T>(path, { method: 'POST', body: body !== undefined ? JSON.stringify(body) : undefined });
  },
  put<T>(path: string, body?: unknown): Promise<T> {
    return request<T>(path, { method: 'PUT', body: body !== undefined ? JSON.stringify(body) : undefined });
  },
  del<T>(path: string, body?: unknown): Promise<T> {
    return request<T>(path, { method: 'DELETE', body: body !== undefined ? JSON.stringify(body) : undefined });
  },
  upload<T>(path: string, file: File): Promise<T> {
    if (IS_DEMO) {
      return runDemo(() => demoUpload<T>(path, file));
    }
    const form = new FormData();
    form.append('image', file, file.name || 'clothing.jpg');
    return request<T>(path, { method: 'POST', body: form });
  },
};

export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return '操作失败，请稍后重试';
}
