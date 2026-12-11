import { technologyNames } from "$lib/telemetry/technology";
import type { ServiceNode } from "./types";

const serviceIdentityLabel = (service: ServiceNode) =>
  service.technology
    ? technologyNames[service.technology]
    : service.kind === "database"
      ? "Database"
      : service.kind === "messaging"
        ? "Messaging"
        : service.kind === "external"
          ? "External API"
          : "Service";

export { serviceIdentityLabel };
