import { createContext, useContext } from "react";

/* What every part of the builder can use: toast(text) shows a short message, ask(question) opens a dialog (see AskDialog). */
export const UiContext = createContext({ toast: () => {}, ask: () => {} });
export const useUi = () => useContext(UiContext);

export function download(text, name, type = "text/plain") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text + "\n"], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* Returns a promise of true or false. A page opened from a file may not have clipboard access, so there is a second way. */
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const t = document.createElement("textarea");
    t.value = text;
    document.body.append(t);
    t.select();
    const ok = document.execCommand("copy");
    t.remove();
    return ok;
  }
}
