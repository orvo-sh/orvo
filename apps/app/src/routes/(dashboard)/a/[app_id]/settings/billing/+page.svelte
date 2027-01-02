<script lang="ts">
  import { track } from "@repo/analytics";
  import { page } from "$app/state";
  import {
    createBillingPortalCommand,
    getBillingStateQuery,
    updateOverageSettingsCommand,
  } from "$lib/api/billing.remote";
  import { PLANS } from "$lib/constants";
  import { Badge } from "@repo/components/ui/badge";
  import { Button } from "@repo/components/ui/button";
  import {
    Field,
    FieldDescription,
    FieldError,
    FieldLabel,
  } from "@repo/components/ui/field";
  import { Progress } from "@repo/components/ui/progress";
  import { Input } from "@repo/components/ui/input";
  import { Skeleton } from "@repo/components/ui/skeleton";
  import { Switch } from "@repo/components/ui/switch";
  import { toast } from "@repo/components/ui/sonner";
  import { formatBytes } from "@repo/utils";
  import {
    IconExternalLink,
    IconInfoCircleFilled,
    IconDeviceFloppy,
  } from "@tabler/icons-svelte";
  import { onMount } from "svelte";

  let loading = $state(true);
  let portalLoading = $state<"payment_method_update" | "manage" | null>(null);
  let overageSettingsLoading = $state(false);
  let error = $state("");
  let notice = $state("");
  let budgetErrors = $state({ ingest: "", scout: "" });
  let billingState = $state<
    | Extract<
        Awaited<ReturnType<typeof getBillingStateQuery>>,
        { success: true }
      >["data"]
    | null
  >(null);
  let ingestOverageEnabled = $state(false);
  let ingestOverageBudget = $state("");
  let scoutOverageEnabled = $state(false);
  let scoutOverageBudget = $state("");

  const canEditOverages = $derived(
    billingState?.canManageBilling && billingState.billingStatus === "active",
  );
  const settingsChanged = $derived(
    billingState !== null &&
      (ingestOverageEnabled !== billingState.ingestOverageEnabled ||
        scoutOverageEnabled !== billingState.scoutOverageEnabled ||
        (ingestOverageBudget.trim()
          ? Math.round(Number(ingestOverageBudget) * 100)
          : null) !== billingState.ingestOverageBudgetCents ||
        (scoutOverageBudget.trim()
          ? Math.round(Number(scoutOverageBudget) * 100)
          : null) !== billingState.scoutOverageBudgetCents),
  );
  const totalIngestedBytes = $derived(
    (billingState?.logsIngestedBytes ?? 0) +
      (billingState?.metricsIngestedBytes ?? 0) +
      (billingState?.tracesIngestedBytes ?? 0),
  );
  const ingestUsagePercent = $derived(
    billingState?.ingestLimitBytes
      ? Math.min(
          100,
          Math.round(
            (totalIngestedBytes / billingState.ingestLimitBytes) * 100,
          ),
        )
      : 0,
  );
  const ingestOverageBytes = $derived(
    Math.max(0, totalIngestedBytes - (billingState?.ingestLimitBytes ?? 0)),
  );
  const currentPlan = $derived(
    billingState?.billingPlan === "pro" ? PLANS.pro : null,
  );
  const ingestOverageCost = $derived(
    (ingestOverageBytes / Math.pow(1024, 3)) *
      (currentPlan?.overagePricePerGb ?? 0),
  );
  const scoutOverageCredits = $derived(
    Math.max(
      0,
      (billingState?.chatUsage?.usedCredits ?? 0) -
        (billingState?.chatUsage?.includedCredits ?? 0),
    ),
  );
  const scoutOverageCost = $derived(
    (scoutOverageCredits / 1_000) *
      (currentPlan?.scoutOveragePricePerThousandCredits ?? 0),
  );
  const signalRows = $derived(
    billingState
      ? [
          {
            signal: "Logs",
            usedBytes: billingState.logsIngestedBytes,
            retentionDays: billingState.logsRetentionDays,
          },
          {
            signal: "Metrics",
            usedBytes: billingState.metricsIngestedBytes,
            retentionDays: billingState.metricsRetentionDays,
          },
          {
            signal: "Traces",
            usedBytes: billingState.tracesIngestedBytes,
            retentionDays: billingState.tracesRetentionDays,
          },
        ]
      : [],
  );
  const formatDate = (date: Date | string | number) =>
    new Intl.DateTimeFormat(undefined, {
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(new Date(date));

  const formatCurrency = (value: number) =>
    new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);

  const loadBillingState = async () => {
    loading = true;
    error = "";

    try {
      const result = await getBillingStateQuery({});
      if (result.success === false) {
        error = result.error;
        loading = false;
        return;
      }

      billingState = result.data;
      ingestOverageEnabled = result.data.ingestOverageEnabled;
      ingestOverageBudget = result.data.ingestOverageBudgetCents
        ? String(result.data.ingestOverageBudgetCents / 100)
        : "";
      scoutOverageEnabled = result.data.scoutOverageEnabled;
      scoutOverageBudget = result.data.scoutOverageBudgetCents
        ? String(result.data.scoutOverageBudgetCents / 100)
        : "";
    } catch {
      error = "Could not load billing details. Try again.";
    } finally {
      loading = false;
    }
  };

  const saveOverageSettings = async () => {
    const ingestBudgetCents = ingestOverageBudget.trim()
      ? Math.round(Number(ingestOverageBudget) * 100)
      : null;
    const scoutBudgetCents = scoutOverageBudget.trim()
      ? Math.round(Number(scoutOverageBudget) * 100)
      : null;
    budgetErrors = {
      ingest:
        ingestBudgetCents !== null &&
        (!Number.isFinite(ingestBudgetCents) ||
          ingestBudgetCents < 100 ||
          ingestBudgetCents > 1_000_000)
          ? "Enter an amount from $1 to $10,000, or leave blank for no limit."
          : "",
      scout:
        scoutBudgetCents !== null &&
        (!Number.isFinite(scoutBudgetCents) ||
          scoutBudgetCents < 100 ||
          scoutBudgetCents > 1_000_000)
          ? "Enter an amount from $1 to $10,000, or leave blank for no limit."
          : "",
    };
    if (budgetErrors.ingest || budgetErrors.scout) return;

    overageSettingsLoading = true;
    try {
      const result = await updateOverageSettingsCommand({
        ingestOverageEnabled,
        ingestOverageBudgetCents: ingestBudgetCents,
        scoutOverageEnabled,
        scoutOverageBudgetCents: scoutBudgetCents,
      });
      if (!result.success) {
        toast.error(result.error);
        return;
      }

      if (billingState) {
        billingState = {
          ...billingState,
          ingestOverageEnabled,
          ingestOverageBudgetCents: ingestBudgetCents,
          scoutOverageEnabled,
          scoutOverageBudgetCents: scoutBudgetCents,
        };
      }
      toast.success("Overage settings saved.");
    } catch {
      toast.error("Could not save overage settings. Try again.");
    } finally {
      overageSettingsLoading = false;
    }
  };

  const openPortal = async (flow: "payment_method_update" | "manage") => {
    portalLoading = flow;
    error = "";
    notice = "";

    try {
      const result = await createBillingPortalCommand({
        appId: page.params.app_id!,
        flow,
      });
      if (result.success === false) {
        toast.error(result.error);
        portalLoading = null;
        return;
      }

      if ("checkoutCreated" in result.data && result.data.checkoutCreated) {
        track("checkout_started");
      }
      window.location.href = result.data.url;
    } catch {
      toast.error("Could not open billing. Try again.");
      portalLoading = null;
    }
  };

  onMount(() => {
    const checkoutState = page.url.searchParams.get("checkout");
    const onboarding = page.url.searchParams.get("onboarding");

    if (checkoutState === "success") {
      notice = "Billing checkout completed.";
    } else if (checkoutState === "cancelled") {
      notice = "Checkout cancelled. Your subscription has not changed.";
    } else if (onboarding === "1") {
      notice = "Add billing details to activate this organization.";
    }

    void loadBillingState();
  });
</script>

<div
  class="mx-auto flex w-full max-w-4xl flex-col gap-8 py-1"
  data-testid="billing-page"
>
  {#if notice}
    <div
      id="billing-success-banner"
      role="status"
      class="rounded-lg border bg-muted/50 px-4 py-3 text-sm"
    >
      {notice}
    </div>
  {/if}

  {#if error}
    <div
      id="billing-error-banner"
      role="alert"
      class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm"
    >
      <p class="text-destructive">{error}</p>
      <Button variant="outline" onclick={loadBillingState}>Try again</Button>
    </div>
  {/if}

  {#if loading}
    <div
      class="space-y-6"
      aria-busy="true"
      aria-label="Loading billing details"
    >
      <Skeleton class="h-48 w-full rounded-xl" />
      <div class="grid gap-4 md:grid-cols-2">
        <Skeleton class="h-64 w-full rounded-xl" />
        <Skeleton class="h-64 w-full rounded-xl" />
      </div>
      <Skeleton class="h-64 w-full rounded-xl" />
    </div>
  {:else if billingState}
    <section
      class="overflow-hidden rounded-xl border bg-card"
      aria-labelledby="subscription-heading"
    >
      <div class="flex flex-wrap items-start justify-between gap-5 p-5 sm:p-6">
        <div class="space-y-2">
          <div class="flex flex-wrap items-center gap-2">
            <h2
              id="subscription-heading"
              class="text-xl font-semibold tracking-tight"
            >
              {currentPlan ? "Pro plan" : "No active plan"}
            </h2>
            <Badge
              variant={billingState.billingStatus === "active"
                ? "secondary"
                : ["trialing", "canceled"].includes(
                      billingState.billingStatus ?? "",
                    )
                  ? "outline"
                  : "destructive"}
            >
              {billingState.trialEnded
                ? "Trial ended"
                : billingState.billingStatus === "trialing"
                  ? "Free trial"
                  : (billingState.billingStatus ?? "Inactive")
                      .replaceAll("_", " ")
                      .replace(/^./, (letter) => letter.toUpperCase())}
            </Badge>
          </div>
          <p class="text-sm text-muted-foreground">
            {#if currentPlan}<span class="font-medium text-foreground"
                >{formatCurrency(currentPlan.priceUsd)}</span
              >
              / month{billingState.billingStatus === "trialing"
                ? " after trial"
                : ""}{:else}Add billing details to activate this organization.{/if}
          </p>
          {#if billingState.inPaymentGrace && billingState.paymentGraceEnd}
            <p
              class="text-sm text-muted-foreground"
              data-testid="billing-grace-deadline"
            >
              Payment needs attention. Monitoring continues until {new Date(
                billingState.paymentGraceEnd,
              ).toLocaleString(undefined, {
                dateStyle: "medium",
                timeStyle: "short",
              })}.
            </p>
          {/if}
          {#if billingState.billingStatus === "trialing" && billingState.trialEnd}
            <p class="text-sm text-muted-foreground">
              Trial ends {formatDate(
                billingState.trialEnd,
              )}{billingState.hasPaymentMethod === false
                ? " · Add a payment method to continue after your trial."
                : ""}
            </p>
          {:else if billingState.currentPeriodStart && billingState.currentPeriodEnd}
            <p class="text-sm text-muted-foreground">
              {formatDate(billingState.currentPeriodStart)} – {formatDate(
                billingState.currentPeriodEnd,
              )}
            </p>
          {/if}
        </div>
        <div class="flex flex-col items-start gap-2 sm:items-end">
          <Button
            data-testid="billing-primary-action"
            loading={portalLoading !== null}
            disabled={!billingState.canManageBilling}
            onclick={() =>
              openPortal(
                billingState?.billingStatus === "active"
                  ? "manage"
                  : "payment_method_update",
              )}
          >
            <IconExternalLink data-slot="button-icon" />
            {billingState.billingStatus === "active"
              ? "Manage billing"
              : billingState.billingActionLabel}
          </Button>
          <p class="text-sm text-muted-foreground">
            {billingState.canManageBilling
              ? "Payments and invoices in Stripe"
              : "Only organization owners can manage billing."}
          </p>
        </div>
      </div>
      {#if billingState.billingStatus === "active" && currentPlan}
        <div
          class="grid gap-5 border-t bg-muted/30 p-5 sm:grid-cols-[1fr_auto] sm:items-end sm:p-6"
        >
          <dl class="grid gap-2 text-sm">
            <div class="flex justify-between gap-6 sm:max-w-sm">
              <dt class="text-muted-foreground">Pro subscription</dt>
              <dd class="tabular-nums">
                {formatCurrency(currentPlan.priceUsd)}
              </dd>
            </div>
            <div class="flex justify-between gap-6 sm:max-w-sm">
              <dt class="text-muted-foreground">Additional ingest</dt>
              <dd class="tabular-nums">{formatCurrency(ingestOverageCost)}</dd>
            </div>
            <div class="flex justify-between gap-6 sm:max-w-sm">
              <dt class="text-muted-foreground">Additional Scout credits</dt>
              <dd class="tabular-nums">{formatCurrency(scoutOverageCost)}</dd>
            </div>
          </dl>
          <div class="sm:text-right" data-testid="billing-estimated-total">
            <p class="text-sm text-muted-foreground">
              Estimated total this cycle
            </p>
            <p class="mt-1 text-3xl font-semibold tracking-tight tabular-nums">
              {formatCurrency(
                currentPlan.priceUsd + ingestOverageCost + scoutOverageCost,
              )}
            </p>
            <p class="mt-1 text-sm text-muted-foreground">
              Before taxes, discounts, and credits
            </p>
          </div>
        </div>
      {/if}
    </section>

    <section class="space-y-4" aria-labelledby="usage-heading">
      <div class="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="usage-heading" class="font-semibold">Usage this cycle</h2>
        {#if billingState.currentPeriodEnd}<p
            class="text-sm text-muted-foreground"
          >
            Resets {formatDate(billingState.currentPeriodEnd)}
          </p>{/if}
      </div>
      <div class="grid gap-4 md:grid-cols-2">
        {#each [{ id: "ingest", label: "Data ingest", used: totalIngestedBytes, included: billingState.ingestLimitBytes ?? 0, percent: ingestUsagePercent, overage: ingestOverageBytes, cost: ingestOverageCost }, ...(billingState.chatUsage ? [{ id: "scout", label: "Scout credits", used: billingState.chatUsage.usedCredits, included: billingState.chatUsage.includedCredits, percent: billingState.chatUsage.includedCredits ? Math.min(100, Math.round((billingState.chatUsage.usedCredits / billingState.chatUsage.includedCredits) * 100)) : 0, overage: scoutOverageCredits, cost: scoutOverageCost }] : [])] as usage (usage.id)}
          <div
            class="flex flex-col rounded-xl border bg-card p-5"
            data-testid={`billing-usage-${usage.id}`}
          >
            <h3 class="text-sm font-medium">{usage.label}</h3>
            <p class="mt-3 text-2xl font-semibold tracking-tight tabular-nums">
              {usage.id === "ingest"
                ? formatBytes(usage.used, "GB")
                : usage.used.toLocaleString()}
              <span class="text-sm font-normal text-muted-foreground"
                >/ {usage.id === "ingest"
                  ? formatBytes(usage.included, "GB")
                  : usage.included.toLocaleString()}</span
              >
            </p>
            <Progress
              class="mt-4 h-1.5"
              value={usage.percent}
              aria-label={`${usage.percent}% of included ${usage.label.toLowerCase()} used`}
            />
            <div
              class="mt-2 flex justify-between gap-2 text-sm text-muted-foreground tabular-nums"
            >
              <span>{usage.percent}% of allowance used</span>
              <span
                >{usage.id === "ingest"
                  ? formatBytes(Math.max(0, usage.included - usage.used), "GB")
                  : Math.max(0, usage.included - usage.used).toLocaleString()} remaining</span
              >
            </div>
            {#if usage.overage > 0}
              <p class="mt-3 rounded-md bg-muted px-3 py-2 text-sm">
                {usage.id === "ingest"
                  ? formatBytes(usage.overage, "GB")
                  : `${usage.overage.toLocaleString()} credits`} beyond allowance{billingState.billingStatus ===
                "active"
                  ? ` · ${formatCurrency(usage.cost)} estimated`
                  : ""}
              </p>
            {/if}
            {#if usage.id === "ingest"}
              <div class="mt-5 space-y-2 border-t pt-4">
                {#each signalRows as signal (signal.signal)}
                  <div
                    class="grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5 text-sm sm:grid-cols-[1fr_auto_auto]"
                  >
                    <span class="text-muted-foreground">{signal.signal}</span>
                    <span class="text-right tabular-nums"
                      >{formatBytes(signal.usedBytes, "GB")}</span
                    >
                    <span
                      class="col-span-2 text-muted-foreground sm:col-span-1 sm:text-right"
                      >{signal.retentionDays}-day retention</span
                    >
                  </div>
                {/each}
              </div>
            {:else}
              <p class="mt-5 border-t pt-4 text-sm text-muted-foreground">
                Credits are shared across your organization’s Scout
                conversations.
              </p>
            {/if}
          </div>
        {/each}
      </div>
    </section>

    <section class="space-y-4" aria-labelledby="overage-heading">
      <div class="space-y-1">
        <h2 id="overage-heading" class="font-semibold">Overage settings</h2>
        <p class="text-sm text-muted-foreground">
          Control usage beyond your included allowances.
        </p>
      </div>
      {#if !billingState.canManageBilling}
        <p class="text-sm text-muted-foreground">
          Only an organization owner can change these settings.
        </p>
      {:else if billingState.billingStatus !== "active"}
        <p class="text-sm text-muted-foreground">
          Overages are available with an active Pro subscription.
        </p>
      {/if}
      <form
        class="rounded-xl border bg-card"
        data-testid="billing-overage-form"
        onsubmit={(event) => {
          event.preventDefault();
          if (canEditOverages && settingsChanged && !overageSettingsLoading)
            void saveOverageSettings();
        }}
      >
        <div class="grid gap-6 p-5 sm:grid-cols-[1fr_13rem] sm:items-start">
          <Field>
            <div class="flex items-center justify-between gap-4">
              <FieldLabel for="ingest-overage-enabled"
                >Allow additional ingest</FieldLabel
              >
              <Switch
                id="ingest-overage-enabled"
                bind:checked={ingestOverageEnabled}
                disabled={!canEditOverages || overageSettingsLoading}
              />
            </div>
            <p class="text-sm text-muted-foreground">
              {formatCurrency(PLANS.pro.overagePricePerGb)} per additional GB
            </p>
          </Field>
          <Field>
            <FieldLabel for="ingest-overage-budget"
              >Monthly overage limit (USD)</FieldLabel
            >
            <Input
              id="ingest-overage-budget"
              inputmode="decimal"
              placeholder="No limit"
              bind:value={ingestOverageBudget}
              disabled={!canEditOverages ||
                !ingestOverageEnabled ||
                overageSettingsLoading}
              aria-invalid={!!budgetErrors.ingest}
              aria-describedby={budgetErrors.ingest
                ? "ingest-budget-error"
                : "ingest-budget-description"}
              oninput={() => (budgetErrors.ingest = "")}
            />
            {#if budgetErrors.ingest}<FieldError id="ingest-budget-error"
                >{budgetErrors.ingest}</FieldError
              >{/if}
            <FieldDescription
              id="ingest-budget-description"
              class="flex items-start gap-1.5"
              ><IconInfoCircleFilled class="mt-0.5 size-4 shrink-0" />Leave
              blank for no limit.</FieldDescription
            >
          </Field>
        </div>
        <div
          class="grid gap-6 border-t p-5 sm:grid-cols-[1fr_13rem] sm:items-start"
        >
          <Field>
            <div class="flex items-center justify-between gap-4">
              <FieldLabel for="scout-overage-enabled"
                >Allow additional Scout credits</FieldLabel
              >
              <Switch
                id="scout-overage-enabled"
                bind:checked={scoutOverageEnabled}
                disabled={!canEditOverages || overageSettingsLoading}
              />
            </div>
            <p class="text-sm text-muted-foreground">
              {formatCurrency(PLANS.pro.scoutOveragePricePerThousandCredits)} per
              1,000 additional credits
            </p>
          </Field>
          <Field>
            <FieldLabel for="scout-overage-budget"
              >Monthly overage limit (USD)</FieldLabel
            >
            <Input
              id="scout-overage-budget"
              inputmode="decimal"
              placeholder="No limit"
              bind:value={scoutOverageBudget}
              disabled={!canEditOverages ||
                !scoutOverageEnabled ||
                overageSettingsLoading}
              aria-invalid={!!budgetErrors.scout}
              aria-describedby={budgetErrors.scout
                ? "scout-budget-error"
                : "scout-budget-description"}
              oninput={() => (budgetErrors.scout = "")}
            />
            {#if budgetErrors.scout}<FieldError id="scout-budget-error"
                >{budgetErrors.scout}</FieldError
              >{/if}
            <FieldDescription
              id="scout-budget-description"
              class="flex items-start gap-1.5"
              ><IconInfoCircleFilled class="mt-0.5 size-4 shrink-0" />Leave
              blank for no limit.</FieldDescription
            >
          </Field>
        </div>
        <div
          class="flex flex-wrap items-center justify-between gap-4 border-t bg-muted/30 px-5 py-4"
        >
          <p class="max-w-lg text-sm text-muted-foreground">
            When overages are off or a limit is reached, usage beyond the
            allowance stops. Previously incurred usage remains billable.
          </p>
          <Button
            type="submit"
            data-testid="billing-save-overages"
            loading={overageSettingsLoading}
            disabled={!canEditOverages || !settingsChanged}
          >
            <IconDeviceFloppy data-slot="button-icon" />Save changes
          </Button>
        </div>
      </form>
    </section>

    <div
      class="flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-sm text-muted-foreground"
    >
      <p>Need custom ingest or retention limits?</p>
      <Button variant="link" href="mailto:team@orvo.sh" class="px-0"
        >Contact sales<IconExternalLink data-slot="button-icon" /></Button
      >
    </div>
  {/if}
</div>
