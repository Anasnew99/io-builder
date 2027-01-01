/* The standalone page: the editor with a site name, examples and export, and the work saved in the browser. */
import React, { useEffect, useState } from "react";
import { TextField, Typography } from "@mui/material";
import * as B from "../core/core.js";
import Editor from "../components/Editor.jsx";
import { fileName } from "../components/Preview.jsx";
import { Add, FIELD, Small } from "../components/fields.jsx";
import { download } from "../components/ui.js";
import { labelOf, load, save, stillLost } from "./storage.js";

const first = () => load() || { doc: B.EXAMPLES[0].make(), lost: [] };

export default function App() {
  const [started] = useState(first);
  const [doc, setDoc] = useState(started.doc);
  const [lost, setLost] = useState(started.lost);
  const [preview, setPreview] = useState(typeof started.open === "boolean" ? started.open : window.innerWidth >= 1400);
  const [canSave, setCanSave] = useState(true);
  const missing = stillLost(doc, lost);

  useEffect(() => { setCanSave(save(doc, preview, lost)); }, [doc, preview, lost]);

  const start = () => (
    <>
      <Typography variant="h6" component="h1" sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>IO Builder</Typography>
      <SiteName name={doc.name} onName={(name) => setDoc((d) => ({ ...d, name }))} />
    </>
  );

  const actions = ({ ask, toast, replace, unsaved }) => {
    const swap = (next, text) => { setLost([]); replace(next, text); };
    const clear = () => ask({ title: "Start a new site?", text: "This clears every tab. Export the JSON first if you want to keep it.", okText: "Clear everything", onOk: () => swap(B.empty(), "Started a new site.") });
    const example = () =>
      ask({
        title: "Load an example",
        text: "This replaces what is in every tab. Export the JSON first if you want to keep it.",
        okText: "Load example",
        input: { label: "Example", value: B.EXAMPLES[0].id, options: B.EXAMPLES.map((x) => [x.id, x.label]) },
        onOk: (id) => swap(B.EXAMPLES.find((x) => x.id === id).make(), "Loaded the example."),
      });
    const write = () => {
      download(B.format(B.toFile(doc)), fileName(doc), "application/json");
      toast(`Exported ${fileName(doc)}.`);
    };
    const exportFile = () => {
      const errors = B.check(doc).filter((p) => p.level === "error").map((p) => p.text);
      const text = [
        unsaved.length && `You have an unsaved ${unsaved.join(" and an unsaved ")}. It will not be in the file.`,
        missing.length && `These were filled in before, but passwords are forgotten when the browser tab is closed. They will not be in the file: ${missing.map(labelOf).join(", ")}.`,
        errors.length && "The firmware would refuse or misread this file:",
      ].filter(Boolean);
      if (!text.length) write();
      else ask({ title: "Before you export", text: text.join(" "), list: errors, okText: "Export anyway", onOk: write });
    };
    return (
      <>
        <Small onClick={clear}>New</Small>
        <Small onClick={example}>Load example</Small>
        <Add onClick={exportFile}>Export JSON</Add>
        {!canSave && <Typography variant="body2" color="error">This browser cannot save your work. Export the JSON before you close the page.</Typography>}
      </>
    );
  };

  return <Editor sticky startTab="modbus" {...{ doc, start, actions, preview }} lost={missing} onDoc={setDoc} onPreview={setPreview} />;
}

/* The name may be empty while it is typed. */
function SiteName({ name, onName }) {
  const [typed, setTyped] = useState(null);
  return (
    <TextField
      size="small"
      label="Site"
      value={typed ?? name}
      onChange={(e) => {
        setTyped(e.target.value);
        onName(e.target.value.trim() || "New site");
      }}
      onBlur={() => setTyped(null)}
      sx={{ ...FIELD, width: 220 }}
      slotProps={{ htmlInput: { maxLength: 60, autoComplete: "off" } }}
    />
  );
}
