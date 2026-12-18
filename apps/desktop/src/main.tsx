import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AppProviders } from "./layouts/app-providers";
import { blockFileDrops } from "./lib/block-file-drops";
import { createAppRouter } from "./router";
import "./styles.css";

blockFileDrops(window);

const root = document.getElementById("root");
const router = createAppRouter();

if (!root) {
  throw new Error("Missing root element");
}

createRoot(root).render(
  <StrictMode>
    <AppProviders>
      <RouterProvider router={router} />
    </AppProviders>
  </StrictMode>,
);
