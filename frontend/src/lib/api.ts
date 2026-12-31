/**
 * The one place the app talks to the Flask API.
 *
 * Every request is same-origin with cookies. State-changing requests carry the
 * CSRF token the server handed out in /api/auth/session (and refreshes on login).
 */

import { PREVIEW } from "../preview/mode";

export class ApiError extends Error {
  status: number;
  code?: string;
  fields?: { field: string; message: string }[];
  constructor(status: number, message: string, code?: string, fields?: { field: string; message: string }[]) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

let csrfToken = "";
let onUnauthorized: (() => void) | null = null;

export function setCsrfToken(token: string) {
  csrfToken = token;
}

/** Called when a request comes back 401: the session ended elsewhere. */
export function setUnauthorizedHandler(fn: (() => void) | null) {
  onUnauthorized = fn;
}

const OFFLINE = "Can’t reach the server. Check your connection and try again.";

function failure(status: number, data: { message?: unknown; code?: string; fields?: ApiError["fields"] } | null): ApiError {
  return new ApiError(status, (typeof data?.message === "string" && data.message) || "Something went wrong. Try again.", data?.code, data?.fields);
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

async function request<T>(method: Method, path: string, body?: unknown, init?: { form?: FormData; signal?: AbortSignal }): Promise<T> {
  // The public preview is answered in this browser. Nothing below runs, so nothing reaches the server.
  if (PREVIEW) return (await import("../preview/server")).handlePreview(method, path, body, init?.form) as Promise<T>;

  const headers: Record<string, string> = { Accept: "application/json" };
  if (method !== "GET") headers["X-CSRFToken"] = csrfToken;
  let payload: BodyInit | undefined;
  if (init?.form) payload = init.form;
  else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  } else if (method !== "GET") {
    headers["Content-Type"] = "application/json";
    payload = "{}";
  }

  let response: Response;
  try {
    response = await fetch(`/api${path}`, { method, headers, body: payload, credentials: "same-origin", signal: init?.signal });
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    throw new ApiError(0, OFFLINE);
  }

  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith("/auth/")) onUnauthorized?.();
    throw failure(response.status, data);
  }
  if (data && typeof data === "object" && typeof (data as { csrfToken?: unknown }).csrfToken === "string") {
    csrfToken = (data as { csrfToken: string }).csrfToken;
  }
  return data as T;
}

/** An upload that reports how much has been sent, 0 to 1. fetch() can't, so this uses XMLHttpRequest. */
function send<T>(path: string, form: FormData, onProgress: (share: number) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api${path}`);
    xhr.responseType = "json";
    xhr.setRequestHeader("Accept", "application/json");
    xhr.setRequestHeader("X-CSRFToken", csrfToken);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onerror = () => reject(new ApiError(0, OFFLINE));
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve(xhr.response as T);
      if (xhr.status === 401) onUnauthorized?.();
      reject(failure(xhr.status, xhr.response));
    };
    xhr.send(form);
  });
}

export const api = {
  get: <T>(path: string, signal?: AbortSignal) => request<T>("GET", path, undefined, { signal }),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, body),
  put: <T>(path: string, body?: unknown) => request<T>("PUT", path, body),
  patch: <T>(path: string, body?: unknown) => request<T>("PATCH", path, body),
  delete: <T = void>(path: string, body?: unknown) => request<T>("DELETE", path, body),
  upload: <T>(path: string, form: FormData, onProgress?: (share: number) => void) => (onProgress && !PREVIEW ? send<T>(path, form, onProgress) : request<T>("POST", path, undefined, { form })),
};

export function qs(params: Record<string, string | number | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== null && v !== undefined && v !== "") search.set(k, String(v));
  const s = search.toString();
  return s ? `?${s}` : "";
}

/** Shrink a photo in the browser, then upload it. The server re-encodes it and drops all metadata. */
export async function uploadPhoto(file: File, max = 2048, onProgress: (share: number) => void = () => undefined): Promise<{ key: string; url: string }> {
  const blob = await downscale(file, max);
  const form = new FormData();
  form.append("file", blob, "photo.jpg");
  return api.upload("/uploads", form, onProgress);
}

async function downscale(file: File, max: number): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new ApiError(415, "That file isn’t a photo we can read. Use a JPEG, PNG or WebP."));
      i.src = url;
    });
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b ?? file), "image/jpeg", 0.88));
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  return "Something went wrong. Try again.";
}
