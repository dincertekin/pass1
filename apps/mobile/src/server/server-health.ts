// Telling a pass1 server from a typo or some other website, before the phone uses it.

// A server that hasn't answered by then is treated as not answering at all.
const HEALTH_CHECK_TIMEOUT_MS = 10_000;

/**
 * Asks an address whether it's a pass1 server that's up.
 * Input: e.g. "https://pass1.example.com", and fetch (a fake one in tests). Output: true when
 * GET /api/health answers { status: "ok" } in time.
 */
export async function answersLikePass1(url: string, fetchFn: typeof fetch = fetch): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HEALTH_CHECK_TIMEOUT_MS);
  try {
    const response = await fetchFn(`${url}/api/health`, { signal: controller.signal });
    if (!response.ok) return false;
    const body = (await response.json()) as { status?: unknown };
    return body.status === "ok";
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
