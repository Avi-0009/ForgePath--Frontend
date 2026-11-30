import { HTTPError } from "ky";

export const apiErrorDetail = (payload: unknown): string | null => {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as Record<string, unknown>;

  for (const key of ["detail", "message"] as const) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value;
  }

  return null;
};

export const getApiError = async (
  error: unknown,
  defaultMessage = "An unexpected error occurred",
): Promise<string> => {
  if (error instanceof HTTPError) {
    // Ky v2 consumes the response body and stores the parsed value in `data`.
    const detail = apiErrorDetail(error.data);
    return detail ?? defaultMessage;
  }

  return error instanceof Error ? error.message : defaultMessage;
};
