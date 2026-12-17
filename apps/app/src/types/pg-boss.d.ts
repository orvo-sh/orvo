declare module "pg-boss" {
  class PgBoss {
    constructor(options: { connectionString: string; migrate?: boolean });
    on(event: "error", handler: (error: Error) => void): void;
    start(): Promise<this>;
    stop(options?: { graceful?: boolean; timeout?: number }): Promise<void>;
    createQueue(name: string): Promise<void>;
    schedule(
      name: string,
      cron: string,
      data?: object | null,
      options?: { key?: string },
    ): Promise<void>;
    work(
      name: string,
      handler: (jobs: Array<{ id: string; data: unknown }>) => Promise<void>,
    ): Promise<string>;
    send(
      name: string,
      data?: object | null,
      options?: {
        singletonKey?: string;
        retryLimit?: number;
        retryDelay?: number;
      },
    ): Promise<string | null>;
  }

  export { PgBoss };
}
