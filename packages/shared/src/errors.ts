/** One field-level problem, for example from request validation. */
export interface ApiErrorDetail {
  message: string;
}

/** Shape of every error response the API returns. Clients can rely on it. */
export interface ApiErrorBody {
  statusCode: number;
  error: string;
  message: string;
  requestId?: string;
  details?: ApiErrorDetail[];
}
