// In-memory session token store (never written to localStorage or sessionStorage)
let inMemoryBearerToken: string | null = null;

export function setSessionBearerToken(token: string | null): void {
  inMemoryBearerToken = token;
}

export function getSessionBearerToken(): string | null {
  return inMemoryBearerToken;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (inMemoryBearerToken) {
    headers.set('Authorization', `Bearer ${inMemoryBearerToken}`);
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error((data as { error?: string }).error || `Request failed (${res.status})`) as Error & {
      status?: number;
      code?: string;
      needsPaidKey?: boolean;
    };
    err.status = res.status;
    err.code = (data as { code?: string }).code;
    err.needsPaidKey = (data as { needsPaidKey?: boolean }).needsPaidKey;
    throw err;
  }
  return data as T;
}
