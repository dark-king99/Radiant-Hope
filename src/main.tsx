import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./app-pages.css";
import "./policies.css";
import "./storefront-pages.css";
import "./cinema.css";

if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
  document.documentElement.classList.add("motion-on");
}

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("The storefront root element is missing.");

createRoot(rootElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
