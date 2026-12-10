import { getContext, setContext, type Snippet } from "svelte";

class LeftRailState {
  #panel = $state<{
    ownerPath: string;
    owner: symbol;
    content: Snippet;
    actions?: Snippet;
    title: () => string;
    onclose: () => void;
  } | null>(null);

  #getPath: () => string;

  constructor(getPath: () => string) {
    this.#getPath = getPath;
  }

  get active() {
    return this.#panel?.ownerPath === this.#getPath() ? this.#panel : null;
  }

  show = (panel: Omit<NonNullable<LeftRailState["active"]>, "ownerPath">) => {
    this.#panel = { ...panel, ownerPath: this.#getPath() };
  };

  clear = (owner: symbol) => {
    if (this.#panel?.owner === owner) this.#panel = null;
  };
}

const key = Symbol("app-left-rail");
const setLeftRail = (getPath: () => string) =>
  setContext(key, new LeftRailState(getPath));
const useLeftRail = () => getContext<LeftRailState | undefined>(key);

export { setLeftRail, useLeftRail };
