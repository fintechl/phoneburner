const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
};

export function decodeRouteParam(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

export function jsonNoStore(body: unknown, init: ResponseInit = {}) {
  return Response.json(body, {
    ...init,
    headers: {
      ...NO_STORE_HEADERS,
      ...(init.headers ?? {}),
    },
  });
}

export function textNoStore(body: string, init: ResponseInit = {}) {
  return new Response(body, {
    ...init,
    headers: {
      ...NO_STORE_HEADERS,
      ...(init.headers ?? {}),
    },
  });
}
