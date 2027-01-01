import { useEffect, useRef, useState } from 'react'; import { ArrowRight, RotateCcw } from 'lucide-react';
import Trace from './Trace.jsx'; import recorded from '../data/recorded.json'; import { EXAMPLES } from '../examples.js'; import { lines, nameOf, short } from '../words.js';
import { chainNode, ServerError } from '../node.js'; import { dropRoute, privateFetch } from '../private.js'; import { InputError, checkInput, readback } from '../readback.js'; import { createMemory } from '../engine.js';
const SERVER = 'https://bsc-rpc.publicnode.com', wait = (ms) => new Promise((r) => setTimeout(r, ms));
const toWei = (s) => { const m = /^(\d*)(?:\.(\d{0,18}))?$/.exec((s || '0').trim()); if (!m || s === '.') throw new InputError('The BNB amount should be a number like 0.1'); return (BigInt(m[1] || 0) * 10n ** 18n + BigInt((m[2] || '').padEnd(18, '0'))).toString(); };
const fromWei = (v) => { const s = BigInt(v).toString().padStart(19, '0'); return (s.slice(0, -18) + '.' + s.slice(-18)).replace(/\.?0+$/, ''); };
const formOf = (ex) => ({ from: ex.tx.from, to: ex.tx.to, value: fromWei(ex.tx.value), data: ex.tx.data });
const EMPTY = { from: '', to: '', value: '0', data: '0x' };
let memory; // contract code stays on this device between checks
export default function App() {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches, run = useRef(0);
  const [pick, setPick] = useState('swap'), [form, setForm] = useState(formOf(EXAMPLES[0])), [view, setView] = useState({ kind: 'recorded', trips: [] }), [stage, setStage] = useState(null), [error, setError] = useState(null), [secs, setSecs] = useState(0);
  async function replay(id) { const me = ++run.current, rec = recorded[id]; setError(null); setStage(null);
    const base = { kind: 'recorded', at: rec.at, server: rec.server, of: rec.trips };
    if (still) return setView({ ...base, trips: rec.trips, result: rec.result });
    setView({ ...base, trips: [], waiting: true });
    for (let i = 0; i < rec.trips.length; i++) { await wait(i ? Math.min(700, 260 + rec.trips[i].ms) : 500); if (run.current !== me) return; const done = i === rec.trips.length - 1; setView({ ...base, trips: rec.trips.slice(0, i + 1), waiting: !done }); }
    await wait(450); if (run.current === me) setView({ ...base, trips: rec.trips, result: rec.result }); }
  useEffect(() => { replay('swap'); }, []);
  useEffect(() => { if (!stage) return; const t0 = Date.now(); setSecs(0); const t = setInterval(() => setSecs(Math.round((Date.now() - t0) / 1000)), 500); return () => clearInterval(t); }, [stage]);
  // Opening the route takes most of a minute, so the first touch of the tool starts it.
  const started = useRef(false), early = () => { if (started.current) return; started.current = true; import('../data/known.js').catch(() => {}); privateFetch(SERVER).catch(() => {}); }; // the check itself reports a failure
  const choose = (id) => { setPick(id); if (id === 'own') { run.current++; setStage(null); setError(null); setForm(EMPTY); setView({ kind: 'empty', trips: [] }); } else { setForm(formOf(EXAMPLES.find((e) => e.id === id))); replay(id); } };
  async function check(e) { e.preventDefault(); const me = ++run.current; setError(null); let trips = [];
    try { const tx = { ...form, value: toWei(form.value) }; checkInput(tx);
      setStage('tunnel'); setView({ kind: 'live', trips: [], waiting: true }); const go = await privateFetch(SERVER, (s) => run.current === me && setStage(s)); if (run.current !== me) return; setStage('run');
      memory ??= createMemory();
      const node = chainNode(SERVER, go, { onRequest: ({ calls, ms }) => { if (run.current !== me) return; trips = [...trips, { ms, reads: calls.map(([m, p]) => [m.replace('eth_', ''), p[0], p[1]]) }]; setView({ kind: 'live', trips, waiting: true }); } });
      const r = await readback(tx, { node, memory }); if (run.current !== me) return; setView({ kind: 'live', trips, result: r, at: new Date().toISOString(), server: new URL(SERVER).host }); setStage(null);
    } catch (x) { if (run.current !== me) return; setStage(null); setView({ kind: 'empty', trips }); if (!(x instanceof InputError || x instanceof ServerError)) dropRoute();
      setError(x instanceof InputError ? x.message : x instanceof ServerError ? `The BNB Chain server refused: ${x.message}` : `The private route failed, so nothing was sent. Try again. (${String(x?.message || x).slice(0, 120)})`); } }
  const set = (k) => (e) => { setForm({ ...form, [k]: e.target.value }); if (pick !== 'own') setPick('own'); if (view.kind === 'recorded') { run.current++; setView({ kind: 'empty', trips: [] }); } };
  const { trips, result } = view, reads = trips.reduce((s, t) => s + t.reads.length, 0), slots = trips.flatMap((t) => t.reads.filter((r) => r[0] === 'getStorageAt'));
  const said = result && lines(result);
  const status = stage === 'tunnel' ? `Opening a private route, ${secs}s. Usually 15 to 50` : stage === 'again' ? `That route was dead, trying another, ${secs}s` : stage === 'run' ? `Running on your device, ${secs}s` : view.kind === 'recorded' && view.at ? `Recorded from the live chain, ${new Date(view.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}` : view.kind === 'live' && result ? `Live, block ${result.stats.block.toLocaleString('en-US')}, through Nym` : 'Nothing checked yet';
  return <>
    <header className="bar"><a className="logo" href="#top"><svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M1 6h18M1 14h11" stroke="currentColor" strokeWidth="3" /></svg>Readback</a><nav><a href="#sees">What the server sees</a><a href="#limits">Limits</a><a href="https://github.com/Akixama/readback">Code</a></nav></header>
    <main id="top">
      <section className="hero"><h1>See what a transaction does before you sign it</h1><p>Most checks send your unsigned transaction to a company first. Readback runs it on your own device, and fetches what it needs through the Nym mixnet, so the call is never handed over.</p></section>
      <section className="tool" aria-label="Check a transaction" onPointerDownCapture={early} onFocusCapture={early}>
        <div className="tabs" role="group" aria-label="Transaction to check">{[...EXAMPLES, { id: 'own', name: 'Your own' }].map((e) => <button key={e.id} type="button" aria-pressed={pick === e.id} onClick={() => choose(e.id)}>{e.name}</button>)}</div>
        <div className="stage"><div className="stagehead"><span>{status}</span>{view.kind === 'recorded' && result && <button type="button" className="quiet" onClick={() => replay(pick)}><RotateCcw size={16} strokeWidth={1.5} />Replay</button>}</div>
          <Trace trips={trips} waiting={view.waiting} of={view.of || (result && trips)} />
          <div className="answer" aria-live="polite">{said ? said.map((l, i) => <div key={view.kind + view.at + i} className={'line ' + l.tone}><span className="verb">{l.verb}</span><strong>{l.amount && <b>{l.amount}</b>} {l.what}</strong>{l.note && <small>{l.note}</small>}</div>) : <div className="line idle" key="idle"><span className="verb">{view.waiting ? 'Working it out' : error ? 'No answer' : trips.length ? 'Working it out' : 'Fill in a transaction and check it'}</span></div>}</div>
        </div>
        <form onSubmit={check}><label className="wide">Contract or person it goes to<input value={form.to} onChange={set('to')} placeholder="0x" spellCheck="false" autoComplete="off" /></label><label>BNB sent with it<input value={form.value} onChange={set('value')} inputMode="decimal" autoComplete="off" /></label><label className="wide">Data from your wallet’s signing screen<input value={form.data} onChange={set('data')} placeholder="0x" spellCheck="false" autoComplete="off" /></label><label>Your address<input value={form.from} onChange={set('from')} placeholder="0x" spellCheck="false" autoComplete="off" /></label>
          <div className="go"><button className="primary" disabled={!!stage}>{stage ? 'Checking' : 'Check it live'}<ArrowRight size={18} strokeWidth={1.5} /></button><p className={error ? 'err' : ''} role={error ? 'alert' : undefined}>{error || 'Reads the chain through Nym. Nothing is signed or sent, and no wallet is needed'}</p></div></form>
      </section>
      <section className="sees" id="sees"><h2>What the server sees</h2>
        <div className="cols"><div><h3>It was asked</h3><p className="big">{reads ? `${reads} small questions` : 'Nothing yet'}</p><ul className="log">{(slots.length ? slots.slice(0, 7) : []).map((r, i) => <li key={i}><span>{nameOf(r[1])}</span><code>{r[2] ? `slot ${r[2].slice(0, 6)}…${r[2].slice(-6)}` : 'storage'}</code></li>)}{slots.length > 7 && <li className="more">and {slots.length - 7} more like these</li>}</ul></div>
          <div><h3>It never got</h3><dl><dt>The call</dt><dd><code>{form.data.length > 2 ? form.data.slice(0, 34) + (form.data.length > 34 ? '…' : '') : 'none'}</code></dd><dt>The BNB amount</dt><dd>{form.value || '0'} BNB</dd><dt>Your address, by name</dt><dd><code>{/^0x.{40}$/.test(form.from) ? short(form.from) : 'not filled in'}</code></dd><dt>Your IP address</dt><dd>{view.kind === 'live' ? 'It saw a Nym exit instead' : 'In a live check it sees a Nym exit instead'}</dd></dl></div></div></section>
      <section className="limits" id="limits"><h2>What it cannot do</h2><ul>
        <li><b>Hide which contracts you look at.</b> The server sees the contracts and storage slots. A token stores your balance in a slot worked out from your address, so a server that already suspects you could test for it.</li>
        <li><b>Promise the future.</b> The answer is true for the latest block. Prices move before yours lands, and a hostile contract can behave differently once it is real.</li>
        <li><b>Check your BNB balance.</b> Asking would name you, so it assumes you have enough. The network fee is not included.</li>
        <li><b>Hide what you sign.</b> Once you send a transaction, it is public like any other.</li></ul></section>
    </main><footer><span>Readback, a prototype for BNB Chain</span><span>Runs in this page. No account, no tracking</span></footer></>;
}
