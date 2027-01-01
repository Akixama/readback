// Between the page and the extension. The page only ever gets a yes or a no.
(() => {
  const { port1, port2 } = new MessageChannel(); const page = crypto.randomUUID();
  const say = (m) => { try { return chrome.runtime.sendMessage(m); } catch (e) { return Promise.reject(e); } };
  port1.onmessage = ({ data }) => { if (data.kind === 'warm') return void say({ to: 'back', type: 'warm' }).catch(() => {}); say({ to: 'back', type: 'hold', page, id: data.id, kind: data.kind, tx: data.tx, host: location.host || 'a page without an address' }).catch(() => port1.postMessage({ id: data.id, go: 'gone' })); };
  chrome.runtime.onMessage.addListener((m) => { if (m.type === 'answer' && m.page === page) port1.postMessage({ id: m.id, go: m.go === true }); });
  window.postMessage('readback:port', '*', [port2]);
})();
