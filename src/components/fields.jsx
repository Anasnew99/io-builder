/* Small inputs and tables shared by the tabs. */
import React, { useEffect, useRef, useState } from "react";
import { Alert, Box, Button, Checkbox, FormControlLabel, IconButton, MenuItem, Paper, SvgIcon, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography } from "@mui/material";
import * as B from "../core/core.js";
import { num } from "../core/canForm.js";
import { useUi } from "./ui.js";

const hex = (v) => v.replace(/[^0-9a-fA-F]/g, "").toUpperCase();
const READ = {
  int: (v) => (/^\s*\d+\s*$/.test(v) ? Number(v) : undefined),
  sint: (v) => (/^\s*-?\d+\s*$/.test(v) ? Number(v) : undefined), // may be negative
  num: (v) => (Number.isFinite(num(v)) ? num(v) : undefined),
  name: (v) => B.cleanName(v) || undefined,
  hex,
  canid: hex,
  text: (v) => v,
  trimmed: (v) => v.trim(),
};
export const FIELD = { "& .MuiInputBase-root, & .MuiInputLabel-root": { fontSize: 14 } }; // the same size as the text around it
const BUTTON = { textTransform: "none", whiteSpace: "nowrap", minHeight: 32, px: 1.5 };
const KEYBOARD = { int: "numeric", sint: "numeric", num: "decimal" };

/* A text field that hands over only valid values. What is typed stays visible until the field is left.
 * `lazy` waits for that moment, for values that other parts of the project refer to.
 * `optional` hands over undefined when the field is emptied. `after` is shown behind the text, inside the field. */
export function Input({ value, type = "text", lazy, optional, secret, onCommit, label, name, width, mono, maxLength, inputMode, after, onBlur, ...rest }) {
  const { toast } = useUi();
  const [typed, setTyped] = useState(null);
  const read = (v) => (optional && v.trim() === "" ? { value: undefined } : READ[type](v) === undefined ? null : { value: READ[type](v) });
  const bad = typed !== null && !read(typed);
  const leave = () => {
    if (typed !== null) {
      if (bad) toast(type === "name" ? "Use letters, numbers and _ in a name." : "Enter a number.");
      else if (lazy && read(typed).value !== value) onCommit(read(typed).value);
      else if (type === "canid" && typed) onCommit(typed.padStart(typed.length > 3 ? 8 : 3, "0"));
      setTyped(null);
    }
    if (onBlur) onBlur();
  };
  return (
    <TextField
      size="small"
      variant="outlined"
      type={secret ? "password" : "text"}
      label={label}
      error={bad}
      value={typed ?? String(value ?? "")}
      onChange={(e) => {
        const v = type === "hex" || type === "canid" ? hex(e.target.value) : e.target.value;
        setTyped(v);
        if (!lazy && read(v)) onCommit(read(v).value);
      }}
      onBlur={leave}
      sx={{ ...FIELD, width: width || "100%" }}
      slotProps={{
        inputLabel: { shrink: true },
        input: after ? { endAdornment: after } : undefined,
        htmlInput: {
          "aria-label": label || name,
          maxLength,
          autoComplete: secret ? "new-password" : "off",
          spellCheck: false,
          inputMode: inputMode || KEYBOARD[type],
          style: mono ? { fontFamily: "monospace" } : undefined,
        },
      }}
      {...rest}
    />
  );
}
/* A dropdown. `options` is a list of [value, label]. A stored value that is not in the list stays visible. */
export function Pick({ value, options, onPick, label, name, width, disabled }) {
  const now = String(value ?? "");
  const known = options.some(([v]) => String(v) === now);
  return (
    <TextField
      select
      size="small"
      variant="outlined"
      label={label}
      value={now}
      disabled={disabled}
      onChange={(e) => onPick(e.target.value)}
      sx={{ ...FIELD, width: width || "100%" }}
      slotProps={{ inputLabel: { shrink: true }, select: { displayEmpty: true, SelectDisplayProps: { "aria-label": label || name } } }}
    >
      {!known && (
        <MenuItem value={now} disabled={now === ""}>
          {now === "" ? "Choose" : `${now} (missing)`}
        </MenuItem>
      )}
      {options.map(([v, text]) => (
        <MenuItem key={v} value={String(v)}>
          {text}
        </MenuItem>
      ))}
    </TextField>
  );
}

export const Hint = ({ children, sx }) => (
  <Typography variant="body2" component="div" sx={{ color: "text.secondary", ...sx }}>
    {children}
  </Typography>
);

/* A heading with an explanation, and buttons on the right. `small` is for a heading inside a list of settings. */
export const Head = ({ title, hint, small, children }) => (
  <Box sx={{ display: "flex", flexWrap: "wrap", columnGap: 3, rowGap: 1.5, alignItems: hint ? "flex-start" : "center", mb: 2 }}>
    <Box sx={{ flex: "1 1 280px", minWidth: 0 }}>
      {title && <Typography variant={small ? "body2" : "subtitle1"} component="h3" sx={{ fontWeight: small ? 600 : 700, lineHeight: 1.5 }}>{title}</Typography>}
      {hint && <Hint sx={{ mt: title ? 0.25 : 0, maxWidth: "90ch" }}>{hint}</Hint>}
    </Box>
    {children && <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>{children}</Box>}
  </Box>
);

/* A box around one subject. `inner` is for a box inside another one. */
export const Panel = ({ children, inner, sx }) => (
  <Paper
    variant="outlined"
    sx={{
      ...(inner && { backgroundColor: "background.default" }),
      p: inner ? 2 : 2.5,
      mb: inner ? 2 : 3,
      borderRadius: inner ? 1.5 : 2,
      "& > :last-child": { mb: 0 },
      ...sx,
    }}
  >
    {children}
  </Paper>
);

export const Small = ({ sx, ...props }) => <Button type="button" size="small" variant="outlined" sx={{ ...BUTTON, ...sx }} {...props} />;
export const Add = ({ sx, ...props }) => <Button type="button" size="small" variant="contained" disableElevation sx={{ ...BUTTON, ...sx }} {...props} />;

export const Remove = ({ label, onClick }) => (
  <IconButton type="button" size="small" color="error" aria-label={label} title={label} onClick={onClick}>
    <SvgIcon fontSize="small">
      <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM8 9h8v10H8V9zm7.5-5-1-1h-5l-1 1H5v2h14V4z" />
    </SvgIcon>
  </IconButton>
);

/* The first column lines up with the heading above the table. The last one holds the buttons and stays in view when the
 * table is wider than its box. It needs the colour of that box, whatever the theme makes it, so everything in between inherits it. */
const CELL = {
  px: 1,
  py: 1,
  "&:first-of-type": { pl: 0 },
  "&:last-of-type": { pr: 0, pl: 2, position: "sticky", right: 0, zIndex: 1, backgroundColor: "inherit" },
};

/* `head` is a list of titles. `rows` are <Row>s. */
export const Rows = ({ head, minWidth, empty, children }) =>
  React.Children.count(children) ? (
    <TableContainer sx={{ scrollbarWidth: "thin", backgroundColor: "inherit" }}>
      <Table size="small" sx={{ minWidth, backgroundColor: "inherit", "& thead, & tbody, & tr": { backgroundColor: "inherit" }, "& tbody tr:last-of-type td": { borderBottom: 0 } }}>
        <TableHead>
          <TableRow>
            {head.map((h, i) => (
              <TableCell key={i} sx={{ ...CELL, pt: 0, fontSize: 13, fontWeight: 600, whiteSpace: "nowrap", color: "text.secondary" }}>
                {h}
              </TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>{children}</TableBody>
      </Table>
    </TableContainer>
  ) : (
    <Hint sx={{ py: 2, px: 2, textAlign: "center", border: "1px dashed", borderColor: "divider", borderRadius: 1 }}>{empty}</Hint>
  );

/* `cells` is a list of contents. The first one, with the tick box, and the last one, with the buttons, are never dimmed. */
export const Row = ({ cells, off }) => (
  <TableRow>
    {cells.map((c, i) => {
      const last = i === cells.length - 1;
      return (
        <TableCell key={i} sx={CELL}>
          {last ? <Box sx={{ display: "flex", gap: 1, alignItems: "center", justifyContent: "flex-end" }}>{c}</Box> : <Box sx={{ opacity: off && i ? 0.5 : 1 }}>{c}</Box>}
        </TableCell>
      );
    })}
  </TableRow>
);

/* A tick box whose square lines up with the text above and below it. */
export const Tick = ({ label, name, ...props }) => {
  const box = <Checkbox size="small" sx={{ p: 0.5, ml: -0.5 }} inputProps={{ "aria-label": name }} {...props} />;
  return label ? <FormControlLabel sx={{ m: 0, display: "flex", width: "fit-content" }} control={box} label={<Typography variant="body2" sx={{ ml: 0.5 }}>{label}</Typography>} /> : box;
};

/* Fields next to each other, on more lines when there is no room. */
export const Fields = ({ children, sx }) => <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2, alignItems: "center", ...sx }}>{children}</Box>;

/* What has to be fixed before a form can be saved. It scrolls into view, because Save can be far below it. */
export function Errors({ list }) {
  const box = useRef(null);
  useEffect(() => {
    if (list.length) box.current.scrollIntoView({ block: "center" });
  }, [list]);
  return list.length ? (
    <Alert ref={box} severity="error" sx={{ mb: 3 }}>
      Please fix this before saving:
      <Lines list={list} />
    </Alert>
  ) : null;
}

export const Lines = ({ list }) => (
  <ul style={{ margin: 0, paddingLeft: 18 }}>
    {[...new Set(list)].map((x) => (
      <li key={x}>{x}</li>
    ))}
  </ul>
);

export const Mono = ({ children }) => <span style={{ fontFamily: "monospace", fontSize: 13, overflowWrap: "anywhere" }}>{children}</span>;
