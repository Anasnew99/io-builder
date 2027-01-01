/* The rules behind the CAN message form. No screen code. */
import * as B from "./core.js";

export const KIND = { receive: "Broadcast Filter", send: "Query Frame", write: "Write Frame" };
export const TELEMETRY_S = 60; // the interval a new tick starts with

const copy = (x) => JSON.parse(JSON.stringify(x));
export const num = (s) => (String(s).trim() === "" ? NaN : Number(s));
const isPlain = (s) => s.type === "string" || s.type === "bool"; // no multiplier and add

export const nextSignalId = (doc) => B.nextId(doc.can.flatMap((m) => m.signals.map((s) => s.id)));
export const nextFrameId = (doc) => B.nextId(doc.can.map((m) => m.frame));

export const newCan = (doc, kind) => ({
  kind,
  ...(kind === "write" ? { frame: nextFrameId(doc) } : {}),
  id: "",
  ext: false,
  rtr: false,
  dlc: 8,
  label: "",
  data: Array(8).fill("00"),
  match: {},
  signals: [],
});

/* A message as the form edits it: numbers are text while they are typed. */
export const canToForm = (m) => ({
  ...copy(m),
  signals: m.signals.map((s) => ({ ...s, mul: String(s.mul), add: String(s.add) })),
  ...(m.telemetry ? { telemetry: { every_s: String(m.telemetry.every_s || "") } } : {}),
});

export function duplicateCan(doc, m) {
  const c = copy(m);
  delete c.uid;
  let id = nextSignalId(doc);
  c.signals.forEach((s) => {
    s.id = id++;
    s.name += "_copy";
  });
  if (c.kind === "write") c.frame = nextFrameId(doc);
  c.label += "_copy";
  return c;
}

export function newSignal(doc, form) {
  const s = form.signals;
  const free = s.reduce((n, x) => Math.max(n, x.byte + B.signalSize(x)), Math.max(-1, ...Object.keys(form.match).map(Number)) + 1);
  return {
    id: Math.max(nextSignalId(doc), B.nextId(s.map((x) => x.id))),
    name: "",
    byte: Math.min(free, Math.max(form.dlc - 1, 0)),
    type: "uint8",
    order: "big",
    mul: "1",
    add: "0",
  };
}

/* The message as it will be saved. */
export function formToCan(d) {
  const id = d.id.padStart(d.ext ? 8 : 3, "0");
  const m = {
    uid: d.uid,
    kind: d.kind,
    id,
    ext: d.ext,
    rtr: d.rtr,
    dlc: d.dlc,
    label: d.label.trim() || B.defaultLabel(d.kind, id),
    data: d.data.map((v, i) => (i < d.dlc ? (v || "").padStart(2, "0") : "00")),
    match: {},
    ...(B.isOff(d) ? { on: false } : {}),
    ...(d.kind === "write" ? { frame: d.frame } : {}),
    ...(d.telemetry ? { telemetry: { every_s: num(d.telemetry.every_s) } } : {}),
    signals: d.signals.map((s) => ({
      ...(s.type === "string" ? { len: s.len } : s.type === "bool" ? { bit: s.bit } : {}),
      id: s.id,
      name: B.cleanName(s.name),
      byte: s.byte,
      type: s.type,
      order: s.order,
      mul: isPlain(s) ? 1 : num(s.mul),
      add: isPlain(s) ? 0 : num(s.add),
    })),
  };
  for (const i in d.match) m.match[i] = m.data[i];
  return m;
}

/* Checks the form. Returns { message, errors, replaces }: `replaces` is an equal message that this one would take the place of. */
export function checkCan(doc, d) {
  const max = d.ext ? 0x1fffffff : 0x7ff;
  const others = doc.can.filter((x) => x.uid !== d.uid);
  const errors = [];
  const m = formToCan(d);
  if (!d.id) errors.push("Enter the CAN ID.");
  else if (parseInt(d.id, 16) > max) {
    errors.push(`${d.ext ? "An Extended" : "A Standard"} CAN ID can be at most ${max.toString(16).toUpperCase()}.${d.ext ? "" : " Choose Extended for a longer one."}`);
  }
  // Like the CAN tool, a new message replaces the one it is equal to, but only after asking. Values are never dropped.
  const equal = errors.length ? null : others.find((x) => B.canIdentity(x) === B.canIdentity(m));
  const replaces = equal && !m.uid && !(equal.signals.length && m.signals.length) ? equal : null;
  if (replaces && !m.signals.length) m.signals = copy(replaces.signals);
  if (replaces && !m.telemetry && replaces.telemetry) m.telemetry = copy(replaces.telemetry);
  // Values find their message by its tag, so a tag may only be used twice when there are no values
  if (
    d.kind === "receive" &&
    others.some(
      (x) =>
        x.kind === "receive" &&
        x !== replaces &&
        [x, m].some((y) => y.signals.length || y.telemetry) &&
        B.encodeLabel(x.label) === B.encodeLabel(m.label)
    )
  ) {
    errors.push("Another Broadcast Filter already has this tag. Values and telemetry need a tag of their own.");
  }
  if (!errors.length) {
    if (equal && !replaces) {
      errors.push(
        d.kind !== "receive"
          ? `The ${KIND[d.kind]} ${equal.label} is exactly the same.`
          : `The Broadcast Filter ${equal.label} already has this CAN ID with the same filter bytes. Add the values there, or change the filter bytes.`
      );
    }
    const names = others.flatMap((x) => (x === replaces ? [] : x.signals.map((s) => s.name)));
    m.signals.forEach((s, i) => {
      if (s.name && (names.includes(s.name) || m.signals.findIndex((y) => y.name === s.name) !== i)) errors.push(`Another CAN value is already called ${s.name}.`);
    });
    errors.push(...B.check({ ...B.empty(), can: [m] }).filter((x) => x.level === "error").map((x) => x.text));
  }
  return { message: m, errors, replaces };
}

/* Puts a checked message into the project. Rules keep pointing at the one it replaces. */
export function putCan(doc, message, replaces) {
  const m = { ...message };
  if (replaces) {
    m.uid = replaces.uid;
    if (m.kind === "write") m.frame = replaces.frame;
  }
  if (m.uid) doc.can = doc.can.map((x) => (x.uid === m.uid ? m : x));
  else {
    m.uid = "m" + B.nextId(doc.can.map((x) => x.uid.slice(1)));
    doc.can.push(m);
  }
}

/* Marks a form as it is now, so later changes can be told apart. */
export const stamp = (form) => ({ ...form, before: JSON.stringify({ ...form, before: undefined }) });
export const isChanged = (form) => !!form && JSON.stringify({ ...form, before: undefined }) !== form.before;
