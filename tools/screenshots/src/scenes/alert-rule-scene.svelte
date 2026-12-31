<script lang="ts">
  import AlertRuleForm from "@app/routes/(dashboard)/a/[app_id]/alerts/_components/alert-rule-form.svelte";
  import PageContainer from "@app/routes/(dashboard)/a/[app_id]/_components/page-container/page-container.svelte";
  import { Button } from "@repo/components/ui/button";
  import { IconDots } from "@tabler/icons-svelte";

  const none = { include: [] as string[], exclude: [] as string[] };
  let form = $state({
    name: "High checkout error rate",
    metricName: "$request.error_rate",
    metricType: "gauge",
    metricIsMonotonic: false,
    metricAggregation: "avg",
    metricUnit: "%",
    metricAttributeFilters: [],
    comparator: "gt",
    threshold: 2,
    windowMinutes: 5,
    renotifyMinutes: 15,
    scope: {
      services: { ...none },
      spanNames: { ...none },
      environments: { include: ["production"], exclude: [] },
      scopes: { ...none },
      containerNames: { ...none },
    },
    destinationIds: ["dest_slack_ops", "dest_email_oncall"],
  });
  const destinations = [
    {
      id: "dest_slack_ops",
      name: "#ops-alerts",
      isEnabled: true,
      kind: "slack",
      detail: "#ops-alerts",
    },
    {
      id: "dest_email_oncall",
      name: "On-call email",
      isEnabled: true,
      kind: "email",
      detail: "oncall@cartlane.example",
    },
  ];
</script>

<PageContainer
  title={form.name}
  back={{ href: "/a/app_orvo/alerts", title: "Alerts" }}
  scout={{} as never}
>
  {#snippet actions()}
    <Button variant="ghost" size="icon-sm" aria-label="Rule actions"
      ><IconDots data-slot="button-icon" /></Button
    >
    <Button>Save rule</Button>
  {/snippet}
  <AlertRuleForm
    bind:form={form as never}
    {destinations}
    notificationSettingsHref="#"
  />
</PageContainer>
