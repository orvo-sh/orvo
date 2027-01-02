import { writable } from "svelte/store";

const deploymentMarkersStore = writable(true);
const provideDeploymentMarkers = () => deploymentMarkersStore;
const useDeploymentMarkers = () => deploymentMarkersStore;

export { provideDeploymentMarkers, useDeploymentMarkers };
