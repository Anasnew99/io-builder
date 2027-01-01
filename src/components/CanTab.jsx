import React, { useState } from "react";
import { Alert, Box, Button, ToggleButton, ToggleButtonGroup } from "@mui/material";
import * as B from "../core/core.js";
import { KIND, TELEMETRY_S, canToForm, checkCan, duplicateCan, formToCan, newCan, newSignal, putCan, stamp } from "../core/canForm.js";
import { ParamBox, ParamControl, findParam } from "./params.jsx";
import { copyText } from "./ui.js";
import { Add, Errors, Fields, Head, Hint, Input, Mono, Panel, Pick, Remove, Row, Rows, Small, Tick } from "./fields.jsx";

const LISTS = [
  ["send", "Query Frames", "Messages this unit sends to ask for data. Only needed when a device stays silent until asked."],
  ["receive", "Broadcast Filters", "Which incoming messages this unit keeps, including the answers to queries. List the values inside a message to use them in a rule."],
  ["write", "Write Frames", "Commands for other units, for example fan on. Sent only when a rule says so, never on their own."],
];
const range = (n) => Array.from({ length: n }, (_, i) => i);
const TYPE_OPTIONS = B.CAN_TYPES.map((t) => [t, t]);

export default function CanTab({ doc, edit, ask, toast, enable, rulesUsing, form, setForm }) {
  if (form) return <CanForm {...{ doc, edit, ask, toast, rulesUsing, form, setForm }} />;
  const copyString = async (text) => toast((await copyText(text)) ? `Copied ${text}` : "Could not copy. Select the text and copy it by hand.");
  const setBus = (field, value) => edit((d) => { d.bus[field] = value; });
  const remove = (m) => {
    const used = rulesUsing((x) =>
      m.kind === "write" ? x.do === "can" && (x.frame === m.frame || x.end_frame === m.frame) : x.src === "can" && m.signals.some((s) => s.id === x.signal)
    );
    if (used) ask({ title: `${m.label} is in use`, text: `Change these rules first: ${used}.` });
    else {
      ask({
        title: `Delete ${m.label}?`,
        text: m.signals.length ? "Its values are deleted too." : "This CAN message will be removed.",
        okText: "Delete",
        onOk: () => edit((d) => { d.can = d.can.filter((x) => x.uid !== m.uid); }),
      });
    }
  };
  return (
    <>
      <Panel>
        <Fields>
        <Box sx={{ width: 130 }}><ParamControl d={findParam("can", "enabled")} doc={doc} edit={edit} label="CAN Enable" /></Box>
        <Pick label="CAN speed (kbit/s)" width={170} value={doc.bus.baud} options={B.BAUDS.map((n) => [n, n])} onPick={(v) => setBus("baud", Number(v))} />
        <Input label="CAN Query Sampling Rate (ms)" type="int" width={240} placeholder="1000" value={doc.bus.query} onCommit={(v) => setBus("query", v)} />
        </Fields>
        <Hint sx={{ mt: 1.5 }}>Every unit on the bus must use the same speed.</Hint>
      </Panel>
      {LISTS.map(([kind, title, hint]) => {
        const list = doc.can.filter((m) => m.kind === kind);
        const receive = kind === "receive";
        return (
          <Panel key={kind}>
            <Head title={`${title} (${list.length})`} hint={hint}>
              <Add onClick={() => setForm(stamp(canToForm(newCan(doc, kind))))}>Add {KIND[kind]}</Add>
            </Head>
            <Rows
              minWidth={receive ? 1080 : 820}
              head={["Enabled", "Name", "CAN ID", "DLC", ...(receive ? ["State Separation", "Values", "Telemetry"] : ["Data Payload"]), "CAN string", ""]}
              empty={`No ${title} yet.`}
            >
              {list.map((m) => (
                <Row
                  key={m.uid}
                  off={B.isOff(m)}
                  cells={[
                    <Tick key="on" name={`Enable ${m.label}`} checked={!B.isOff(m)} onChange={(e) => enable("can", m.uid, e.target.checked)} />,
                    <b key="name">{m.label}</b>,
                    <React.Fragment key="id"><Mono>{m.id}</Mono>{m.ext && " Extended"}</React.Fragment>,
                    m.dlc,
                    ...(receive
                      ? [
                          Object.entries(m.match).map(([i, v]) => `B${i} = ${v}`).join(", ") || "any data",
                          m.signals.map((s) => s.name).join(", ") || "none",
                          m.telemetry ? `every ${m.telemetry.every_s} s` : "off",
                        ]
                      : [m.rtr ? "RTR Frame" : <Mono key="data">{m.data.slice(0, m.dlc).join(" ")}</Mono>]),
                    <Button key="text" type="button" size="small" color="inherit" title="Copy" sx={{ textTransform: "none", fontWeight: 400, whiteSpace: "nowrap", p: 0.5, ml: -0.5 }} onClick={() => copyString(B.encodeCan(m))}><Mono>{B.encodeCan(m)}</Mono></Button>,
                    <React.Fragment key="acts">
                      <Small onClick={() => setForm(stamp(canToForm(m)))}>Edit</Small>{" "}
                      <Small onClick={() => { setForm({ ...canToForm(duplicateCan(doc, m)), before: "" }); toast("This is a copy. Change it, then save."); }}>Duplicate</Small>
                      <Remove label={`Delete ${m.label}`} onClick={() => remove(m)} />
                    </React.Fragment>,
                  ]}
                />
              ))}
            </Rows>
          </Panel>
        );
      })}
      <Head title="Immobilizer" hint="Take the ID and data from the maker's CAN document. On a vehicle, a wrong command can affect the motor or the brakes." />
      {["immobilize", "mobilize"].map((n) => <Panel key={n}><ParamBox d={findParam("can", n)} doc={doc} edit={edit} /></Panel>)}
    </>
  );
}

function CanForm({ doc, edit, ask, toast, rulesUsing, form: d, setForm }) {
  const [errors, setErrors] = useState([]);
  const receive = d.kind === "receive";
  const set = (part) => setForm({ ...d, ...part });
  const setSignal = (i, part) => set({ signals: d.signals.map((s, n) => (n === i ? { ...s, ...part } : s)) });
  const now = formToCan(d);
  const loose = receive ? now.data.map((v, i) => [i, v]).filter(([i, v]) => v !== "00" && !(i in now.match)).map(([i]) => "B" + i) : [];

  const setByte = (i, v) => set({ data: d.data.map((x, n) => (n === i ? v : x)), match: i in d.match ? { ...d.match, [i]: v.padStart(2, "0") } : d.match });
  const setMatch = (i, on) => {
    const match = { ...d.match };
    if (on) match[i] = d.data[i];
    else delete match[i];
    set({ match });
  };
  const setDlc = (v) => set({ dlc: v, match: Object.fromEntries(Object.entries(d.match).filter(([i]) => Number(i) < v)) });
  const setExt = (ext) => set({ ext, id: ext ? d.id : d.id.replace(/^0+(?=.{3})/, "").slice(-3) });
  const setType = (i, type) => {
    const s = d.signals[i];
    setSignal(i, { type, ...(type === "string" ? { len: s.len || Math.min(8, Math.max(1, d.dlc - s.byte)) } : {}), ...(type === "bool" ? { bit: s.bit || 0 } : {}) });
  };
  const removeSignal = (i) => {
    const s = d.signals[i];
    const used = rulesUsing((x) => x.src === "can" && x.signal === s.id);
    if (used) ask({ title: `${s.name} is in use`, text: `Change these rules first: ${used}.` });
    else set({ signals: d.signals.filter((x, n) => n !== i) });
  };

  const save = () => {
    const { message, errors: list, replaces } = checkCan(doc, d);
    setErrors(list);
    if (list.length) return;
    const put = () => {
      edit((x) => putCan(x, message, replaces));
      setForm(null);
      toast(`Saved ${message.label}.`);
    };
    if (!replaces) {
      put();
      return;
    }
    ask({
      title: `Replace ${replaces.label}?`,
      text: receive
        ? `It has the same CAN ID and the same filter bytes.${replaces.signals.length ? " Its values are kept." : ""}${replaces.telemetry ? " It stays in telemetry." : ""}`
        : `It is exactly the same ${KIND[d.kind]}.`,
      okText: "Replace",
      onOk: put,
    });
  };

  return (
    <>
      <Head title={`${d.uid ? "Edit" : "Add"} ${KIND[d.kind]}`}>
        <Small onClick={() => setForm(null)}>Back without saving</Small>
        <Add onClick={save}>Save {KIND[d.kind]}</Add>
      </Head>
      <Errors list={errors} />
      {d.kind === "write" && (
        <Alert severity="warning" sx={{ mb: 3 }}>
          Take the ID and bytes from the maker&apos;s CAN document. On a vehicle, a wrong frame can affect the motor or the brakes.
        </Alert>
      )}
      <Panel>
        <Fields>
        <Input
          label={receive ? "Data State Persistence Tag" : d.kind === "write" ? "Name" : "Query Description Label"}
          width={260}
          placeholder={receive ? "BMS_Temps" : d.kind === "write" ? "Fan_on" : "Ask_engine_speed"}
          value={d.label}
          autoFocus={!d.uid}
          onCommit={(label) => set({ label })}
        />
        <Input label="CAN Identifier (Hex)" type="hex" mono width={180} maxLength={d.ext ? 8 : 3} placeholder={d.ext ? "18FF50E5" : "2A1"} value={d.id} onCommit={(id) => set({ id })} />
        <ToggleButtonGroup exclusive size="small" value={d.ext} onChange={(e, v) => v !== null && setExt(v)} aria-label="CAN ID type">
          <ToggleButton sx={{ textTransform: "none", px: 1.5 }} value={false}>Standard (11-bit)</ToggleButton>
          <ToggleButton sx={{ textTransform: "none", px: 1.5 }} value={true}>Extended (29-bit)</ToggleButton>
        </ToggleButtonGroup>
        <Pick label="DLC (Data Length)" width={150} value={d.dlc} options={range(9).map((n) => [n, n])} onPick={(v) => setDlc(Number(v))} />
        {!receive && <Tick label="RTR Frame (no data)" checked={d.rtr} onChange={(e) => set({ rtr: e.target.checked })} />}
        </Fields>
      </Panel>
      {!d.rtr && (
        <Panel>
          <Head
            title={receive ? "State Separation Filters" : "Data Payload Bytes (Hex)"}
            hint={receive ? 'Only needed when one CAN ID carries several kinds of message. Type the bytes that must match and tick "filter" under each. The other bytes are not used.' : "Two hex digits per byte."}
          />
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1.5 }}>
            {d.data.map((v, i) => (
              <Box key={i} sx={{ width: 76, opacity: i < d.dlc ? 1 : 0.4 }}>
                <Input label={`B${i}`} type="hex" mono maxLength={2} disabled={i >= d.dlc} value={v} onCommit={(x) => setByte(i, x)} onBlur={() => v.length < 2 && setByte(i, v.padStart(2, "0"))} />
                {receive && (
                  <Box sx={{ mt: 0.5 }}><Tick label="filter" disabled={i >= d.dlc} checked={i in d.match} onChange={(e) => setMatch(i, e.target.checked)} /></Box>
                )}
              </Box>
            ))}
          </Box>
          {!!loose.length && (
            <Alert severity="info" sx={{ mt: 1.5 }}>
              {loose.join(", ")} {loose.length > 1 ? "are" : "is"} not used yet. To filter on {loose.length > 1 ? "them" : "it"}, tick &quot;filter&quot; underneath.
            </Alert>
          )}
        </Panel>
      )}
      <Panel>
        <Hint sx={{ mb: 0.5 }}>CAN string</Hint>
        <Mono>{d.id ? B.encodeCan(now) : "Enter the CAN Identifier first."}</Mono>
      </Panel>
      {receive && (
        <>
          <Panel>
            <Head title="Values in this message" hint="Real value = number in the bytes × multiplier + add. Take these from the unit's CAN document.">
              <Small onClick={() => set({ signals: [...d.signals, newSignal(doc, d)] })}>Add value</Small>
            </Head>
            <Rows minWidth={900} head={["Name", "First byte", "Data type", "Byte order, bit or length", "Multiplier", "Add", ""]} empty="No values yet. A rule can only use values listed here.">
              {d.signals.map((s, i) => {
                const plain = s.type === "string" || s.type === "bool";
                return (
                  <Row
                    key={s.id}
                    cells={[
                      <Input key="name" name="Name" placeholder="pack_temp" value={s.name} onCommit={(name) => setSignal(i, { name })} />,
                      <Pick key="byte" name="First byte" width={90} value={s.byte} options={range(Math.max(d.dlc, 1)).map((n) => [n, "B" + n])} onPick={(v) => setSignal(i, { byte: Number(v) })} />,
                      <Pick key="type" name="Data type" width={110} value={s.type} options={TYPE_OPTIONS} onPick={(v) => setType(i, v)} />,
                      s.type === "string" ? (
                        <Pick key="more" name="Length" width={170} value={s.len} options={range(8).map((n) => [n + 1, n ? `${n + 1} letters` : "1 letter"])} onPick={(v) => setSignal(i, { len: Number(v) })} />
                      ) : s.type === "bool" ? (
                        <Pick key="more" name="Bit" width={170} value={s.bit} options={range(8).map((n) => [n, `Bit ${n}${n === 0 ? " (lowest)" : n === 7 ? " (highest)" : ""}`])} onPick={(v) => setSignal(i, { bit: Number(v) })} />
                      ) : B.BYTES[s.type] > 1 ? (
                        <Pick key="more" name="Byte order" width={170} value={s.order} options={[["big", "High byte first"], ["little", "Low byte first"]]} onPick={(order) => setSignal(i, { order })} />
                      ) : (
                        <Hint key="more">one byte</Hint>
                      ),
                      plain ? <Hint key="mul">{s.type === "bool" ? "1 = ON, 0 = OFF" : "text"}</Hint> : <Input key="mul" name="Multiplier" width={100} value={s.mul} onCommit={(mul) => setSignal(i, { mul })} />,
                      plain ? "" : <Input key="add" name="Add" width={100} value={s.add} onCommit={(add) => setSignal(i, { add })} />,
                      <Remove key="del" label="Remove value" onClick={() => removeSignal(i)} />,
                    ]}
                  />
                );
              })}
            </Rows>
          </Panel>
          <Panel>
            <Head title="Telemetry" hint="Sends the values of this message to the cloud, once every interval. A rule can still send telemetry in between." />
            <Fields sx={{ minHeight: 40 }}>
              <Tick label="Send to telemetry" checked={!!d.telemetry} onChange={(e) => set({ telemetry: e.target.checked ? { every_s: String(TELEMETRY_S) } : undefined })} />
              {d.telemetry && <Input label="Interval (seconds)" width={150} value={d.telemetry.every_s} onCommit={(v) => set({ telemetry: { every_s: v } })} />}
            </Fields>
          </Panel>
        </>
      )}
    </>
  );
}
