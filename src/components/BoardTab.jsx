import React, { useState } from "react";
import * as B from "../core/core.js";
import { pinUses, renamePin, renamePinInForm } from "../core/edit.js";
import { Head, Hint, Input, Panel, Remove, Row, Rows, Small } from "./fields.jsx";

const HINTS = {
  digital_in: "ON or OFF, for example a door switch.",
  analog_in: "A changing voltage, for example a fuel sensor. Real value = reading × multiplier + add.",
  one_wire_in: "A 1-wire sensor, for example temperature. Real value = reading × multiplier + add. The unit's parameter list has no 1-wire pin, so ask the hardware team for its name.",
  digital_out: "Switched ON or OFF by a rule, for example a hooter.",
};

export default function BoardTab({ doc, edit, ask, toast, patchRuleForm }) {
  const [added, setAdded] = useState(""); // the new pin: its name is ready to be typed over
  const all = Object.values(doc.board).flat();

  const add = (k) => {
    const { prefix, scale } = B.ONBOARD[k];
    let n = 1;
    while (all.some((x) => x.pin === prefix + n || x.name === prefix + n)) n++;
    edit((d) => { d.board[k].push({ pin: prefix + n, name: prefix + n, ...(scale ? { mul: 1, add: 0 } : {}) }); });
    setAdded(prefix + n);
  };
  const rename = (k, i, field, value) => {
    const x = doc.board[k][i];
    if (all.some((y) => y !== x && y[field].toLowerCase() === value.toLowerCase())) {
      toast(`${value} is already in the list.`);
      return;
    }
    edit((d) => {
      if (field === "pin") renamePin(d, k, i, value);
      else d.board[k][i].name = value;
    });
    if (field === "pin") patchRuleForm((form) => renamePinInForm(form, x.pin, value));
  };
  const remove = (k, i) => {
    const x = doc.board[k][i];
    const used = pinUses(doc, x.pin);
    if (used) ask({ title: `${x.name} is in use`, text: `Change these first: ${used}.` });
    else edit((d) => { d.board[k].splice(i, 1); });
  };

  return (
    <>
      <Head hint="What is wired to the unit itself. The names here appear in the Rules tab." />
      {Object.entries(B.ONBOARD).map(([k, o]) => (
        <Panel key={k}>
          <Head title={o.label} hint={HINTS[k]}>
            <Small onClick={() => add(k)}>Add {o.label}</Small>
          </Head>
          <Rows minWidth={620} head={["Pin", "Name", ...(o.scale ? ["Multiplier", "Add"] : []), "Used in", ""]} empty="None yet.">
            {doc.board[k].map((x, i) => (
              <Row
                key={i}
                cells={[
                  <Input key="pin" name="Pin" type="name" lazy mono maxLength={B.LIMIT.pin} width={140} value={x.pin} onCommit={(v) => rename(k, i, "pin", v)} />,
                  <Input key="name" name="Name" type="name" lazy width={240} autoFocus={x.pin === added} onFocus={(e) => x.pin === added && e.target.select()} value={x.name} onCommit={(v) => rename(k, i, "name", v)} />,
                  ...(o.scale
                    ? [
                        <Input key="mul" name="Multiplier" type="num" width={110} value={x.mul} onCommit={(v) => edit((d) => { d.board[k][i].mul = v; })} />,
                        <Input key="add" name="Add" type="num" width={110} value={x.add} onCommit={(v) => edit((d) => { d.board[k][i].add = v; })} />,
                      ]
                    : []),
                  <Hint key="used">{pinUses(doc, x.pin) || "Not used"}</Hint>,
                  <Remove key="del" label={`Delete ${x.name}`} onClick={() => remove(k, i)} />,
                ]}
              />
            ))}
          </Rows>
        </Panel>
      ))}
    </>
  );
}
