import React from "react";
import { createRoot } from "react-dom/client";
import { CssBaseline, ThemeProvider, createTheme } from "@mui/material";
import * as B from "../core/core.js";
import App from "./App.jsx";

const theme = createTheme({
  palette: {
    mode: "dark",
    primary: { main: "#8b8ef9", contrastText: "#0b0f19" },
    background: { default: "#0b0f19", paper: "#131a29" },
    success: { main: "#6ee7b7" },
    warning: { main: "#fbbf6b" },
    error: { main: "#fb8585" },
  },
  typography: { fontFamily: "Inter, system-ui, 'Segoe UI', Roboto, sans-serif", button: { textTransform: "none", fontWeight: 600 } },
  components: { MuiPaper: { styleOverrides: { root: { backgroundImage: "none" } } } },
});

/* examples.local.js is optional and not in the repository. It is a script next to the page, because a page opened from a file
 * cannot read a .json file. */
const loadLocal = () =>
  new Promise((done) => {
    const script = document.createElement("script");
    script.src = "examples.local.js";
    script.onload = script.onerror = done;
    document.head.append(script);
  });

function addLocal() {
  const local = window.IOB_LOCAL || {};
  if (local.unit) B.BOARD.name = local.unit;
  for (const x of (local.examples || []).slice().reverse()) {
    try {
      const make = () => B.importText(JSON.stringify(x.file), B.empty()).project;
      make();
      B.EXAMPLES.unshift({ id: x.id, label: x.label, make });
    } catch (e) {
      console.warn(`examples.local.js: "${x.label}" was left out. ${e.message}`);
    }
  }
}

loadLocal().then(() => {
  addLocal();
  createRoot(document.getElementById("root")).render(
    <ThemeProvider theme={theme}>
      <CssBaseline enableColorScheme />
      <App />
    </ThemeProvider>
  );
});
