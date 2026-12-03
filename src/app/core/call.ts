/** The successful branch of a Supabase response. */
type Success<R> = R extends { error: null } ? R : never;

/** Awaits a Supabase call and returns its data, or throws its error. */
export async function call<R extends { data: unknown; error: unknown }>(
  request: PromiseLike<R>,
): Promise<Success<R>['data']> {
  const { data, error } = await request;
  if (error) {
    throw error;
  }
  return data;
}
