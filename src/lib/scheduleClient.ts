// /mediplan/mediplan/src/lib/scheduleClient.ts
export type HttpMethod = "GET" | "POST" | "PATCH" | "DELETE";

async function request<TResponse, TBody = unknown>(
  url: string,
  method: HttpMethod,
  body?: TBody,
  init?: RequestInit
): Promise<TResponse> {
  const options: RequestInit = {
    method,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
    },
    ...init,
  };

  if (body !== undefined) {
    options.body = JSON.stringify(body);
  }

  const res = await fetch(url, options);

  if (!res.ok) {
    // try to give a helpful error message
    const contentType = res.headers.get("content-type") ?? "";
    const text = contentType.includes("application/json")
      ? JSON.stringify(await res.json())
      : await res.text();
    throw new Error(
      `Request failed (${res.status} ${res.statusText}): ${text}`
    );
  }

  // If there's no content (204), return undefined as TResponse
  if (res.status === 204) {
    // @ts-expect-error allow undefined for callers expecting void
    return undefined;
  }

  const contentType = res.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    return (await res.json()) as TResponse;
  }

  // fallback: return text as unknown casted to TResponse
  return (await res.text()) as unknown as TResponse;
}

export async function apiGet<TResponse>(url: string): Promise<TResponse> {
  return request<TResponse>(url, "GET");
}

export async function apiPost<TResponse, TBody = unknown>(
  url: string,
  body?: TBody
): Promise<TResponse> {
  return request<TResponse, TBody>(url, "POST", body);
}

export async function apiPatch<TResponse, TBody = unknown>(
  url: string,
  body: TBody
): Promise<TResponse> {
  return request<TResponse, TBody>(url, "PATCH", body);
}

export async function apiDelete<TResponse = void>(
  url: string
): Promise<TResponse> {
  return request<TResponse>(url, "DELETE");
}
