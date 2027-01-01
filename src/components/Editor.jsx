/* All the tabs, the preview and the dialogs around one project. `doc` is the project, see core.js, and is never changed in place.
 * The IoBuilder component and the standalone page both use this. */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Box, Portal, Snackbar, Tab, Tabs } from "@mui/material";
import * as B from "../core/core.js";
import { TABS, unsavedForms } from "../core/config.js";
import { isChanged, stamp } from "../core/canForm.js";
import { rulesUsing } from "../core/edit.js";
import AskDialog from "./AskDialog.jsx";
import BoardTab from "./BoardTab.jsx";
import CanTab from "./CanTab.jsx";
import ModbusTab from "./ModbusTab.jsx";
import ParamsTab from "./params.jsx";
import Preview from "./Preview.jsx";
import RulesTab from "./RulesTab.jsx";
import { Lines, Small } from "./fields.jsx";
import { UiContext } from "./ui.js";

const copy = (x) => JSON.parse(JSON.stringify(x));
const SCREENS = { modbus: ModbusTab, can: CanTab, board: BoardTab, rules: RulesTab };
const FORM = { can: "can", rules: "rule" }; // the tabs with a form of their own

const SIDE = { xs: 2, md: 3 }; // space at the sides of the page

/* start, actions: what the page adds above the tabs and behind the buttons. They get { ask, toast, replace, unsaved }.
 * lost: ids of passwords to type again. sticky: keeps the tabs in view while scrolling. */
export default function Editor({ doc, onDoc, startTab = "connections", lost = [], start, actions, preview, onPreview, onUnsaved, sticky }) {
  const [tab, setTab] = useState(startTab);
  const [forms, setForms] = useState({ can: null, rule: null }); // the open CAN message and rule, until they are saved
  const [question, setQuestion] = useState(null);
  const [message, setMessage] = useState(null);

  const latest = useRef(doc);
  latest.current = doc;
  const put = (next) => {
    latest.current = next; // two changes in one click build on each other
    onDoc(next);
  };
  const edit = (change) => {
    const next = copy(latest.current);
    change(next);
    put(next);
  };

  const ui = useMemo(() => ({ toast: (text) => setMessage({ text, id: Date.now() }), ask: (q) => setQuestion({ ...q, id: Date.now() + Math.random() }) }), []);
  const { toast, ask } = ui;

  const problems = useMemo(() => B.check(doc), [doc]);
  const errors = problems.filter((p) => p.level === "error");
  const unsaved = unsavedForms(forms);
  const unsavedText = unsaved.join();
  useEffect(() => { if (onUnsaved) onUnsaved(unsavedText ? unsavedText.split(",") : []); }, [unsavedText]); // eslint-disable-line react-hooks/exhaustive-deps

  /* Another project takes the place of this one. */
  const replace = (next, text, notes = []) => {
    setForms({ can: null, rule: null });
    put(next);
    toast(text);
    if (notes.length) ask({ title: "Imported, with notes", list: notes });
  };

  const setForm = (name) => (form) => setForms((f) => ({ ...f, [name]: form }));
  /* Keeps an open rule in step with a change made in another tab, without calling it a change by the user. */
  const patchRuleForm = (change) =>
    setForms((f) => {
      if (!f.rule) return f;
      const next = change(f.rule);
      return { ...f, rule: isChanged(f.rule) ? next : stamp(next) };
    });

  /* Enables or disables a device (by its place in the list) or a CAN message (by its uid). Rules that use it are disabled
   * with it, after asking. They stay disabled when it comes back: the user decides which ones to start again. */
  const enable = (what, id, on) => {
    const find = (d) => (what === "device" ? d.modbus.devices[id] : d.can.find((m) => m.uid === id));
    const x = find(doc);
    const name = what === "device" ? B.deviceName(x) : x.label;
    const next = copy(doc);
    if (on) {
      const waiting = doc.rules.filter((r) => B.disabledIn(doc, r).includes(name));
      delete find(next).on;
      put(next);
      const free = waiting.filter((r) => !B.disabledIn(next, r).length).map((r) => r.name);
      toast(`Enabled ${name}.${free.length ? ` You can now enable ${free.join(", ")} in the Rules tab.` : ""}`);
      return;
    }
    find(next).on = false;
    const stop = next.rules.filter((r) => !B.isOff(r) && B.disabledIn(next, r).includes(name));
    if (!stop.length) {
      put(next);
      return;
    }
    const many = stop.length > 1;
    ask({
      title: `Disable ${name}?`,
      text: many ? `${stop.length} rules use it and will be disabled too:` : "A rule uses it and will be disabled too:",
      list: stop.map((r) => r.name),
      note: `You can enable ${many ? "these rules" : "this rule"} again only after ${name} is enabled.`,
      okText: many ? "Disable all" : "Disable both",
      onOk: () => {
        next.rules = next.rules.map((r) => (stop.includes(r) ? B.switchOff(r) : r));
        put(next);
        patchRuleForm((form) => (stop.some((r) => r.id === form.id) ? { ...form, on: false } : form));
      },
    });
  };

  const importText = () =>
    ask({
      title: "Import",
      text: "Choose or paste one of these: an IO Builder file (replaces everything), a unit's own config or a *set,158 command (adds its CAN lists), a Modbus Builder config (replaces the Modbus tab), or CAN tool strings (added to the CAN tab).",
      okText: "Import",
      input: { label: "Text to import", multiline: true, file: true, placeholder: '{ "schema": 1, … }' },
      onOk: (text) => {
        try {
          const { project, what, notes } = B.importText(text, latest.current);
          replace(project, `${what}.`, notes);
        } catch (e) {
          return e.message;
        }
      },
    });

  const open = (id) => {
    setTab(id);
    if (sticky) window.scrollTo(0, 0);
  };
  const extra = { ask, toast, replace, unsaved };
  const Screen = SCREENS[tab];
  const shared = { doc, edit, ask, toast, enable, patchRuleForm, rulesUsing: (test) => rulesUsing(doc, test) };
  const page = sticky ? { maxWidth: preview ? 1800 : 1440, mx: "auto" } : {}; // the header and the page below it stay in line
  const buttons = (
    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, ml: "auto", py: 0.5 }}>
      <Small onClick={importText}>Import</Small>
      <Small aria-pressed={!!preview} onClick={() => onPreview(!preview)}>Preview JSON</Small>
      {actions && actions(extra)}
    </Box>
  );
  return (
    <UiContext.Provider value={ui}>
      <Box component={sticky ? "header" : "div"} sx={{ mb: 3, borderBottom: 1, borderColor: "divider", ...(sticky && { position: { md: "sticky" }, top: 0, zIndex: "appBar", px: SIDE, pt: 2, backgroundColor: "background.paper" }) }}>
        <Box sx={page}>
          {start && (
            <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 2, mb: 1 }}>
              {start(extra)}
              {buttons}
            </Box>
          )}
          <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 2 }}>
            <Tabs value={tab} onChange={(e, v) => open(v)} variant="scrollable" allowScrollButtonsMobile aria-label="Sections" sx={{ minWidth: 0, maxWidth: "100%", ml: start ? -2 : 0 }}>
              {TABS.map(([id, label]) => {
                const n = errors.filter((e) => e.tab === id).length;
                return <Tab key={id} value={id} label={n ? <span>{label} <Box component="b" sx={{ color: "error.main" }}>{n} to fix</Box></span> : label} sx={{ textTransform: "none", fontSize: 14, fontWeight: 600, minWidth: 0, px: 2 }} />;
              })}
            </Tabs>
            {!start && buttons}
          </Box>
        </Box>
      </Box>
      <Box sx={{ display: "grid", gap: 3, alignItems: "start", gridTemplateColumns: preview ? { xs: "minmax(0, 1fr)", lg: "minmax(0, 1fr) minmax(380px, 32%)" } : "minmax(0, 1fr)", ...page, ...(sticky && { px: SIDE, pb: 4 }) }}>
        <Box component={sticky ? "main" : "div"} sx={{ minWidth: 0, containerType: "inline-size" }}>
          {!preview && !!errors.length && !forms[FORM[tab]] && (
            <Alert severity="error" sx={{ mb: 3 }}>
              <Lines list={errors.map((p) => p.text)} />
            </Alert>
          )}
          {Screen ? <Screen {...shared} form={forms[FORM[tab]]} setForm={setForm(FORM[tab])} /> : <ParamsTab key={tab} section={tab} doc={doc} edit={edit} lost={lost} />}
        </Box>
        {preview && <Preview {...{ doc, problems, unsaved }} onTab={open} onClose={() => onPreview(false)} />}
      </Box>
      {question && <AskDialog key={question.id} question={question} onClose={() => setQuestion((q) => (q === question ? null : q))} />}
      <Portal>
        <Snackbar key={message?.id} open={!!message} message={message?.text} autoHideDuration={4500} onClose={(e, why) => why !== "clickaway" && setMessage(null)} anchorOrigin={{ vertical: "bottom", horizontal: "center" }} />
      </Portal>
    </UiContext.Provider>
  );
}
