import { mount } from "svelte";
import "./app.css";
import Showcase from "./showcase.svelte";

if (new URLSearchParams(window.location.search).get("theme") === "dark") {
  document.documentElement.classList.add("dark");
}

mount(Showcase, { target: document.getElementById("app")! });
