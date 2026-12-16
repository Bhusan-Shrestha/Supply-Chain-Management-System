export interface FieldIssue {
  /** Where the problem is, for example "body.email". */
  path: string;
  message: string;
}

const FRIENDLY: Record<string, string> = {
  invalid_credentials: 'The email or password is not right. Check both and try again.',
  account_locked: 'Too many failed attempts. Try again in 15 minutes.',
  organization_pending:
    'Your organization is waiting for approval. You can sign in once it has been approved.',
  organization_rejected:
    'This organization was not approved. Contact the platform team for details.',
  organization_suspended: 'This organization is suspended. Contact the platform team.',
  email_not_verified: 'Verify your email first. We emailed you a 6-digit code when you signed up.',
  rate_limited: 'Too many attempts. Wait a moment and try again.',
  network_error: "We can't reach the server. Check your connection and try again.",
  service_unavailable: 'The service is temporarily unavailable. Try again in a few minutes.',
  upstream_error: 'The service is temporarily unavailable. Try again in a few minutes.',
  payload_too_large: 'That is too large to send. Reduce its size and try again.',
  forbidden: 'You do not have permission to do this.',
  unauthorized: 'Your session has ended. Sign in again to continue.',
  bad_response: 'The server sent a response this app does not understand. Try again later.',
  validation_failed: 'Please fix the errors below and try again.',
  request_failed: 'Your request could not be completed. Please try again.',
  khalti_unreachable: 'Khalti could not be reached right now. Try again in a moment, or choose cash on delivery.',
  khalti_not_configured: 'Online payment is not set up yet. Choose cash on delivery or credit.',
  khalti_error: 'Khalti could not start this payment. Try again, or choose another way to pay.',
  esewa_unreachable: 'eSewa could not be reached right now. Try again in a moment, or choose another way to pay.',
  esewa_error: 'eSewa could not confirm this payment. Try again, or choose another way to pay.',
  assistant_unavailable: 'The assistant is too busy to answer right now. Try again in a moment.',
  assistant_not_configured: 'The assistant is not set up yet.',
  internal_error: 'Something went wrong on our side. Please try again later.',
};

/** An error answered by the API (problem+json), or a failure to reach it at all. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly title: string;
  readonly detail: string | undefined;
  readonly issues: FieldIssue[];
  /** Quote this to support: it finds the request in the logs. */
  readonly requestId: string | undefined;

  constructor(init: {
    status: number;
    code: string;
    title: string;
    detail?: string | undefined;
    issues?: FieldIssue[] | undefined;
    requestId?: string | undefined;
  }) {
    super(init.title);
    this.name = 'ApiError';
    this.status = init.status;
    this.code = init.code;
    this.title = init.title;
    this.detail = init.detail;
    this.issues = init.issues ?? [];
    this.requestId = init.requestId;
  }

  /** What to show a person. Never the raw server text for server faults. */
  get userMessage(): string {
    const known = FRIENDLY[this.code];
    if (known) return known;
    if (this.status >= 500 || this.status === 0) {
      return 'Something went wrong on our side. Try again, and share the reference below if it keeps happening.';
    }
    return this.detail ?? this.title ?? 'Something went wrong. Please try again.';
  }

  /**
   * Server-side field errors keyed by field name, for example { email: "..." }.
   *
   * The API reports body validation either as "email" or as "body.email", so both
   * spellings map to the same key. Anything scoped to another part of the request
   * (for example "query.limit") is left out.
   */
  fieldErrors(prefix = 'body'): Record<string, string> {
    const out: Record<string, string> = {};
    for (const issue of this.issues) {
      const key = issue.path.startsWith(`${prefix}.`)
        ? issue.path.slice(prefix.length + 1)
        : issue.path.includes('.')
          ? null
          : issue.path;
      if (key && !(key in out)) out[key] = issue.message;
    }
    return out;
  }
}

interface ProblemBody {
  title?: unknown;
  status?: unknown;
  code?: unknown;
  detail?: unknown;
  correlationId?: unknown;
  errors?: unknown;
}

const asString = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);

function asIssues(value: unknown): FieldIssue[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item: unknown) => {
    if (typeof item !== 'object' || item === null) return [];
    const { path, message } = item as { path?: unknown; message?: unknown };
    return typeof path === 'string' && typeof message === 'string' ? [{ path, message }] : [];
  });
}

export function apiErrorFromResponse(
  status: number,
  body: unknown,
  requestIdHeader: string | null,
): ApiError {
  const problem: ProblemBody = typeof body === 'object' && body !== null ? body : {};
  return new ApiError({
    status,
    code: asString(problem.code) ?? (status >= 500 ? 'internal_error' : 'request_failed'),
    title: asString(problem.title) ?? `Request failed (${status})`,
    detail: asString(problem.detail),
    issues: asIssues(problem.errors),
    requestId: asString(problem.correlationId) ?? requestIdHeader ?? undefined,
  });
}

export const networkError = (): ApiError =>
  new ApiError({ status: 0, code: 'network_error', title: 'Network error' });
