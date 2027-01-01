// One worker holds one Nym tunnel, because Nym allows one per loaded copy. Ending the worker ends the tunnel.
import { mixFetch, setupMixTunnel } from '@nymproject/mix-fetch';
self.onmessage = async ({ data: { id, url, init, exit } }) => {
  try {
    if (!url) { await setupMixTunnel({ clientId: 'readback-' + crypto.randomUUID(), ...(exit && { preferredIpr: exit }) }); return self.postMessage({ id }); }
    const r = await mixFetch(url, init); self.postMessage({ id, status: r.status, body: await r.text() });
  } catch (e) { self.postMessage({ id, error: String(e?.message || e) }); }
};
