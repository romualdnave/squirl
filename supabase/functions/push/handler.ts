// The sender's door: only the database's scheduler, which knows the secret,
// may make it send. Kept apart from index.ts so that it runs under Node tests.

/** The header the scheduler sends the secret in. */
export const secretHeader = 'x-push-secret';

/** Compares in a time that does not depend on where the strings differ. */
function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Answers 401 without the secret (or when none is configured), otherwise runs
 * the sender. A failure is logged; the caller only learns that it failed.
 */
export async function handle(
  request: Request,
  secret: string | undefined,
  run: () => Promise<Record<string, unknown>>,
  log: (failure: unknown) => void = console.error,
): Promise<Response> {
  const given = request.headers.get(secretHeader);
  if (!secret || !given || !same(given, secret)) {
    return Response.json({ error: 'unauthorized' }, { status: 401 });
  }
  try {
    return Response.json(await run());
  } catch (failure) {
    log(failure);
    return Response.json({ error: 'failed' }, { status: 500 });
  }
}
