const S = chrome.storage.session;
let making; const offscreen = () => (making ??= (async () => { if (!(await chrome.offscreen.hasDocument())) await chrome.offscreen.createDocument({ url: 'offscreen.html', reasons: ['WORKERS'], justification: 'Runs the check and keeps the private Nym route open' }); })().finally(() => { making = undefined; }));
async function answer(key, go) { const r = (await S.get(key))[key]; if (!r) return; await S.remove(key); await chrome.tabs.sendMessage(r.tab, { type: 'answer', page: r.page, id: r.id, go }, { frameId: r.frame }).catch(() => {}); }
async function handle(m, sender) {
  if (m.type === 'warm') { await offscreen(); await chrome.runtime.sendMessage({ to: 'off', type: 'warm' }).catch(() => {}); return true; }
  if (m.type === 'ready') { await offscreen(); return true; }
  if (m.type === 'hold') { offscreen(); const key = 'q' + crypto.randomUUID(); await S.set({ [key]: { page: m.page, id: m.id, kind: m.kind, tx: m.tx, host: m.host, tab: sender.tab.id, frame: sender.frameId } }); const w = await chrome.windows.create({ url: 'check.html#' + key, type: 'popup', width: 480, height: 720 }); const r = (await S.get(key))[key]; if (r) await S.set({ [key]: { ...r, win: w.id } }); return true; }
  if (m.type === 'decide' && !sender.tab?.url?.startsWith('http')) { await answer(m.key, m.go); return true; }
}
chrome.runtime.onMessage.addListener((m, sender, reply) => { if (m.to !== 'back') return; handle(m, sender).then(reply, (e) => reply({ error: String(e) })); return true; });
// Closing the window is a no.
chrome.windows.onRemoved.addListener(async (win) => { for (const [k, r] of Object.entries(await S.get(null))) if (r.win === win) await answer(k, false); });
