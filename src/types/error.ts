export type AppError = {
  code: string; // e.g. "invalid_request" | "sign_up_failed" | "db_error"
  values?: Record<string, string | number>; // optional interpolation values
};
