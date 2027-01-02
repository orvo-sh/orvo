import { mount } from "svelte";
import "./app.css";
import App from "./App.svelte";

if (new URLSearchParams(window.location.search).get("theme") === "dark") {
  document.documentElement.classList.add("dark");
}

mount(App, { target: document.getElementById("app")! });
