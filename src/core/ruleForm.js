/* The rules behind the rule form. No screen code. */
import * as B from "./core.js";
import { num } from "./canForm.js";

const SINGLE = ["di", "ai", "ow", "do", "send", "canframe", ""]; // sources without a device to choose

export const newWhen = () => ({ fn: "", group: "", id: "", agg: "last", wanted: "", op: "==", value: "", time: "", points: "" });
export const newThen = () => ({ fn: "", group: "", id: "", value: "1", back: "0", every: "", end: "" });
export const newRule = (doc) => ({ id: B.nextId(doc.rules.map((r) => r.id)), isNew: true, name: "", match: "all", when: [newWhen()], then: [newThen()] });

/* The dropdowns of one line. Each choice narrows the next one. */
export function choices(doc, line, write) {
  const list = B.points(doc).filter((q) => (write ? q.write : q.fn) === line.fn && (!write || !q.wide));
  const groups = [...new Map(list.filter((q) => q.group).map((q) => [q.group, q.groupName + (q.off ? " (disabled)" : "")])).entries()];
  const grouped = !SINGLE.includes(line.fn);
  const names = list.filter((q) => q.group === line.group || !grouped);
  return { groups, grouped, names, point: names.find((q) => q.id === line.id) };
}

/* Picks the only choice when there is just one, and drops what no longer fits. Changes `line`. */
export function narrow(doc, line, write) {
  const a = choices(doc, line, write);
  if (!a.groups.some((g) => g[0] === line.group)) line.group = a.grouped && a.groups.length === 1 ? a.groups[0][0] : "";
  const b = choices(doc, line, write);
  if (!b.point) line.id = b.names.length === 1 && (line.group || !b.grouped) ? b.names[0].id : "";
  const q = choices(doc, line, write).point;
  if (q && !write) {
    if (!B.AGG[line.agg].kinds.includes(q.kind)) {
      line.agg = "last";
      line.value = "";
    }
    if (!(line.op in (q.kind === "text" && line.agg === "last" ? B.TEXT_OPS : B.OPS))) line.op = "==";
  }
  if (q && q.onoff && (write || line.agg === "last")) {
    line.op = "==";
    if (!["0", "1"].includes(line.value)) line.value = "1";
    if (write && !["0", "1", ""].includes(line.back)) line.back = "";
  }
  return line;
}

/* A line after one of its dropdowns changed: the later choices start again. */
export function changeLine(doc, line, field, value, write) {
  const x = { ...line, [field]: value };
  if (field === "agg") {
    x.value = "";
    x.op = value === "last" ? "==" : ">";
  }
  if (field === "fn") {
    if (!write) x.agg = "last";
    x.group = "";
    x.id = "";
    x.value = write && value !== "register" ? "1" : "";
    if (write) x.back = value === "register" ? "" : "0";
  }
  narrow(doc, x, write);
  // "For" and "Within" share this field but mean different things, so a time is not carried from one to the other
  if (!write && (x.agg === "last") !== (line.agg === "last")) {
    x.time = "";
    x.points = "";
  }
  return x;
}

/* A stored rule as the form edits it. */
export function ruleToForm(doc, r) {
  const list = B.points(doc);
  const line = (x, write) => {
    const q = B.findPoint(list, x);
    if (!q) return write ? newThen() : newWhen();
    let { op = "==", value } = x;
    if (write && x.do === "can") {
      return { ...newThen(), fn: "canframe", id: q.id, every: x.every_s ? String(x.every_s) : "", end: x.end_frame === undefined ? "" : String(x.end_frame) };
    }
    const agg = B.aggOf(x);
    if (!write && !(B.AGG[agg] && B.AGG[agg].kinds.includes(q.kind))) return { ...newWhen(), fn: q.fn, group: q.group, id: q.id }; // a function that no longer exists: choose again
    if (q.onoff && !write && agg === "last") {
      // show any comparison of an ON/OFF input as ON or OFF
      const t = (v) => ({ "==": v === value, "!=": v !== value, ">": v > value, ">=": v >= value, "<": v < value, "<=": v <= value })[op];
      value = t(1) === t(0) ? "" : t(1) ? 1 : 0;
      op = "==";
    }
    const time = agg === "last" ? x.for_s : x.over_s;
    return {
      ...(write ? newThen() : newWhen()),
      ...(write ? {} : { agg, wanted: String(x.text || ""), time: time ? String(time) : "", points: x.min_points > 1 ? String(x.min_points) : "" }),
      fn: write ? q.write || "" : q.fn,
      group: q.group,
      id: q.id,
      op,
      value: String(value === undefined ? "" : value),
      back: x.back === undefined ? "" : String(x.back),
    };
  };
  return {
    id: r.id,
    on: r.on,
    name: String(r.name || ""),
    match: r.match === "any" ? "any" : "all",
    when: r.when.map((x) => line(x)),
    then: r.then.map((x) => (x.do === "send" ? { ...newThen(), fn: "send" } : line(x, true))),
  };
}

/* The disabled devices and CAN messages the open form uses. */
export function disabledInForm(doc, r) {
  const used = [
    ...r.when.map((w) => choices(doc, w).point),
    ...r.then.map((t) => choices(doc, t, true).point),
    ...r.then.filter((t) => t.fn === "canframe" && t.end).map((t) => choices(doc, { ...t, id: t.end }, true).point),
  ];
  return [...new Set(used.map((q) => q && q.off).filter(Boolean))];
}

/* The form as a rule in the file format, plus anything that is missing. */
export function formToRule(doc, r) {
  const errors = [];
  const out = { id: r.id, name: r.name.trim() };
  if (!out.name) errors.push("Give the rule a name.");
  if (r.on === false) out.on = false;
  out.match = r.match;
  out.when = r.when.map((w, i) => {
    const q = choices(doc, w).point;
    const at = `Line ${i + 1}`;
    if (!q) {
      errors.push(`${at}: choose what to read.`);
      return null;
    }
    const f = B.AGG[w.agg];
    const text = q.kind === "text" && w.agg === "last";
    const v = text ? w.value.trim() : num(w.value);
    const bare = text && B.noValue(w.op);
    const time = w.time.trim() === "" ? 0 : num(w.time);
    const points = w.points.trim() === "" ? 1 : num(w.points);
    if (!bare && (text ? !v : !Number.isFinite(v))) errors.push(`${at}: fill in "${typeof f.value === "object" ? f.value[q.kind] : f.value}" for ${q.name}.`);
    if (!Number.isFinite(time) || time < 0) errors.push(`${at}: the time must be a number of seconds.`);
    else if (w.agg !== "last" && !f.seconds && !time) errors.push(`${at}: enter the time for "${f.label}", in seconds.`);
    if (w.agg !== "last" && !f.seconds && !(Number.isInteger(points) && points > 0)) errors.push(`${at}: the minimum points must be a whole number, 1 or more.`);
    const ref = B.pointRef(q);
    if (w.agg === "last") return { ...ref, op: w.op, ...(bare ? {} : { value: v }), ...(time ? { for_s: time } : {}) };
    if (f.seconds) return { ...ref, agg: w.agg, op: w.op, value: v };
    const wanted = f.wanted ? { text: w.wanted.trim() } : {};
    if (wanted.text === "") errors.push(`${at}: enter the text to count.`);
    return { ...ref, agg: w.agg, ...wanted, over_s: time, ...(points > 1 ? { min_points: points } : {}), op: w.op, value: v };
  });
  out.then = r.then.map((t, i) => {
    const at = `Action ${i + 1}`;
    if (t.fn === "send") return { do: "send" };
    const q = choices(doc, t, true).point;
    if (!q) {
      errors.push(`${at}: choose what to write to.`);
      return null;
    }
    if (t.fn === "canframe") {
      const every = t.every.trim() === "" ? 0 : num(t.every);
      if (!Number.isFinite(every)) errors.push(`${at}: "Repeat every" must be a number of seconds.`);
      return { do: "can", frame: Number(q.id), ...(every ? { every_s: every } : {}), ...(t.end === "" ? {} : { end_frame: Number(t.end) }) };
    }
    const a = { do: "set", ...B.pointRef(q), value: num(t.value) };
    if (!Number.isFinite(a.value)) errors.push(`${at}: enter a value for ${q.name}.`);
    if (t.back.trim() !== "") {
      a.back = num(t.back);
      if (!Number.isFinite(a.back)) errors.push(`${at}: "When it ends" must be a number.`);
    }
    return a;
  });
  if (!out.when.length) errors.push("Add at least one line under When.");
  if (!out.then.length) errors.push("Add at least one action under Then.");
  if (errors.length) return { rule: out, errors };
  const rule = B.disabledIn(doc, out).length ? B.switchOff(out) : out;
  errors.push(...B.check({ ...doc, rules: [rule] }).filter((x) => x.tab === "rules" && x.level === "error").map((x) => x.text));
  return { rule, errors };
}
