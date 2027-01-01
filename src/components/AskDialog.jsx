/* One dialog for every question: a confirmation, a text to enter, a choice, or a list to tick. */
import React, { useId, useState } from "react";
import { Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, TextField, Typography } from "@mui/material";
import { FIELD } from "./fields.jsx";

/* input: { label, value, placeholder, multiline, options: [[value, label]], suggest: [text], file: true for a file button }
 * question: { title, text, list, okText, note, input, ticks: [[id, label]], ticked: [id], onOk }
 * onOk gets the text or the ticked ids, and returns an error text to keep the dialog open. Without okText there is only Close. */
export default function AskDialog({ question, onClose }) {
  const { title, text, list, note, okText, input, ticks, onOk } = question;
  const id = useId();
  const [value, setValue] = useState(input ? String(input.value ?? "") : "");
  const [ticked, setTicked] = useState(question.ticked || []);
  const [problem, setProblem] = useState("");
  const ok = () => {
    const wrong = onOk && onOk(ticks ? ticked : value);
    if (wrong) setProblem(wrong);
    else onClose();
  };
  const all = ticks && ticks.map(([id]) => id);
  return (
    <Dialog open onClose={onClose} maxWidth={input?.multiline ? "sm" : "xs"} fullWidth>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        {text && <Typography variant="body2">{text}</Typography>}
        {list && (
          <ul>
            {list.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        )}
        {note && <Typography variant="body2">{note}</Typography>}
        {input?.file && (
          <Button component="label" size="small" variant="outlined" sx={{ mt: 2, textTransform: "none" }}>
            Choose a file
            <input
              hidden
              type="file"
              accept=".json,.txt,.h,.js,application/json,text/plain"
              onChange={async (e) => {
                const file = e.target.files[0];
                e.target.value = "";
                if (file) setValue(await file.text());
              }}
            />
          </Button>
        )}
        {input && (
          <TextField
            select={!!input.options}
            autoFocus
            fullWidth
            size="small"
            sx={{ ...FIELD, mt: 2 }}
            label={input.label}
            placeholder={input.placeholder}
            multiline={input.multiline}
            minRows={input.multiline ? 8 : undefined}
            maxRows={input.multiline ? 16 : undefined}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            slotProps={{ htmlInput: input.options ? {} : { list: input.suggest ? id : undefined, autoComplete: "off", spellCheck: false } }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !input.multiline && !input.options) {
                e.preventDefault();
                ok();
              }
            }}
          >
            {input.options?.map(([v, label]) => <MenuItem key={v} value={v}>{label}</MenuItem>)}
          </TextField>
        )}
        {input?.suggest && <datalist id={id}>{input.suggest.map((x) => <option key={x} value={x} />)}</datalist>}
        {ticks && (
          <>
            <FormControlLabel
              sx={{ display: "flex" }}
              control={<Checkbox checked={ticked.length === all.length} indeterminate={ticked.length > 0 && ticked.length < all.length} onChange={(e) => setTicked(e.target.checked ? all : [])} />}
              label="All"
            />
            {ticks.map(([id, label]) => (
              <FormControlLabel
                key={id}
                sx={{ display: "flex", pl: 2 }}
                control={<Checkbox checked={ticked.includes(id)} onChange={(e) => setTicked(all.filter((x) => (x === id ? e.target.checked : ticked.includes(x))))} />}
                label={label}
              />
            ))}
          </>
        )}
        {problem && (
          <Typography variant="body2" color="error" role="alert" sx={{ mt: 1 }}>
            {problem}
          </Typography>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button type="button" color="inherit" onClick={onClose}>
          {okText ? "Cancel" : "Close"}
        </Button>
        {okText && (
          <Button type="button" variant="contained" onClick={ok}>
            {okText}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
