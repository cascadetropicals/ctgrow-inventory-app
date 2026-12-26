// Demo backend (used only when API_URL is empty): lets the app run offline with made-up data.
const iso = d => new Date(Date.now() - d * 864e5).toISOString().slice(0, 19);
const mk = (i, code, name, size, oh, hb, avail, lcDays) => ({
  r: 5 + i, code, name, size, avail, future: false, qty: avail ? 40 + i : '', fqty: '', loc: 'Linea ' + (1 + i % 3), notes: '', oh, ctgAvail: '', ctgFuture: '', ctgOh: oh, soQty: '', soDate: '',
  edited: '', watch: i % 5 === 0, backIn: '', onHand: 120 + i, recv7: i * 3, wks: 2.5, sold: 30 + i, avgSold: 28.5, ctAvail: 90, ctgPrice: 6.5, ctPrice: 7.25, margin: 0.31, profit: 0.28,
  focus: '', sales: '', zam: '', lastZam: '', prod: '', hb, check: '', forecast: 45, barcode: '84000' + (1000 + i), fp: code + '|' + name + '|' + size, lc: lcDays == null ? '' : iso(lcDays)
});
const names = ['Aeschynanthus Black Pagoda', 'Chlorophytum Bonnie', 'Philodendron Brasil', 'Pothos Golden', 'Monstera Deliciosa', 'Calathea Orbifolia', 'Ficus Audrey', 'Hoya Kerrii', 'Peperomia Watermelon', 'Syngonium Neon', 'Tradescantia Zebrina', 'Scindapsus Silver'];
const sizes = ['4in', '6in', '8in', '4in', '1 gal', '6in', '8in', '4in', '4in', '6in', '4in', '6in'];
const D = {
  rows: names.map((n, i) => mk(i, 'CT' + String(100 + i), n, sizes[i], i === 11 ? 0 : 60 + i * 7, i % 2 === 0, i % 3 !== 0, [3, 12, 40, null, 20, 70, 5, 36, 1, 100, 34, 8][i])),
  notes: [{ r: 3, text: 'If certain item does not show up in CTGrow avail tab it was not counted/transferred to CT before OR CTGrow OH qty is 0 or less. To make an item show up, submit a counting or transfer record.', fp: 'n1' }],
  skipped: [], ver: 1, today: {},
  extra: [['Dracaena Lemon Lime - 6in', 'CT900', 18], ['Sansevieria Zeylanica - 4in', 'CT901', 44], ['Alocasia Polly - 4in', 'CT902', 7]]
};
const locs = ['Linea 3', 'Linea 2', 'Linea 1'];
const cat = () => ({ ok: true, items: D.rows.map(r => [r.name, r.code, r.r, r.barcode, r.oh, r.qty === '' ? 0 : r.qty]).concat(D.extra.map((x, i) => [x[0], x[1], 300 + i, '8499' + i, x[2], 0])), locs, lastLoc: { count: 'Linea 2', transfer: 'Linea 1' } });
export function handle(action, body) {
  switch (action) {
    case 'cfg': return { googleClientId: '', ver: 'demo' };
    case 'login': return { ok: true, token: 'demo', name: 'Demo', email: 'demo@example.com', role: 'admin' };
    case 'ping': return { ok: true, ver: String(D.ver) };
    case 'load': return { ok: true, ver: String(D.ver), rows: JSON.parse(JSON.stringify(D.rows)), notes: JSON.parse(JSON.stringify(D.notes)), skipped: D.skipped.slice(), auditDays: 35, settings: {} };
    case 'catalog': return cat();
    case 'todayCount': { const c = D.today[body.code]; return { ok: true, n: c ? c.n : 0, total: c ? c.total : 0 }; }
    case 'feedback': return { ok: true };
    case 'save': {
      const results = [];
      for (const op of body.ops || []) {
        let ok = true;
        if (op.t === 'avail') { const row = D.rows.find(x => x.r === op.r && x.fp === op.fp); if (row) Object.assign(row, op.patch, { edited: op.at }); else ok = false; }
        else if (op.t === 'count') { const c = D.today[op.code] || (D.today[op.code] = { n: 0, total: 0 }); c.n++; c.total = op.quick ? Number(op.qty) : c.total + Number(op.qty); const row = D.rows.find(x => x.code === op.code); if (row) { row.lc = op.at; row.oh = c.total; } }
        else if (op.t === 'transfer') { const row = D.rows.find(x => x.code === op.code); if (row) row.oh = (Number(row.oh) || 0) + Number(op.qty); }
        else if (op.t === 'addItem') { const x = D.extra.find(e => e[1].toLowerCase() === op.code.toLowerCase()); if (x && !D.rows.some(r => r.code === x[1])) D.rows.push(mk(D.rows.length, x[1], x[0], x[0].split(' - ')[1] || '', x[2], false, false, null)); }
        else if (op.t === 'skipItem') { if (!D.skipped.includes(op.code.toLowerCase())) D.skipped.push(op.code.toLowerCase()); }
        else if (op.t === 'noteAdd') D.notes.push({ r: 4 + D.notes.length, text: op.text, fp: op.text });
        else if (op.t === 'noteEdit') { const n = D.notes.find(x => x.r === op.r && x.fp === op.fp); if (n) { n.text = op.text; n.fp = op.text; } else ok = false; }
        else if (op.t === 'noteDel') D.notes = D.notes.filter(x => !(x.r === op.r && x.fp === op.fp));
        results.push(ok ? { id: op.id, ok: true } : { id: op.id, ok: false, err: 'changed', msg: 'This row changed in the sheet. Nothing was saved. Please tap again.' });
      }
      D.ver++;
      return { ok: true, results, ver: String(D.ver) };
    }
  }
  return { error: 'Unknown action' };
}
