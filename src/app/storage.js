/* Keeps the work of the standalone page in the browser. Passwords are kept only until the browser tab is closed.
 * `lost` names the ones that were filled in before, so the user can be told. */
import * as B from "../core/core.js";

const STORE = "io_builder_v1";
const P = B.P;
const SECRETS = P.PARAMS.filter((d) => d.secret);
const idOf = (d) => `${d.section}.${d.name}`;
const copy = (x) => JSON.parse(JSON.stringify(x));
const read = (store) => { try { return JSON.parse(store.getItem(STORE)); } catch { return null; } };

/* The passwords that were there before and are still empty. */
export const stillLost = (doc, lost) => SECRETS.filter((d) => lost.includes(idOf(d)) && doc.params[d.section][d.name] === undefined).map(idOf);
export const labelOf = (id) => SECRETS.find((d) => idOf(d) === id).label;

/* Returns { doc, open, lost }, or null when nothing usable is stored. */
export function load() {
  try {
    const s = read(localStorage);
    if (!s || !s.doc || !s.doc.modbus || !Array.isArray(s.doc.can) || !Array.isArray(s.doc.rules)) return null;
    const { doc } = s;
    doc.bus = doc.bus || {};
    B.timePerLine(B.renamePins(doc.rules));
    doc.board = B.readBoard(doc.board, doc.rules);
    const params = P.empty();
    for (const k of P.SECTIONS) Object.assign(params[k], (doc.params || {})[k]);
    const secrets = read(sessionStorage) || {};
    for (const d of SECRETS) if (secrets[idOf(d)]) params[d.section][d.name] = secrets[idOf(d)];
    doc.params = params;
    return { doc, open: s.open, lost: Array.isArray(s.lost) ? s.lost : [] };
  } catch {
    return null;
  }
}

/* Returns false when the browser cannot save. */
export function save(project, open, lost) {
  const doc = copy(project);
  const secrets = {};
  for (const d of SECRETS) {
    const v = doc.params[d.section][d.name];
    if (v !== undefined) secrets[idOf(d)] = v;
    delete doc.params[d.section][d.name];
  }
  try { sessionStorage.setItem(STORE, JSON.stringify(secrets)); } catch { /* they are asked for again */ }
  try {
    localStorage.setItem(STORE, JSON.stringify({ doc, open, lost: [...Object.keys(secrets), ...stillLost(project, lost)] }));
    return true;
  } catch {
    return false;
  }
}
