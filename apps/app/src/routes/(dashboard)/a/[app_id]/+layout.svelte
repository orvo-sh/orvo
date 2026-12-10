<script lang="ts">
  import * as Chat from "$lib/chat";
  import * as LeftRail from "$lib/left-rail";
  import * as RightRail from "$lib/right-rail";
  import * as Sidebar from "@repo/components/ui/sidebar";
  import type { LayoutData } from "./$types";
  import { AppSidebar } from "./_components/app-sidebar";
  import TrialStatus from "./_components/trial-status.svelte";

  let {
    children,
    data,
  }: {
    children: import("svelte").Snippet;
    data: LayoutData;
  } = $props();

  let trialBannerVisible = $state(false);
</script>

<Chat.Provider appId={data.currentApp.id}>
  <RightRail.Provider>
    <div class="flex h-dvh max-h-dvh w-full flex-col overflow-hidden">
      <TrialStatus
        bind:bannerVisible={trialBannerVisible}
        billingStatus={data.billingSummary?.billingStatus ?? null}
        billingActionLabel={data.billingSummary?.billingActionLabel ??
          "Add billing details"}
        canManageBilling={data.billingSummary?.canManageBilling ?? false}
        trialEnded={data.billingSummary?.trialEnded ?? false}
        hasPaymentMethod={data.billingSummary?.hasPaymentMethod ?? null}
        trialEnd={data.billingSummary?.trialEnd ?? null}
        paymentGraceEnd={data.billingSummary?.paymentGraceEnd ?? null}
        billingHref={`/a/${data.currentApp.id}/settings/billing`}
      />
      <LeftRail.Provider>
        <AppSidebar
          activeOrganizationId={data.activeOrganizationId}
          billingSummary={data.billingSummary}
          organizations={data.organizations}
          user={data.user}
          {trialBannerVisible}
        />
        <Sidebar.Inset class="flex h-full min-h-0 flex-col overflow-hidden">
          <div class="flex h-full min-h-0 min-w-0 flex-1">
            <div class="flex min-h-0 min-w-0 flex-1 flex-col">
              {@render children()}
            </div>
            <Chat.Rail />
          </div>
        </Sidebar.Inset>
        <RightRail.Host />
      </LeftRail.Provider>
    </div>
  </RightRail.Provider>
</Chat.Provider>
