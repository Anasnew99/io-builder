/* The setup as JSON, with what needs fixing above it. Passwords are dots here. Copy and Download use the real ones. */
import React, { useDeferredValue, useMemo, useState } from "react";
import { Alert, Box, Button, Paper, Typography } from "@mui/material";
import * as B from "../core/core.js";
import { TABS } from "../core/config.js";
import { Hint, Pick, Small } from "./fields.jsx";
import { copyText, download, useUi } from "./ui.js";

const STRINGS = { js: ".js", c: ".h", raw: ".txt" }; // the CAN tool's outputs, and their file types
const PARTS = [["all", "Whole file"], ...TABS.map(([id, label]) => [id, `${label} only`]), ["js", "CAN strings, JS Array"], ["c", "CAN strings, C Header"], ["raw", "CAN strings, Raw Lines"]];
const SECRETS = B.P.PARAMS.filter((d) => d.secret);

export const fileName = (doc, suffix = "", type = ".json") => (doc.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "site") + suffix + type;

function textOf(doc, part, real) {
  if (STRINGS[part]) return B.canStrings(doc, part);
  const file = real ? B.toFile(doc) : B.hideSecrets(B.toFile(doc));
  return B.format(part === "all" ? file : file[part] || {});
}

export default function Preview({ doc, problems, unsaved, onTab, onClose }) {
  const { toast } = useUi();
  const [part, setPart] = useState("all");
  const later = useDeferredValue(doc); // typing stays smooth with a long file
  const text = useMemo(() => textOf(later, part), [later, part]);
  const hasSecrets = SECRETS.some((d) => doc.params[d.section][d.name] !== undefined);

  const copy = async () => toast(!(await copyText(textOf(doc, part, true))) ? "Could not copy. Select the text and copy it by hand." : hasSecrets ? "Copied, with the real passwords." : "Copied.");
  const save = () => {
    const name = fileName(doc, part === "all" ? "" : STRINGS[part] ? "-can" : `-${part}`, STRINGS[part]);
    download(textOf(doc, part, true), name, STRINGS[part] ? "text/plain" : "application/json");
    toast(`Exported ${name}.`);
  };

  return (
    <Paper component="aside" aria-label="JSON preview" variant="outlined" sx={{ p: 2.5, borderRadius: 2, minWidth: 0 }}>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, alignItems: "center", mb: 1.5 }}>
        <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 700, mr: "auto" }}>JSON preview</Typography>
        <Button type="button" size="small" sx={{ textTransform: "none", mr: -0.75 }} onClick={onClose}>Close</Button>
      </Box>
      <Box sx={{ display: "flex", gap: 1, alignItems: "center", mb: 2 }}>
        <Box sx={{ flex: 1, minWidth: 0 }}><Pick name="Part to show" value={part} options={PARTS} onPick={setPart} /></Box>
        <Small onClick={copy}>Copy</Small>
        <Small onClick={save}>Download</Small>
      </Box>
      {hasSecrets && <Hint sx={{ mb: 1.5 }}>Passwords are shown as dots here. Copy, Download and Export contain the real ones.</Hint>}
      {!!unsaved.length && <Alert severity="warning" sx={{ mb: 1 }}>Your changes to the open {unsaved.join(" and ")} are not in this preview yet. Press Save to add them.</Alert>}
      {problems.map((p, i) => (
        <Alert key={i} severity={p.level === "error" ? "error" : "warning"} sx={{ mb: 1, py: 0, cursor: "pointer" }} action={<Button type="button" size="small" color="inherit" onClick={() => onTab(p.tab)}>Show</Button>}>
          {p.text}
        </Alert>
      ))}
      {!problems.length && <Hint sx={{ mb: 1.5 }}>No problems found.</Hint>}
      <Box component="pre" tabIndex={0} sx={{ m: 0, p: 1.5, overflow: "auto", maxHeight: "70vh", fontSize: 12.5, lineHeight: 1.5, backgroundColor: "action.hover", borderRadius: 1 }}>
        <Coloured text={text} />
      </Box>
    </Paper>
  );
}

const TOKEN = /("(?:\\.|[^"\\])*")(\s*:)?|(-?\b\d+(?:\.\d+)?(?:e[-+]?\d+)?\b)/g;
const Coloured = React.memo(function Coloured({ text }) {
  const out = [];
  let at = 0;
  for (const m of text.matchAll(TOKEN)) {
    if (m.index > at) out.push(text.slice(at, m.index));
    out.push(<Box component="span" key={m.index} sx={{ color: m[3] ? "warning.main" : m[2] ? "primary.main" : "success.main" }}>{m[3] || m[1]}</Box>);
    if (m[2]) out.push(m[2]);
    at = m.index + m[0].length;
  }
  return [...out, text.slice(at)];
});
