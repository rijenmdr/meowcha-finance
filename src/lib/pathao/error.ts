import "server-only";

// unconfirmed: the request may have reached Pathao and been acted on.
export class PathaoError extends Error {
  constructor(
    message: string,
    readonly unconfirmed = false,
  ) {
    super(message);
    this.name = "PathaoError";
  }
}

// fetch only says "fetch failed"; the useful detail is in cause.
export function networkReason(err: unknown, timeoutMs: number): string {
  const error = err as { name?: string; message?: string; cause?: { code?: string; message?: string } };
  if (error?.name === "TimeoutError" || error?.name === "AbortError") return `timed out after ${timeoutMs / 1000}s`;
  return error?.cause?.code ?? error?.cause?.message ?? error?.message ?? "network error";
}
