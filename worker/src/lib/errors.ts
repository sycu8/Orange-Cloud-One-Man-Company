export class AppError extends Error {
  constructor(
    message: string,
    readonly status: number = 500,
    readonly code?: string,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

function isAppError(error: unknown): error is AppError {
  return (
    error instanceof AppError ||
    (error instanceof Error &&
      error.name === 'AppError' &&
      typeof (error as AppError).status === 'number')
  );
}

export function toErrorResponse(error: unknown): Response {
  if (isAppError(error)) {
    const err = error as AppError;
    return Response.json(
      { error: err.message, code: err.code },
      { status: err.status },
    );
  }
  console.error(error);
  return Response.json({ error: 'Internal server error' }, { status: 500 });
}
