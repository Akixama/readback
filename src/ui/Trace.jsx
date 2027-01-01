import { useEffect, useRef, useState } from 'react'; import { nameOf } from '../words.js';
// Every mark is one real read. Rows are contracts, columns are trips to the server.
export default function Trace({ trips, waiting, of }) {
  const box = useRef(null); const [w, setW] = useState(960);
  useEffect(() => { const o = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width))); o.observe(box.current); return () => o.disconnect(); }, []);
  const rows = []; const cells = trips.map((t) => { const c = new Map(); for (const [kind, a] of t.reads) { const who = kind === 'getBlockByNumber' ? 'block' : a; if (!rows.includes(who)) rows.push(who); c.set(who, [...(c.get(who) || []), kind]); } return c; });
  const small = w < 640, left = small ? 0 : 184, top = 32, rowH = small ? 60 : 52, n = Math.max(trips.length + (waiting ? 1 : 0), of ? Math.max(of.length, small ? 4 : 6) : small ? 8 : 10), step = (w - left) / n;
  const H = top + Math.max(rows.length, of ? Math.max(3, new Set(of.flatMap((t) => t.reads.map((r) => r[0] === 'getBlockByNumber' ? 'block' : r[1]))).size) : 6) * rowH + 8, y = (r) => top + r * rowH + (small ? 40 : 26), x = (i) => left + i * step + 8;
  const pitch = Math.max(4, Math.min(8, (step - 14) / 5));
  const links = []; cells.forEach((c, i) => { if (!i) return; for (const a of cells[i - 1].keys()) for (const b of c.keys()) { const x1 = x(i - 1) + Math.min(5, cells[i - 1].get(a).length) * pitch, x2 = x(i) - 5, m = (x1 + x2) / 2; links.push([i, `M${x1} ${y(rows.indexOf(a))}C${m} ${y(rows.indexOf(a))} ${m} ${y(rows.indexOf(b))} ${x2} ${y(rows.indexOf(b))}`]); } });
  const last = trips.length - 1, total = trips.reduce((s, t) => s + t.reads.length, 0);
  return <div ref={box} className="trace"><svg width={w} height={H} role="img" aria-label={`${total} reads from ${Math.max(0, rows.length - 1)} addresses in ${trips.length} trips to the server`}>
    {Array.from({ length: n }, (_, i) => <g key={i}><line x1={left + i * step} x2={left + i * step} y1={24} y2={H} className="grid" />{(!small || i % 2 === 0) && <text x={x(i)} y={14} className={i === last ? 'tick on' : 'tick'}>{i === 0 ? 'Trip 1' : i + 1}</text>}</g>)}
    {links.map(([i, d], k) => <path key={i + '-' + k} d={d} className={i === last ? 'link on' : 'link'} />)}
    {rows.map((r, k) => <text key={r} x={0} y={small ? y(k) - 20 : y(k) + 4} className="who">{r === 'block' ? 'Latest block' : nameOf(r)}</text>)}
    {cells.map((c, i) => [...c].map(([who, kinds]) => kinds.map((kind, k) => { const col = k % 5, line = Math.floor(k / 5); if (line > 2) return null; const h = kind === 'getCode' ? 20 : kind === 'getStorageAt' ? 12 : 6;
      return <rect key={who + i + k} x={x(i) + col * pitch} y={y(rows.indexOf(who)) - h / 2 + line * 14 - (kinds.length > 5 ? 7 : 0)} width={pitch > 6 ? 4 : 2} height={h} className={i === last ? 'read on' : 'read'} style={{ animationDelay: `${Math.min(k, 6) * 40}ms` }} />; })))}
    {waiting && <rect x={x(trips.length) - 8} y={24} width={step} height={H - 24} className="next" />}
  </svg></div>;
}
