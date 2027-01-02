import type { Capabilities } from "$lib/server/capabilities";
import type { createServerContainer } from "$lib/server/container";
import type { Session, User } from "better-auth";

declare global {
  interface Window {
    sey?: {
      init: (options: { workspaceId: string }) => Promise<void>;
      submitFeedback: (options: {
        description: string;
        attachments?: File[];
      }) => Promise<{ id: string }>;
      identify: (payload: {
        id: string;
        name?: string | null;
        email?: string | null;
        image?: string | null;
      }) => Promise<void>;
    };
  }

  type Nullable<T> = T | null;

  namespace App {
    interface PageData {
      capabilities: Capabilities;
      deployment: { ingestBaseUrl: string; selfHosted: boolean };
    }
    interface PageState {
      newAlertRule?: boolean;
      dashboardDraftOrigin?: "manual" | "template" | "scout" | "duplicate";
      createWithScout?: "dashboard" | "alert_rule";
    }
    interface Locals {
      container: ReturnType<typeof createServerContainer>;
      auth?: {
        session: Session & {
          activeOrganizationId?: string | null;
        };
        user: User;
      };
    }
  }
}

export {};
