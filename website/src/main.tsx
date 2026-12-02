import "@fontsource/cinzel/400.css";
import "@fontsource/cinzel/700.css";
import "@fontsource/cinzel/900.css";
import "@fontsource/unifrakturmaguntia/400.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "../../src/styles.css";
import "./showcase.css";
import ShowcaseApp from "./ShowcaseApp";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ShowcaseApp />
  </StrictMode>,
);
