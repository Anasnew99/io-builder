import React, { useState } from "react";
import { Box, Tab, Tabs } from "@mui/material";
import * as B from "../core/core.js";
import { TELEMETRY_S } from "../core/canForm.js";
import { setDeviceIdInForm } from "../core/edit.js";
import { Add, Fields, Head, Hint, Input, Panel, Pick, Remove, Row, Rows, Small, Tick } from "./fields.jsx";

const copy = (x) => JSON.parse(JSON.stringify(x));
const count = (o) => Object.keys(o).length;
const TYPE_OPTIONS = B.TYPES.map((t) => [t, t]);
const BLOCK_OPTIONS = Object.entries(B.BLOCKS).map(([id, b]) => [id, b.read]);
const size = (a) => (a[2] === "string" ? a[1] : B.words(a[2])); // registers one value takes
const sameName = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
/* Buttons in one bar, so they are not taken for the main tabs. */
const SUB_TABS = {
  width: "fit-content", maxWidth: "100%", minHeight: 0, mb: 3, p: 0.5, border: 1, borderColor: "divider", borderRadius: 2,
  "& .MuiTabs-indicator": { display: "none" },
  "& .MuiTab-root": { minHeight: 32, py: 0.5, px: 2, borderRadius: 1.5, textTransform: "none", fontSize: 14, fontWeight: 600 },
  "& .Mui-selected": { backgroundColor: "action.selected" },
};
const NO_NAME = "Enter a name. Use letters, numbers and _.";

/* Turns "door_1, door_2" into IDs in the names list, adding the ones that are new. Changes `modbus`. */
function nameIds(modbus, text) {
  const names = text.split(",").map(B.cleanName).filter(Boolean);
  return [
    ...new Set(
      names.map((n) => {
        const known = Object.entries(modbus.keys).find(([, v]) => sameName(v, n));
        if (known) return known[0];
        const id = String(B.nextId(Object.keys(modbus.keys)));
        modbus.keys[id] = n;
        return id;
      })
    ),
  ];
}

export default function ModbusTab(props) {
  const [sub, setSub] = useState("devices");
  const m = props.doc.modbus;
  return (
    <>
      <Tabs value={sub} onChange={(e, v) => setSub(v)} variant="scrollable" aria-label="Parts of Modbus" sx={SUB_TABS}>
        <Tab value="devices" label={`Devices (${m.devices.length})`} />
        <Tab value="templates" label={`Templates (${count(m.templates)})`} />
        <Tab value="names" label={`Names (${count(m.keys)})`} />
      </Tabs>
      {sub === "devices" && <Devices {...props} m={m} toTemplates={() => setSub("templates")} />}
      {sub === "templates" && <Templates {...props} m={m} />}
      {sub === "names" && <Names {...props} m={m} />}
    </>
  );
}

function Devices({ m, edit, ask, toast, enable, rulesUsing, patchRuleForm, toTemplates }) {
  const templates = Object.keys(m.templates).map((id) => [id, "Template " + id]);
  const set = (i, field, value) => edit((doc) => { doc.modbus.devices[i][field] = value; });
  const free = () => ({ id: B.nextId(m.devices.map((d) => d.id)), slave: Math.min(B.nextId(m.devices.map((d) => d.slave)), 247) });

  const add = () => {
    if (!templates.length) {
      toTemplates();
      toast("Add a template first. It says which values the device has.");
      return;
    }
    const last = m.devices[m.devices.length - 1];
    edit((doc) => {
      doc.modbus.devices.push({
        ...free(),
        host: last ? last.host : "192.168.22.1",
        port: last ? last.port : 502,
        model: "Modbus device",
        group: last ? last.group : "iat",
        tpl_id: Number(templates[0][0]),
      });
    });
  };

  /* Rules point at the device by its ID, so they change with it. */
  const setId = (i, id) => {
    const old = m.devices[i].id;
    if (m.devices.some((d) => d.id === id)) {
      toast(`Another device already has the ID ${id}.`);
      return;
    }
    edit((doc) => {
      doc.modbus.devices[i].id = id;
      for (const r of doc.rules) for (const x of [...r.when, ...r.then]) if (x.src === "modbus" && x.dev === old) x.dev = id;
    });
    patchRuleForm((form) => setDeviceIdInForm(form, old, id));
  };

  const remove = (i) => {
    const d = m.devices[i];
    const used = rulesUsing((x) => x.src === "modbus" && x.dev === d.id);
    if (used) ask({ title: `${B.deviceName(d)} is in use`, text: `Change these rules first: ${used}.` });
    else ask({ title: "Delete this device?", text: B.deviceName(d), okText: "Delete", onOk: () => edit((doc) => { doc.modbus.devices.splice(i, 1); }) });
  };

  return (
    <Panel>
      <Head hint="Each device is one unit on the Modbus line. The slave ID is the unit's own number. The template says which values it has. Tick Telemetry to send those values to the cloud, once every interval.">
        <Add onClick={add}>Add device</Add>
      </Head>
      <Rows
        minWidth={1130}
        head={["Enabled", "ID", "Slave ID", "Host", "Port", "Model / label", "Group", "Template", "Telemetry", "Interval (s)", ""]}
        empty="No devices yet. Add a template first, then a device that uses it."
      >
        {m.devices.map((d, i) => (
          <Row
            key={i}
            off={B.isOff(d)}
            cells={[
              <Tick key="on" name={`Enable ${B.deviceName(d)}`} checked={!B.isOff(d)} onChange={(e) => enable("device", i, e.target.checked)} />,
              <Input key="id" name="ID" type="int" lazy width={70} value={d.id} onCommit={(v) => setId(i, v)} />,
              <Input key="slave" name="Slave ID" type="int" width={70} value={d.slave} onCommit={(v) => set(i, "slave", v)} />,
              <Input key="host" name="Host" width={140} value={d.host} onCommit={(v) => set(i, "host", v)} />,
              <Input key="port" name="Port" type="int" width={80} value={d.port} onCommit={(v) => set(i, "port", v)} />,
              <Input key="model" name="Model or label" width={190} value={d.model} onCommit={(v) => set(i, "model", v)} />,
              <Input key="group" name="Group" width={100} value={d.group} onCommit={(v) => set(i, "group", v)} />,
              <Pick key="tpl" name="Template" width={150} value={d.tpl_id} options={templates} onPick={(v) => set(i, "tpl_id", Number(v))} />,
              <Tick
                key="tel"
                name={`Send ${B.deviceName(d)} to telemetry`}
                checked={!!d.telemetry}
                onChange={(e) => edit((doc) => {
                  if (e.target.checked) doc.modbus.devices[i].telemetry = { every_s: TELEMETRY_S };
                  else delete doc.modbus.devices[i].telemetry;
                })}
              />,
              d.telemetry && <Input key="every" name="Telemetry interval in seconds" type="int" width={90} value={d.telemetry.every_s} onCommit={(v) => edit((doc) => { doc.modbus.devices[i].telemetry.every_s = v; })} />,
              <React.Fragment key="acts">
                <Small onClick={() => edit((doc) => { doc.modbus.devices.push({ ...copy(d), ...free() }); })}>Clone</Small>
                <Remove label={`Delete ${B.deviceName(d)}`} onClick={() => remove(i)} />
              </React.Fragment>,
            ]}
          />
        ))}
      </Rows>
    </Panel>
  );
}

function Templates({ m, edit, ask, toast, rulesUsing }) {
  const askId = (title, okText, value, make) =>
    ask({
      title,
      okText,
      input: { label: "Template ID (a number)", value },
      onOk: (text) => {
        const id = text.trim();
        if (!/^[1-9]\d{0,8}$/.test(id)) return "Enter a whole number.";
        if (m.templates[id]) return `Template ${id} already exists.`;
        edit((doc) => { doc.modbus.templates[id] = make(); });
      },
    });
  const newBlock = () => ({ addr: 0, count: 2, type: "register", map: {} });
  const usersOf = (id) => m.devices.filter((d) => String(d.tpl_id) === id).map(B.deviceName);
  const remove = (id) => {
    const users = usersOf(id);
    if (users.length) ask({ title: `Template ${id} is in use`, text: `These devices use it: ${users.join(", ")}. Give them another template first.` });
    else ask({ title: `Delete template ${id}?`, text: "Its blocks are deleted too. The names stay in the list.", okText: "Delete", onOk: () => edit((doc) => { delete doc.modbus.templates[id]; }) });
  };
  return (
    <>
      <Head hint="A template lists the values of one device model. Each block is one read: where it starts, how many, and what kind.">
        <Add onClick={() => askId("Add template", "Add", B.nextId([100, ...Object.keys(m.templates)]), () => [newBlock()])}>Add template</Add>
      </Head>
      {!count(m.templates) && <Panel><Rows empty="No templates yet." /></Panel>}
      {Object.entries(m.templates).map(([id, blocks]) => (
        <Panel key={id}>
          <Head title={`Template ${id}`} hint={usersOf(id).length ? `Used by ${usersOf(id).join(", ")}` : "Not used by a device"}>
            <Small onClick={() => edit((doc) => { doc.modbus.templates[id].push(newBlock()); })}>Add block</Small>
            <Small onClick={() => askId(`Clone template ${id}`, "Clone", B.nextId(Object.keys(m.templates)), () => copy(blocks))}>Clone</Small>
            <Small color="error" onClick={() => remove(id)}>Delete</Small>
          </Head>
          {blocks.map((b, i) => <Block key={i} {...{ m, edit, ask, toast, rulesUsing, tpl: id, b, i }} />)}
          {!blocks.length && <Hint>No blocks yet.</Hint>}
        </Panel>
      ))}
    </>
  );
}

function Block({ m, edit, ask, toast, rulesUsing, tpl, b, i }) {
  const kind = B.BLOCKS[b.type];
  const onoff = kind && kind.onoff;
  const names = Object.entries(m.keys).sort((x, y) => x[1].localeCompare(y[1], undefined, { numeric: true }));
  const label = (k) => m.keys[k] || `key ${k}`;
  const block = (doc) => doc.modbus.templates[tpl][i];
  const set = (field, value) => edit((doc) => { block(doc)[field] = value; });
  const setCell = (k, n, value) => edit((doc) => { block(doc).map[k][n] = value; });

  const setType = (type) =>
    edit((doc) => {
      const x = block(doc);
      x.type = type;
      if (B.BLOCKS[type].onoff) Object.values(x.map).forEach((a) => a.splice(1, 4, 1, "uint8", 1, 0)); // an ON/OFF value is always read as it is
    });
  const setData = (k, type) =>
    edit((doc) => {
      const a = block(doc).map[k];
      a[2] = type;
      a[1] = type === "string" ? 4 : B.words(type);
      if (type === "string") { a[3] = 1; a[4] = 0; }
    });

  const addNames = () =>
    ask({
      title: "Add names to this block",
      okText: "Add",
      input: { label: "One name, or several separated by commas", placeholder: "door_1, door_2, door_3", suggest: Object.values(m.keys) },
      onOk: (text) => {
        const wanted = text.split(",").map(B.cleanName).filter(Boolean);
        const taken = wanted.find((n) => Object.keys(b.map).some((k) => sameName(m.keys[k] || "", n)));
        if (taken) return `${taken} is already in this block.`;
        if (!wanted.length) return NO_NAME;
        edit((doc) => {
          const x = block(doc);
          for (const id of nameIds(doc.modbus, text)) {
            const next = Object.values(x.map).reduce((n, a) => Math.max(n, a[0] + (onoff ? 1 : size(a))), 0);
            x.map[id] = [next, 1, onoff ? "uint8" : "int16", 1, 0];
            x.count = Math.max(x.count, next + 1);
          }
        });
      },
    });
  const cloneName = (k) =>
    ask({
      title: `Clone ${label(k)}`,
      okText: "Clone",
      input: { label: "Name for the copy", suggest: Object.values(m.keys) },
      onOk: (text) => {
        const n = B.cleanName(text);
        if (!n) return NO_NAME;
        if (Object.keys(b.map).some((x) => sameName(m.keys[x] || "", n))) return `${n} is already in this block.`;
        edit((doc) => {
          const x = block(doc);
          const a = x.map[k];
          const step = onoff ? 1 : size(a);
          x.map[nameIds(doc.modbus, n)[0]] = [a[0] + step, ...a.slice(1)];
          x.count = Math.max(x.count, a[0] + step * 2);
        });
      },
    });
  const removeName = (k) => {
    const devices = m.devices.filter((d) => String(d.tpl_id) === tpl).map((d) => d.id);
    const used = rulesUsing((x) => x.src === "modbus" && devices.includes(x.dev) && String(x.key) === k);
    if (used) ask({ title: `${label(k)} is in use`, text: `Change these rules first: ${used}.` });
    else edit((doc) => { delete block(doc).map[k]; });
  };
  const remove = () => {
    const n = count(b.map);
    const go = () => edit((doc) => { doc.modbus.templates[tpl].splice(i, 1); });
    if (n) ask({ title: "Delete this block?", text: `It has ${n} name${n > 1 ? "s" : ""}. Rules that use them will be listed as a problem.`, okText: "Delete", onOk: go });
    else go();
  };

  return (
    <Panel inner>
      <Fields>
        <Pick label="Block type" width={220} value={b.type} options={BLOCK_OPTIONS} onPick={setType} />
        <Input label="Start address" type="int" width={120} value={b.addr} onCommit={(v) => set("addr", v)} />
        <Input label="Count" type="int" width={90} value={b.count} onCommit={(v) => set("count", v)} />
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, ml: "auto" }}>
          <Small onClick={addNames}>Add names</Small>
          <Small onClick={() => { edit((doc) => { doc.modbus.templates[tpl].splice(i + 1, 0, { ...copy(b), addr: b.addr + b.count, map: {} }); }); toast("Cloned the block after this one, without its names."); }}>Clone block</Small>
          <Small color="error" onClick={remove}>Delete block</Small>
        </Box>
      </Fields>
      <Hint sx={{ mt: 1, mb: 2 }}>{kind ? kind.hint : ""}</Hint>
      <Rows
        minWidth={onoff ? 420 : 820}
        head={onoff ? ["Name", "Offset", ""] : ["Name", "Offset", "Length", "Data type", "Multiplier", "Add", ""]}
        empty="No names in this block yet."
      >
        {Object.entries(b.map)
          .sort((x, y) => x[1][0] - y[1][0])
          .map(([k, a]) => (
            <Row
              key={k}
              cells={[
                <Pick key="name" name="Name" width={200} value={k} options={names.filter(([id]) => id === k || !(id in b.map))} onPick={(id) => edit((doc) => { const { map } = block(doc); map[id] = map[k]; delete map[k]; })} />,
                <Input key="offset" name={`${label(k)} offset`} type="int" width={80} value={a[0]} onCommit={(v) => setCell(k, 0, v)} />,
                ...(onoff
                  ? []
                  : [
                      <Input key="length" name={`${label(k)} length`} type="int" width={80} value={a[1]} onCommit={(v) => setCell(k, 1, v)} />,
                      <Pick key="type" name={`${label(k)} data type`} width={110} value={a[2]} options={TYPE_OPTIONS} onPick={(v) => setData(k, v)} />,
                      a[2] === "string" ? <Hint key="mul">2 letters per register</Hint> : <Input key="mul" name={`${label(k)} multiplier`} type="num" width={100} value={a[3]} onCommit={(v) => setCell(k, 3, v)} />,
                      a[2] === "string" ? "" : <Input key="add" name={`${label(k)} add`} type="num" width={100} value={a[4]} onCommit={(v) => setCell(k, 4, v)} />,
                    ]),
                <React.Fragment key="acts">
                  <Small onClick={() => cloneName(k)}>Clone</Small>
                  <Remove label={`Remove ${label(k)}`} onClick={() => removeName(k)} />
                </React.Fragment>,
              ]}
            />
          ))}
      </Rows>
    </Panel>
  );
}

function Names({ m, edit, ask, toast }) {
  const usedIn = (id) => Object.entries(m.templates).filter(([, blocks]) => blocks.some((b) => id in b.map)).map(([t]) => t).join(", ");
  const rename = (id, name) => {
    if (Object.entries(m.keys).some(([k, n]) => k !== id && sameName(n, name))) toast(`The name ${name} is already in the list.`);
    else edit((doc) => { doc.modbus.keys[id] = name; });
  };
  const remove = (id) => {
    if (usedIn(id)) ask({ title: `${m.keys[id]} is in use`, text: `Remove it from template ${usedIn(id)} first.` });
    else edit((doc) => { delete doc.modbus.keys[id]; });
  };
  const add = () =>
    ask({
      title: "Add names",
      okText: "Add",
      input: { label: "One name, or several separated by commas" },
      onOk: (text) => {
        if (!text.split(",").some((n) => B.cleanName(n))) return NO_NAME;
        edit((doc) => { nameIds(doc.modbus, text); });
      },
    });
  return (
    <Panel>
      <Head hint="One shared list of names. The file stores the number, and rules and telemetry show the name. Renaming here renames it everywhere.">
        <Add onClick={add}>Add names</Add>
      </Head>
      <Rows head={["ID", "Name", "Used in", ""]} empty="No names yet.">
        {Object.entries(m.keys).map(([id, n]) => (
          <Row
            key={id}
            cells={[
              id,
              <Input key="name" name={`Name ${id}`} type="name" lazy width={260} value={n} onCommit={(v) => rename(id, v)} />,
              <Hint key="used">{usedIn(id) ? `Template ${usedIn(id)}` : "Not used"}</Hint>,
              <Remove key="del" label={`Delete ${n}`} onClick={() => remove(id)} />,
            ]}
          />
        ))}
      </Rows>
    </Panel>
  );
}
