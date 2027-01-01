import React, { useState } from "react";
import { Alert, Box, Typography } from "@mui/material";
import * as B from "../core/core.js";
import { changeLine, choices, disabledInForm, formToRule, narrow, newRule, newThen, newWhen, ruleToForm } from "../core/ruleForm.js";
import { stamp } from "../core/canForm.js";
import { Add, Errors, Head, Hint, Input, Panel, Pick, Remove, Row, Rows, Small, Tick } from "./fields.jsx";

const ONOFF = [["1", "ON"], ["0", "OFF"]];
const SEVERAL = "*";

export default function RulesTab({ doc, edit, ask, toast, form, setForm }) {
  if (form) return <RuleForm {...{ doc, edit, ask, toast, form, setForm }} />;
  const setOn = (i, on) =>
    edit((d) => {
      if (on) delete d.rules[i].on;
      else d.rules[i] = B.switchOff(d.rules[i]);
    });
  const duplicate = (r) => {
    setForm({ ...ruleToForm(doc, r), id: newRule(doc).id, isNew: true, name: `${r.name} copy`, before: "" });
    toast("This is a copy. Change it, then save.");
  };
  return (
    <Panel>
      <Head title="Rules" hint="When an input meets a condition, do something.">
        <Add onClick={() => setForm(stamp(newRule(doc)))}>Add rule</Add>
      </Head>
      <Rows minWidth={820} head={["Enabled", "Name", "When", "Then", ""]} empty="No rules yet. Set up the Modbus or CAN values first, then add a rule.">
        {doc.rules.map((r, i) => {
          const text = B.describeRule(doc, r);
          const off = B.disabledIn(doc, r);
          return (
            <Row
              key={r.id}
              off={B.isOff(r)}
              cells={[
                <Tick key="on" name={`Enable ${r.name}`} checked={!B.isOff(r)} disabled={B.isOff(r) && !!off.length} onChange={(e) => setOn(i, e.target.checked)} />,
                <React.Fragment key="name">
                  <b>{r.name}</b>
                  {!!off.length && <Hint>Enable {off.join(" and ")} first</Hint>}
                </React.Fragment>,
                text.when,
                text.then,
                <React.Fragment key="acts">
                  <Small onClick={() => setForm(stamp(ruleToForm(doc, r)))}>Edit</Small> <Small onClick={() => duplicate(r)}>Duplicate</Small>
                  <Remove label={`Delete ${r.name}`} onClick={() => ask({ title: "Delete this rule?", text: r.name, okText: "Delete", onOk: () => edit((d) => { d.rules.splice(i, 1); }) })} />
                </React.Fragment>,
              ]}
            />
          );
        })}
      </Rows>
    </Panel>
  );
}

function RuleForm({ doc, edit, ask, toast, form: r, setForm }) {
  const [errors, setErrors] = useState([]);
  const set = (part) => setForm({ ...r, ...part });
  const setLine = (list, i, line) => set({ [list]: r[list].map((x, n) => (n === i ? line : x)) });
  const off = disabledInForm(doc, r);

  const chooseSeveral = (i) => {
    const line = r.when[i];
    ask({
      title: "Choose names",
      text: "Each name you tick becomes its own line.",
      okText: "Add lines",
      ticks: choices(doc, line).names.map((q) => [q.id, q.name]),
      ticked: line.id ? [line.id] : [],
      onOk: (ids) => {
        if (!ids.length) return "Tick at least one name.";
        set({ when: r.when.flatMap((x, n) => (n === i ? ids.map((id) => narrow(doc, { ...line, id })) : [x])) });
      },
    });
  };

  const save = () => {
    const { rule, errors: list } = formToRule(doc, r);
    setErrors(list);
    if (list.length) return;
    edit((d) => {
      const i = d.rules.findIndex((x) => x.id === rule.id);
      if (r.isNew || i < 0) d.rules.push(rule);
      else d.rules[i] = rule;
    });
    setForm(null);
    const stopped = r.on !== false && B.isOff(rule) ? ` It is disabled, because it uses something that is disabled: ${B.disabledIn(doc, rule).join(", ")}.` : "";
    toast(`Saved ${rule.name}.${stopped}`);
  };

  /* The dropdowns that say which input or output. */
  const pickers = (list, i, write) => {
    const line = r[list][i];
    const c = choices(doc, line, write);
    const change = (field) => (value) => (value === SEVERAL ? chooseSeveral(i) : setLine(list, i, changeLine(doc, line, field, value, write)));
    const nothing = c.grouped
      ? !c.groups.length && `No ${line.fn === "can" ? "Broadcast Filter with values" : "device with this type"}`
      : line.fn && line.fn !== "send" && !c.names.length && (line.fn === "canframe" ? "No Write Frames in the CAN tab" : "None in the Onboard I/O tab");
    return (
      <>
        <Pick label={write ? "Write to" : "Read from"} width={250} value={line.fn} options={(write ? B.WRITE : B.READ).map((f) => [f.id, f.label])} onPick={change("fn")} />
        {c.grouped && !!c.groups.length && <Pick label="Device" width={240} value={line.group} options={c.groups} onPick={change("group")} />}
        {!nothing && line.fn && line.fn !== "send" && (!c.grouped || line.group) && (
          <Pick
            label="Name"
            width={220}
            value={line.id}
            options={[
              ...c.names.map((q) => [q.id, q.name + (q.pin && q.pin !== q.name ? ` (${q.pin})` : q.off && !c.grouped ? " (disabled)" : "")]),
              ...(!write && c.names.length > 1 ? [[SEVERAL, "Choose several…"]] : []),
            ]}
            onPick={change("id")}
          />
        )}
        {nothing && <Hint>{nothing}</Hint>}
      </>
    );
  };

  const condition = (w, i) => {
    const q = choices(doc, w).point;
    const f = B.AGG[w.agg];
    const by = (x) => (x && typeof x === "object" ? x[q.kind] : x); // some labels depend on the type of value
    const put = (field) => (value) => setLine("when", i, { ...w, [field]: value });
    const last = w.agg === "last";
    const onoff = q && q.onoff && last;
    const text = q && q.kind === "text" && last;
    const ops = text ? Object.entries(B.TEXT_OPS) : Object.entries(B.OPS).filter(([op]) => !f.seconds || op === ">" || op === ">=");
    return (
      <Panel inner key={i}>
        <Line onRemove={() => set({ when: r.when.filter((x, n) => n !== i) })} label="Remove line">{pickers("when", i, false)}</Line>
        {q && (
          <>
            <Line sx={{ mt: 2.5 }}>
              <Pick label="Aggregation function" width={260} value={w.agg} options={Object.entries(B.AGG).filter(([, x]) => x.kinds.includes(q.kind)).map(([id, x]) => [id, x.label])} onPick={(v) => setLine("when", i, changeLine(doc, w, "agg", v, false))} />
              {f.wanted && <Input label="Text to count" width={150} maxLength={B.LIMIT.text} value={w.wanted} onCommit={put("wanted")} />}
              {!last && !f.seconds && <Input label="Min points" width={110} placeholder="1" value={w.points} onCommit={put("points")} />}
              {!last && !f.seconds && <Input label="Within (seconds)" width={140} placeholder="60" value={w.time} onCommit={put("time")} />}
              {!onoff && <Pick label="Compare" width={text ? 180 : 100} value={w.op} options={ops} onPick={put("op")} />}
              {!(text && B.noValue(w.op)) &&
                (onoff ? (
                  <Pick label={by(f.value)} width={110} value={w.value} options={ONOFF} onPick={put("value")} />
                ) : (
                  <Input label={by(f.value)} width={150} placeholder={text ? "text" : f.seconds ? "60" : "number"} maxLength={text ? B.LIMIT.text : undefined} value={w.value} onCommit={put("value")} />
                ))}
              {last && <Input label="For (seconds)" width={130} placeholder="0" value={w.time} onCommit={put("time")} />}
            </Line>
            <Hint sx={{ mt: 1.5 }}>{[by(f.info), f.more].filter(Boolean).join(" ")}</Hint>
          </>
        )}
      </Panel>
    );
  };

  const action = (t, i) => {
    const q = choices(doc, t, true).point;
    const put = (field) => (value) => setLine("then", i, { ...t, [field]: value });
    return (
      <Panel inner key={i}>
        <Line onRemove={() => set({ then: r.then.filter((x, n) => n !== i) })} label="Remove action">
          {pickers("then", i, true)}
          {t.fn === "send" && <Hint>Sends the values in this rule.</Hint>}
          {q && t.fn === "canframe" && (
            <>
              <Input label="Repeat every (s)" width={140} placeholder="once" value={t.every} onCommit={put("every")} />
              <Pick label="When it ends" width={220} value={t.end} options={[["", "Send nothing"], ...choices(doc, t, true).names.map((x) => [x.id, `Send ${x.name}${x.off ? " (disabled)" : ""}`])]} onPick={put("end")} />
            </>
          )}
          {q && t.fn !== "canframe" && (q.onoff ? (
            <>
              <Pick label="Set to" width={110} value={t.value} options={ONOFF} onPick={put("value")} />
              <Pick label="When it ends" width={170} value={t.back} options={[["", "Leave as it is"], ...ONOFF]} onPick={put("back")} />
            </>
          ) : (
            <>
              <Input label="Set to" width={110} placeholder="number" value={t.value} onCommit={put("value")} />
              <Input label="When it ends" width={170} placeholder="leave as it is" value={t.back} onCommit={put("back")} />
            </>
          ))}
        </Line>
      </Panel>
    );
  };

  return (
    <>
      <Head title={r.isNew ? "Add rule" : "Edit rule"}>
        <Small onClick={() => setForm(null)}>Back without saving</Small>
        <Add onClick={save}>Save rule</Add>
      </Head>
      <Errors list={errors} />
      {!!off.length && <Alert severity="warning" sx={{ mb: 3 }}>This rule uses something that is disabled: {off.join(", ")}. It will be saved as disabled.</Alert>}
      <Panel>
        <Input label="Name" width={320} maxLength={60} placeholder="Door open too long" autoFocus={!!r.isNew} value={r.name} onCommit={(name) => set({ name })} />
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, mt: 4, mb: 2 }}>
          <Typography sx={{ fontWeight: 700 }}>When</Typography>
          <Pick name="All or any" width={90} value={r.match} options={[["all", "all"], ["any", "any"]]} onPick={(match) => set({ match })} />
          <Typography>of these are true</Typography>
        </Box>
        {r.when.map(condition)}
        <Small onClick={() => set({ when: [...r.when, r.when.length ? { ...r.when[r.when.length - 1], id: "" } : newWhen()] })}>Add line</Small>
        <Typography sx={{ fontWeight: 700, mt: 4, mb: 2 }}>Then</Typography>
        {r.then.map(action)}
        <Small onClick={() => set({ then: [...r.then, newThen()] })}>Add action</Small>
      </Panel>
    </>
  );
}

const Line = ({ children, onRemove, label, sx }) => (
  <Box sx={{ display: "flex", alignItems: "center", gap: 1, ...sx }}>
    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2, alignItems: "center", flex: 1, minWidth: 0 }}>{children}</Box>
    {onRemove && <Remove label={label} onClick={onRemove} />}
  </Box>
);
