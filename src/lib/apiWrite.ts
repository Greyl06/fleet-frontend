import { apiFetch } from '@/lib/api';

/** Shown when the request never reached the server (offline, DNS, CORS). */
export const NETWORK_ERROR_MESSAGE =
  "Couldn't reach the server, so nothing was saved. Check your connection and try again.";

/** The server's own explanation for a failed response, or a fallback naming the status. */
export async function readApiError(res: Response, fallback: string): Promise<string> {
  const body = (await res.json().catch(() => null)) as {
    error?: unknown;
    message?: unknown;
  } | null;
  if (body && typeof body.message === 'string' && body.message) return body.message;
  if (body && typeof body.error === 'string' && body.error) return body.error;
  return `${fallback} (HTTP ${res.status}).`;
}

/** Sends a JSON write and returns the parsed response; throws the server's message on failure. */
export async function sendJson<T>(
  path: string,
  method: string,
  body: unknown,
  fallback: string,
): Promise<T> {
  const res = await apiFetch(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await readApiError(res, fallback));
  return (await res.json()) as T;
}

/** A user-facing reason for a failed request. */
export function failureMessage(err: unknown): string {
  // fetch() rejects with a TypeError only when the request could not be sent.
  if (err instanceof TypeError || !(err instanceof Error)) return NETWORK_ERROR_MESSAGE;
  return err.message;
}
