import { getContext, setContext } from "svelte";
import { writable } from "svelte/store";

const deploymentMarkersCookieName = "orvo-deployment-markers";
const preferenceKey = Symbol("deployment-markers");

const resolveDeploymentMarkers = (value?: string | null) => value !== "off";

const provideDeploymentMarkers = (initialValue: boolean) => {
  const store = writable(initialValue);
  const preference = {
    subscribe: store.subscribe,
    set: (visible: boolean) => {
      document.cookie = `${deploymentMarkersCookieName}=${visible ? "on" : "off"}; Path=/; Max-Age=31536000; SameSite=Lax${window.location.protocol === "https:" ? "; Secure" : ""}`;
      store.set(visible);
    },
  };
  setContext(preferenceKey, preference);
  return preference;
};

const useDeploymentMarkers = () =>
  getContext<ReturnType<typeof provideDeploymentMarkers>>(preferenceKey);

export {
  deploymentMarkersCookieName,
  resolveDeploymentMarkers,
  provideDeploymentMarkers,
  useDeploymentMarkers,
};
