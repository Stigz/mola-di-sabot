import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./App";
import { Perspektive } from "./perspektive/Perspektive";
import "./styles.css";

// The public roadmap lives on its own route, without the app's navigation.
const isPerspektive = window.location.pathname.replace(/\/$/, "").endsWith("/perspektive");

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>{isPerspektive ? <Perspektive /> : <App />}</React.StrictMode>,
);

