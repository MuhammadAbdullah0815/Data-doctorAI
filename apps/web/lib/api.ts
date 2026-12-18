export class ApiError extends Error {
  code: string;
  status: number;
  details?: unknown;

  constructor(message: string, status: number, code = "api_error", details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

type ApiOptions = Omit<RequestInit, "body"> & {
  body?: unknown;
};

export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const headers = new Headers(options.headers);
  let body: BodyInit | undefined;

  if (options.body instanceof FormData) {
    body = options.body;
  } else if (options.body !== undefined) {
    headers.set("content-type", "application/json");
    body = JSON.stringify(options.body);
  }

  const response = await fetch(`/api/v1${path}`, {
    ...options,
    headers,
    body,
    credentials: "include",
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const contentType = response.headers.get("content-type") ?? "";
  const payload = contentType.includes("application/json")
    ? await response.json().catch(() => null)
    : await response.text();

  if (!response.ok) {
    const error = payload as
      | { error?: { message?: string; code?: string; details?: unknown } }
      | null;
    throw new ApiError(
      error?.error?.message ?? `Request failed with status ${response.status}`,
      response.status,
      error?.error?.code,
      error?.error?.details,
    );
  }

  return payload as T;
}

export function getApiErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return "Your session has expired. Please sign in again.";
    }
    return error.message;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return "Something went wrong. Please try again.";
}

export type UploadProgress = {
  loaded: number;
  total: number;
  percent: number;
};

export function apiUpload<T>(
  path: string,
  form: FormData,
  options: {
    onProgress?: (progress: UploadProgress) => void;
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(new DOMException("Upload cancelled.", "AbortError"));
      return;
    }

    const xhr = new XMLHttpRequest();
    const cleanup = () => {
      options.signal?.removeEventListener("abort", abort);
    };
    const abort = () => xhr.abort();

    xhr.open("POST", `/api/v1${path}`);
    xhr.withCredentials = true;
    options.signal?.addEventListener("abort", abort);

    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable || event.total <= 0) return;
      options.onProgress?.({
        loaded: event.loaded,
        total: event.total,
        percent: Math.min(100, Math.round((event.loaded / event.total) * 100)),
      });
    };

    xhr.onload = () => {
      cleanup();
      const contentType = xhr.getResponseHeader("content-type") ?? "";
      let payload: unknown = null;
      if (contentType.includes("application/json")) {
        try {
          payload = JSON.parse(xhr.responseText);
        } catch {
          payload = null;
        }
      } else {
        payload = xhr.responseText;
      }

      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(payload as T);
        return;
      }
      const error = payload as
        | { error?: { message?: string; code?: string; details?: unknown } }
        | null;
      reject(
        new ApiError(
          error?.error?.message ?? `Upload failed with status ${xhr.status}`,
          xhr.status,
          error?.error?.code,
          error?.error?.details,
        ),
      );
    };

    xhr.onerror = () => {
      cleanup();
      reject(new Error("Network error while uploading the file."));
    };
    xhr.onabort = () => {
      cleanup();
      reject(new DOMException("Upload cancelled.", "AbortError"));
    };

    xhr.send(form);
  });
}

export function downloadUrl(path: string): string {
  return `/api/v1${path}`;
}
