import { Instrument } from "$lib/instrumentation";
import { createCompleteNavigation } from "./methods/complete-navigation";
import { createResolveNavigation } from "./methods/resolve-navigation";

@Instrument({ prefix: "scoutNavigation" })
class ScoutNavigationService {
  private resolveNavigationMethod: ReturnType<typeof createResolveNavigation>;
  private completeNavigationMethod: ReturnType<typeof createCompleteNavigation>;

  constructor(dependencies: Parameters<typeof createResolveNavigation>[0]) {
    const logger = dependencies.logger.child("ScoutNavigationService");
    this.resolveNavigationMethod = createResolveNavigation({
      ...dependencies,
      logger,
    });
    this.completeNavigationMethod = createCompleteNavigation({
      db: dependencies.db,
      usage: dependencies.usage,
      logger,
    });
  }
  async resolveNavigation(
    ...args: Parameters<ReturnType<typeof createResolveNavigation>>
  ) {
    return this.resolveNavigationMethod(...args);
  }

  async completeNavigation(
    ...args: Parameters<ReturnType<typeof createCompleteNavigation>>
  ) {
    return this.completeNavigationMethod(...args);
  }
}

export * from "./schema";
export { ScoutNavigationService };
