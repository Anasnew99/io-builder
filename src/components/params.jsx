/* The single settings of the unit. Names, types and hints come from core/params.js. */
import React, { useState } from "react";
import { Box, Button, Typography } from "@mui/material";
import * as B from "../core/core.js";
import { Head, Hint, Input, Panel, Pick, Remove, Row, Rows, Small, Tick } from "./fields.jsx";

const P = B.P;
const NOT_SET = ["", "Not set"];
const YES_NO = [[true, "Yes"], [false, "No"]];
const TYPES = { text: "trimmed", digits: "trimmed", int: "sint", number: "num" };

export const findParam = (section, name) => P.PARAMS.find((d) => d.section === section && d.name === name);
export const paramId = (d) => `${d.section}.${d.name}`;

const HEADS = {
  connections: "How the unit reaches the cloud: its SIM card and its MQTT servers.",
  device: "How often the unit sends, how it updates itself, and how it knows about ignition and motion.",
  power: "When the unit saves power, and for how long.",
};

/* A whole tab of settings. `lost` holds the ids of passwords that have to be typed again. */
export default function ParamsTab({ section, doc, edit, lost }) {
  const list = P.PARAMS.filter((d) => d.section === section && P.visible(d, doc.params[section]));
  return (
    <>
      <Head hint={`${HEADS[section]} Leave a field empty to keep what the unit already has. Only filled-in fields are exported.`} />
      {[...new Set(list.map((d) => d.group))].map((group) => (
        <Panel key={group}>
          <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 700, lineHeight: 1.5, mb: 1 }}>{group}</Typography>
          <Box sx={{ backgroundColor: "inherit", "& > *": { py: 1.5 }, "& > * + *": { borderTop: 1, borderColor: "divider" }, "& > :last-child": { pb: 0 } }}>
            {list.filter((d) => d.group === group).map((d) => <ParamBox key={d.name} {...{ d, doc, edit }} lost={lost.includes(paramId(d))} />)}
          </Box>
        </Panel>
      ))}
    </>
  );
}

const set = (edit, d, value) =>
  edit((doc) => {
    const values = doc.params[d.section];
    if (value === undefined || (Array.isArray(value) && !value.length)) delete values[d.name];
    else values[d.name] = value;
  });

/* One setting with its explanation. */
export function ParamBox({ d, doc, edit, lost }) {
  const values = doc.params[d.section];
  const notes = (
    <>
      {d.hint}
      {P.unused(d, values) && <Warn> Not used by the source chosen above.</Warn>}
      {lost && <Warn> This was filled in before. Passwords are forgotten when the browser tab is closed, so enter it again.</Warn>}
    </>
  );
  if (d.type === "filters" || d.type === "frames") return <ParamList {...{ d, doc, edit, notes }} />;
  return (
    <Box
      sx={{
        display: "grid",
        gap: 0.75,
        alignItems: d.type === "bits" ? "start" : "center",
        gridTemplateColumns: "minmax(0, 1fr)",
        "@container (min-width: 640px)": { columnGap: 3, gridTemplateColumns: "minmax(0, 2fr) minmax(0, 3fr) minmax(0, 3fr)" },
      }}
    >
      <Typography variant="body2" sx={{ fontWeight: 600 }}>{d.label}</Typography>
      <ParamControl {...{ d, doc, edit }} />
      <Hint>{notes}</Hint>
    </Box>
  );
}

const Warn = ({ children }) => <Box component="span" sx={{ color: "warning.main" }}>{children}</Box>;

/* The field of one setting. `label` puts its name on the field itself. */
export function ParamControl({ d, doc, edit, label }) {
  const [shown, setShown] = useState(false);
  const v = doc.params[d.section][d.name];
  const put = (value) => set(edit, d, value);
  const name = d.label + (d.unit ? `, ${d.unit}` : "");
  if (d.type === "choice") return <Pick {...{ label, name }} value={v} options={[NOT_SET, ...d.options]} onPick={(x) => put(x === "" ? undefined : Number(x))} />;
  if (d.type === "bool") return <Pick {...{ label, name }} value={v} options={[NOT_SET, ...(d.options || YES_NO)]} onPick={(x) => put(x === "" ? undefined : x === "true")} />;
  if (d.type === "pin") {
    const pins = doc.board[d.from].map((x) => [x.pin, x.name === x.pin ? x.pin : `${x.name} (${x.pin})`]);
    return <Pick {...{ label, name }} value={v} options={[NOT_SET, ...pins]} onPick={(x) => put(x || undefined)} />;
  }
  if (d.type === "bits") {
    return (
      <Box>
        {d.options.map(([bit, text]) => (
          <Tick key={bit} label={text} checked={!!(v & bit)} onChange={(e) => put(e.target.checked ? (v || 0) | bit : (v || 0) & ~bit)} />
        ))}
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, minHeight: 30, mt: 0.5 }}>
          {!v && <Hint>{v === undefined ? "Not set" : "Set to no condition"}</Hint>}
          {v !== undefined && <Button type="button" size="small" sx={{ minWidth: 0, p: 0, textTransform: "none" }} aria-label={`Clear ${d.label}`} onClick={() => put(undefined)}>Clear</Button>}
        </Box>
      </Box>
    );
  }
  const after = (d.unit || d.secret) && (
    <>
      {d.unit && <Hint>{d.unit}</Hint>}
      {d.secret && <Button type="button" size="small" sx={{ minWidth: 0, px: 1, mr: -1, textTransform: "none" }} aria-label={`${shown ? "Hide" : "Show"} ${d.label}`} onClick={() => setShown(!shown)}>{shown ? "Hide" : "Show"}</Button>}
    </>
  );
  return <Input {...{ label, name, after }} type={TYPES[d.type]} optional secret={d.secret && !shown} inputMode={d.type === "digits" ? "numeric" : undefined} value={v} onCommit={put} />;
}

/* CAN Filters, or commands with a repeat time. */
function ParamList({ d, doc, edit, notes }) {
  const list = doc.params[d.section][d.name] || [];
  const frames = d.type === "frames";
  const change = (i, part) =>
    edit((x) => {
      const line = x.params[d.section][d.name][i];
      for (const [k, v] of Object.entries(part)) if (v === undefined) delete line[k]; else line[k] = v;
    });
  const field = (x, i, key, name, type, width, more) => <Input key={key} name={`${name}, line ${i + 1}`} type={type} width={width} value={x[key]} onCommit={(v) => change(i, { [key]: v })} {...more} />;
  const remove = (i) => <Remove key="del" label={`Delete line ${i + 1}`} onClick={() => set(edit, d, list.filter((x, n) => n !== i))} />;
  return (
    <Box sx={{ backgroundColor: "inherit", "& > :last-child": { mb: 0 } }}>
      <Head small title={d.label} hint={notes}>
        {list.length < d.max ? (
          <Small onClick={() => set(edit, d, [...list, frames ? P.newFrame() : P.newFilter()])}>{frames ? "Add command" : "Add filter"}</Small>
        ) : (
          d.max > 1 && <Hint>All {d.max} are used</Hint>
        )}
      </Head>
      <Rows
        minWidth={frames ? 620 : 1240}
        empty="None yet."
        head={frames ? ["CAN ID", "CAN data (hex bytes)", "Repeat", "Every (ms)", ""] : ["CAN ID", "Filter (hex)", "Byte order", "Shift", "Resolution", "Offset", "Absolute", "Compare", "Threshold 1", "Threshold 2", ""]}
      >
        {list.map((x, i) => (
          <Row
            key={i}
            cells={
              frames
                ? [
                    field(x, i, "can_id", "CAN ID (hex)", "canid", 120, { mono: true, maxLength: 8, placeholder: "2A1" }),
                    field(x, i, "data", "CAN data (hex)", "hex", 220, { mono: true, maxLength: 16, placeholder: "1122334455667788" }),
                    <Tick key="repeat" name={`Repeat, line ${i + 1}`} checked={!!x.repeat} onChange={(e) => change(i, { repeat: e.target.checked, ...(e.target.checked ? {} : { repeat_ms: undefined }) })} />,
                    x.repeat ? field(x, i, "repeat_ms", "Repeat time in milliseconds", "int", 120) : "",
                    remove(i),
                  ]
                : [
                    field(x, i, "can_id", "CAN ID (hex)", "canid", 110, { mono: true, maxLength: 8, placeholder: "2A1" }),
                    field(x, i, "filter", "Filter (hex)", "hex", 190, { mono: true, maxLength: 16 }),
                    <Pick key="order" name={`Byte order, line ${i + 1}`} width={160} value={x.byte_order} options={[["big", "High byte first"], ["little", "Low byte first"]]} onPick={(v) => change(i, { byte_order: v })} />,
                    field(x, i, "shift", "Shift", "sint", 70),
                    field(x, i, "resolution", "Resolution", "num", 90),
                    field(x, i, "offset", "Offset", "num", 80),
                    <Tick key="abs" name={`Absolute value, line ${i + 1}`} checked={!!x.abs} onChange={(e) => change(i, { abs: e.target.checked })} />,
                    <Pick key="compare" name={`Compare, line ${i + 1}`} width={120} value={x.compare} options={P.COMPARE} onPick={(v) => change(i, { compare: v, ...(P.twoThresholds({ compare: v }) ? {} : { threshold2: undefined }) })} />,
                    field(x, i, "threshold1", "Threshold 1", "num", 90),
                    P.twoThresholds(x) ? field(x, i, "threshold2", "Threshold 2", "num", 90) : "",
                    remove(i),
                  ]
            }
          />
        ))}
      </Rows>
      {!frames && !!list.length && (
        <Hint sx={{ mt: 2 }}>Real value = (data and Filter, shifted) × resolution + offset. A positive shift goes right (&gt;&gt;), a negative one left (&lt;&lt;). Absolute drops the minus sign before comparing.</Hint>
      )}
    </Box>
  );
}
