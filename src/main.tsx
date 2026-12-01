import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

// Fonts are bundled so the app works offline.
import "@fontsource/unifrakturmaguntia/400.css";
import "@fontsource/cinzel/400.css";
import "@fontsource/cinzel/700.css";
import "@fontsource/cinzel/900.css";

import App from "./App";
import { isTauri } from "./ipc";
import "./styles.css";

if (!isTauri) document.body.classList.add("browser-preview");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
