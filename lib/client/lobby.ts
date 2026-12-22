export class RoomRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function roomRequest<T>(
  path: string,
  body?: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch("/api/lobby" + path, {
    cache: "no-store",
    signal: signal ?? AbortSignal.timeout(15000),
    ...(body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const result = await response.json();
  if (!response.ok) {
    const retry = response.headers.get("Retry-After");
    throw new RoomRequestError(
      result.error +
        (retry ? ` Aguarde ${retry} segundos e tente novamente.` : ""),
      response.status,
    );
  }
  return result;
}

export function roomMessage(error: unknown) {
  return error instanceof RoomRequestError
    ? error.message
    : "Sem conexão com o lobby. Tente novamente.";
}
