import React, { useEffect, useRef, useState } from "react";
import { Alert } from "@mui/material";
import Editor from "./components/Editor.jsx";
import { Lines } from "./components/fields.jsx";
import { closeConfig, openConfig } from "./core/config.js";

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const open = (config) => {
  try {
    return { ...openConfig(config), error: "" };
  } catch (e) {
    return { doc: null, notes: [], error: e.message };
  }
};

/* The whole builder. It fills the width it is given and takes the colours of the Material UI theme around it.
 *
 * value       the config, the same object as an exported file. Any part may be missing. Leave it out to start empty.
 * onChange    called with (config, { unsaved }) after every change. `unsaved` lists the forms that are open with changes
 *             that are not in the config yet: "CAN message", "rule", both or none.
 * defaultTab  the tab to open on: connections, device, modbus, can, board, rules or power. */
export default function IoBuilder({ value, onChange, defaultTab = "connections" }) {
  const [state, setState] = useState(() => open(value));
  const [preview, setPreview] = useState(false);
  const [turn, setTurn] = useState(0); // a config from outside starts the screens afresh
  const known = useRef(value); // what was last received or handed over
  const unsaved = useRef([]);

  useEffect(() => {
    if (same(value, known.current)) return;
    known.current = value;
    unsaved.current = [];
    setState(open(value));
    setTurn((n) => n + 1);
  }, [value]);

  const tell = (doc) => {
    known.current = closeConfig(doc);
    if (onChange) onChange(known.current, { unsaved: unsaved.current });
  };

  if (state.error) return <Alert severity="error">{state.error}</Alert>;
  return (
    <>
      {!!state.notes.length && (
        <Alert severity="warning" sx={{ mb: 2 }} onClose={() => setState({ ...state, notes: [] })}>
          <Lines list={state.notes} />
        </Alert>
      )}
      <Editor
        key={turn}
        doc={state.doc}
        startTab={defaultTab}
        preview={preview}
        onPreview={setPreview}
        onDoc={(doc) => {
          setState((s) => ({ ...s, doc }));
          tell(doc);
        }}
        onUnsaved={(list) => {
          if (same(list, unsaved.current)) return;
          unsaved.current = list;
          tell(state.doc);
        }}
      />
    </>
  );
}
