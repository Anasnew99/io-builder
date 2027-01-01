/* The setup as the project around the builder sees it: one plain object, the same as the exported file. No screen code. */
import * as B from "./core.js";
import { isChanged } from "./canForm.js";

export const TABS = [["connections", "Connections"], ["device", "Device"], ["modbus", "Modbus"], ["can", "CAN"], ["board", "Onboard I/O"], ["rules", "Rules"], ["power", "Power"]];

/* A config as the builder edits it: { doc, notes }. Every part may be missing. Throws an Error that can be shown as it is. */
export function openConfig(config) {
  if (!config || !Object.keys(config).length) return { doc: B.empty(), notes: [] };
  const { project, notes } = B.importText(JSON.stringify({ schema: 1, name: "New site", modbus: {}, ...config }), B.empty());
  return { doc: project, notes };
}
export const closeConfig = (doc) => JSON.parse(JSON.stringify(B.toFile(doc)));

/* The config as the builder would write it, so two can be compared. */
export const normalizeConfig = (config) => closeConfig(openConfig(config).doc);

/* What is wrong with it: a list of { level: "error" or "warning", tab, text }. */
export const checkConfig = (config) => B.check(openConfig(config).doc);

export const unsavedForms = (forms) => [isChanged(forms.can) && "CAN message", isChanged(forms.rule) && "rule"].filter(Boolean);

const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const join = (...parts) => parts.filter(Boolean).join(", ");

/* One short line per tab, for a list of what is set up: { connections: "APN set, 1 MQTT server", … } */
export function summarizeConfig(config) {
  const { doc } = openConfig(config);
  const off = (list) => { const n = list.filter(B.isOff).length; return n ? `${n} disabled` : ""; };
  const own = (section) => Object.keys(doc.params[section]).length;
  const messages = (kind) => doc.can.filter((m) => m.kind === kind);
  const { sim_apn: apn, mqtt_url: first, mqtt2_url: second } = doc.params.connections;
  const servers = [first, second].filter(Boolean).length;
  const outputs = doc.board.digital_out.length;
  const settings = (section) => (own(section) ? count(own(section), "setting") : "Not set");
  return {
    connections: join(apn && "APN set", servers && count(servers, "MQTT server")) || settings("connections"),
    device: settings("device"),
    modbus: join(count(doc.modbus.devices.length, "device"), off(doc.modbus.devices), count(Object.keys(doc.modbus.templates).length, "template")),
    can: join(
      doc.bus.baud && `${doc.bus.baud} kbit/s`,
      count(messages("receive").length, "Broadcast Filter"),
      count(messages("send").length, "Query Frame"),
      count(messages("write").length, "Write Frame"),
      off(doc.can)
    ),
    board: join(count(Object.values(doc.board).flat().length - outputs, "input"), count(outputs, "output")),
    rules: join(count(doc.rules.length, "rule"), off(doc.rules)),
    power: settings("power"),
  };
}
