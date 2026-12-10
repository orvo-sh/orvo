import { mount } from "svelte";
import "./app.css";
import Showcase from "./showcase.svelte";

mount(Showcase, { target: document.getElementById("app")! });
