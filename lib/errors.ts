/**
 * Centralized error normalization so raw network, Java, SQL, or HTTP internals
 * never leak to end users.
 */

export class AppError extends Error {
  readonly isNetwork: boolean;
  readonly raw?: unknown;

  constructor(message: string, options?: { isNetwork?: boolean; raw?: unknown }) {
    super(message);
    this.name = 'AppError';
    this.isNetwork = Boolean(options?.isNetwork);
    this.raw = options?.raw;
  }
}

const NETWORK_PATTERNS = [
  /unknownhostexception/i,
  /unable to resolve host/i,
  /network request failed/i,
  /failed to fetch/i,
  /fetch failed/i,
  /authretryablefetcherror/i,
  /econnrefused/i,
  /econnreset/i,
  /enotfound/i,
  /enetunreach/i,
  /ehostunreach/i,
  /socketexception/i,
  /sockettimeoutexception/i,
  /connectexception/i,
  /err_network/i,
  /no address associated with hostname/i,
  /internet connection/i,
  /offline/i,
];

const TIMEOUT_PATTERNS = [/timed? ?out/i, /etimedout/i, /aborterror/i, /aborted/i];

const TECHNICAL_PATTERNS = [
  /\bjava\./i,
  /\bjavax\./i,
  /\bokhttp/i,
  /\bpgrst\d+/i,
  /\bpostgres/i,
  /\bsupabase/i,
  /row-level security/i,
  /violates .+ constraint/i,
  /syntax error at or near/i,
  /relation ".+" does not exist/i,
  /column ".+" does not exist/i,
  /duplicate key value/i,
  /invalid input syntax for type/i,
  /null value in column/i,
  /foreign key constraint/i,
  /unexpected token/i,
  /typeerror:/i,
  /referenceerror:/i,
  /exception:/i,
  /\bstack\b/i,
];

function extractRawMessage(err: unknown): string {
  if (err instanceof AppError) return err.message;
  if (err instanceof Error) return err.message || '';
  if (typeof err === 'string') return err;
  if (err && typeof err === 'object' && 'message' in err) {
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === 'string') return msg;
  }
  return '';
}

function extractCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = (err as { code?: unknown }).code;
    if (typeof code === 'string' || typeof code === 'number') return String(code);
  }
  return '';
}

export function isNetworkError(err: unknown): boolean {
  if (err instanceof AppError) return err.isNetwork;
  const raw = extractRawMessage(err);
  if (NETWORK_PATTERNS.some((re) => re.test(raw))) return true;
  if (err && typeof err === 'object' && 'name' in err) {
    const name = String((err as { name?: unknown }).name ?? '');
    if (/authretryablefetcherror/i.test(name)) return true;
  }
  return false;
}

export function getFriendlyErrorMessage(
  err: unknown,
  fallback = 'Something went wrong. Please try again.'
): string {
  if (err instanceof AppError) return err.message;

  const raw = extractRawMessage(err).trim();
  const code = extractCode(err);

  if (__DEV__ && err) {
    console.warn('[SplitKite Error]', code ? `[${code}]` : '', raw || err);
  }

  // Network / DNS / offline
  if (isNetworkError(err)) {
    return 'No internet connection. Please check your network and try again.';
  }

  // Timeouts
  if (TIMEOUT_PATTERNS.some((re) => re.test(raw))) {
    return 'The request took too long. Please try again.';
  }

  // Auth / session issues
  if (
    /invalid login credentials/i.test(raw) ||
    /invalid_credentials/i.test(code)
  ) {
    return 'Incorrect email or password.';
  }
  if (/email not confirmed/i.test(raw)) {
    return 'Please confirm your email address before signing in.';
  }
  if (/user already registered/i.test(raw) || /already exists/i.test(raw)) {
    return 'An account with this email already exists.';
  }
  if (
    /jwt expired/i.test(raw) ||
    /invalid refresh token/i.test(raw) ||
    /not authenticated/i.test(raw) ||
    /session.*missing/i.test(raw)
  ) {
    return 'Your session has expired. Please sign in again.';
  }
  if (/rate limit/i.test(raw) || /too many requests/i.test(raw) || code === '429') {
    return 'Too many attempts. Please wait a moment and try again.';
  }

  // Permission / RLS errors
  if (code === '42501' || /permission denied/i.test(raw) || /row-level security/i.test(raw)) {
    return "You don't have permission to perform this action.";
  }

  // Not found (PostgREST single() returned 0 rows)
  if (code === 'PGRST116' || /json object requested, multiple \(or no\) rows/i.test(raw)) {
    return 'This item could not be found.';
  }

  // Hide any remaining raw technical / SQL / Java / JS internals
  if (!raw || raw.length > 180 || TECHNICAL_PATTERNS.some((re) => re.test(raw))) {
    return fallback;
  }

  // Otherwise keep clean business-logic messages from our RPCs (e.g. invalid invite code)
  return raw;
}

export function toAppError(
  err: unknown,
  fallback = 'Something went wrong. Please try again.'
): AppError {
  if (err instanceof AppError) return err;
  return new AppError(getFriendlyErrorMessage(err, fallback), {
    isNetwork: isNetworkError(err),
    raw: err,
  });
}
