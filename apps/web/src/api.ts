import { auditErrorSchema } from "@seo-auditor/shared";

class ApiError extends Error {}

export async function requireSuccess(response: Response) {
  if (response.ok) return response;
  const body: unknown = await response.json().catch(() => null);
  const parsed = auditErrorSchema.safeParse(body);
  throw new ApiError(
    parsed.success
      ? parsed.data.error.message
      : "The request could not be completed.",
  );
}

export async function apiJson(
  path: string,
  init?: RequestInit,
): Promise<unknown> {
  const response = await requireSuccess(await fetch(path, init));
  return response.json();
}

export function errorMessage(error: unknown) {
  return error instanceof ApiError
    ? error.message
    : "Could not complete the request. Check that the API is running and try again.";
}

export function formatTime(value: string) {
  return new Date(value).toLocaleString();
}
