/* Changes that touch several parts of a project at once. No screen code. All of these change the `doc` they get. */
import * as B from "./core.js";

/* The settings that point at a pin of the Onboard I/O tab. */
export const pinParams = (doc, pin) => B.P.PARAMS.filter((d) => d.type === "pin" && doc.params[d.section][d.name] === pin);

/* The names of the rules with a line that passes the test. */
export const rulesUsing = (doc, test) => doc.rules.filter((r) => [...r.when, ...r.then].some(test)).map((r) => r.name).join(", ");

/* Everything that uses a pin, as a text. */
export const pinUses = (doc, pin) =>
  [rulesUsing(doc, (x) => x.src === "board" && x.pin === pin), ...pinParams(doc, pin).map((d) => `${d.label} (Device tab)`)].filter(Boolean).join(", ");

/* Gives a pin another name of its own, and everything that points at it too. */
export function renamePin(doc, list, i, pin) {
  const all = Object.values(doc.board).flat();
  const x = doc.board[list][i];
  const old = x.pin;
  pinParams(doc, old).forEach((d) => { doc.params[d.section][d.name] = pin; });
  x.pin = pin;
  if (x.name === old && !all.some((y) => y !== x && y.name === pin)) x.name = pin;
  for (const r of doc.rules) for (const y of [...r.when, ...r.then]) if (y.src === "board" && y.pin === old) y.pin = pin;
}

/* The same two changes for a rule that is open in the form. */
const mapLines = (form, change) => ({ ...form, when: form.when.map(change), then: form.then.map(change) });
export const renamePinInForm = (form, old, pin) => {
  const own = Object.values(B.ONBOARD).map((o) => o.fn);
  return mapLines(form, (l) => (own.includes(l.fn) && l.id === old ? { ...l, id: pin } : l));
};
export const setDeviceIdInForm = (form, old, id) => mapLines(form, (l) => (B.BLOCKS[l.fn] && l.group === String(old) ? { ...l, group: String(id) } : l));
