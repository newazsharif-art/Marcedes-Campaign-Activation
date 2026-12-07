/** Error with an HTTP status, matching the API contract (400, 404, 409, 422, 502, 503). */
export class WorkflowError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
