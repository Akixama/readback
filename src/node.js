// A BNB Chain server, reached only through the fetch function it is given.
// There is no fallback: if that fetch fails, the request fails.
export function chainNode(url, fetchFn, { timeout = 45_000, tries = 4, onRequest } = {}) {
  if (typeof fetchFn !== 'function') throw new TypeError('chainNode needs a fetch function');
  const send = async (calls) => {
    const started = Date.now();
    const res = await fetchFn(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(calls.map(([method, params], id) => ({ jsonrpc: '2.0', id, method, params }))),
      signal: AbortSignal.timeout(timeout),
    });
    const json = await res.json();
    if (!Array.isArray(json)) throw new ServerError(json?.error?.message || `HTTP ${res.status}`);
    const out = new Array(calls.length);
    for (const x of json) {
      if (x.error) throw new ServerError(x.error.message);
      out[x.id] = x.result;
    }
    if (out.includes(undefined) || out.includes(null)) // includes() also sees gaps, some() does not
      throw new ServerError('The server left out part of the answer');
    onRequest?.({ calls, ms: Date.now() - started });
    return out;
  };
  return {
    url,
    async batch(calls) {
      for (let t = 1; ; t++) {
        try { return await send(calls); } catch (e) {
          const passing = !(e instanceof ServerError) || /rate limit|too many|block not found|header not found/i.test(e.message);
          if (!passing || t >= tries) throw e;
          await new Promise((ok) => setTimeout(ok, 700 * t));
        }
      }
    },
  };
}
export class ServerError extends Error {}
