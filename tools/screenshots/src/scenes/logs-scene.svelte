<script lang="ts">
  import { FilterBuilder } from '@app/routes/(dashboard)/a/[app_id]/_components/filter-builder';
  import LiveRefreshButtonGroup from '@app/routes/(dashboard)/a/[app_id]/_components/live-refresh-button-group.svelte';
  import PageContainer from '@app/routes/(dashboard)/a/[app_id]/_components/page-container/page-container.svelte';
  import TimeRangePicker from '@app/routes/(dashboard)/a/[app_id]/_components/time-range-picker.svelte';
  import LogDetailPanel from '@app/routes/(dashboard)/a/[app_id]/logs/_components/log-detail-panel.svelte';
  import LogSortControls from '@app/routes/(dashboard)/a/[app_id]/logs/_components/log-sort-controls.svelte';
  import LogTable from '@app/routes/(dashboard)/a/[app_id]/logs/_components/log-table.svelte';
  import LogVolumeChart from '@app/routes/(dashboard)/a/[app_id]/logs/_components/log-volume-chart.svelte';
  import type {
    FilterBuilderAttribute,
    FilterBuilderFilter
  } from '@app/routes/(dashboard)/a/[app_id]/_components/filter-builder';
  import type {
    LogRecord,
    LogSortBy,
    LogSortOrder,
    LogVolumeBucket
  } from '@app/routes/(dashboard)/a/[app_id]/logs/types';

  import { resolveTimeFilter, type TimeFilter } from '$lib/core/time-filter';

  // Synthetic Cartlane telemetry, aligned to the checkout trace demo.
  const checkoutTime = Date.parse('2026-11-26T12:29:48Z');
  const iso = (value: number) => new Date(value).toISOString();
  const fullTime: TimeFilter = {
    kind: 'range',
    start: iso(Date.parse('2026-11-26T12:00:00Z')),
    end: iso(Date.parse('2026-11-26T12:30:00Z'))
  };
  const start = Date.parse(fullTime.start);
  const volumeBuckets: LogVolumeBucket[] = Array.from({ length: 60 }, (_, index) => {
    const info = 96 + ((index * 29 + index * index * 7) % 142);
    const debug = 8 + ((index * 13) % 43);
    const burst = Math.max(0, 10 - Math.abs(index - 54));
    const warn = 4 + ((index * 11) % 10) + 2 * burst;
    const error = (index % 7 === 0 ? 4 : 0) + Math.round(burst ** 1.7);
    return {
      startAtUtc: iso(start + index * 30_000),
      endAtUtc: iso(start + (index + 1) * 30_000),
      fatal: 0,
      error,
      warn,
      info,
      debug,
      trace: 0,
      total: error + warn + info + debug
    };
  });
  const messages = [
    ['checkout-api', 'ERROR', 'POST /v1/checkout failed: payment confirmation timed out'],
    ['inventory-service', 'INFO', 'Released inventory reservation after checkout failure'],
    ['payments-service', 'ERROR', 'PostgreSQL connection acquisition timed out after 1800 ms'],
    ['shipping-service', 'INFO', 'Shipping rates calculated for 3 available carriers'],
    ['cart-service', 'DEBUG', 'Loaded 3 line items from shopping cart'],
    ['checkout-api', 'INFO', 'POST /v1/checkout started'],
    ['payments-service', 'WARN', 'PostgreSQL pool saturated: 20 active connections, 0 idle'],
    ['inventory-service', 'INFO', 'Reserved stock for 3 line items'],
    ['checkout-api', 'INFO', 'GET /v1/orders completed with status 200'],
    ['payments-service', 'INFO', 'Payment authorization completed'],
    ['checkout-worker', 'INFO', 'Published order.confirmed event'],
    ['cart-service', 'INFO', 'Cart totals recalculated'],
    ['checkout-api', 'WARN', 'Checkout latency exceeded 1 second'],
    ['shipping-service', 'DEBUG', 'Carrier quote served from cache'],
    ['checkout-worker', 'INFO', 'Order confirmation queued']
  ] as const;
  const firstOffsets = [1842, 1838, 1820, 1124, 956, 0];
  const records: LogRecord[] = Array.from({ length: 70 }, (_, index) => {
    const [service, severity, body] = messages[index % messages.length];
    const linked = index < firstOffsets.length;
    const timestamp = iso(
      linked ? checkoutTime + firstOffsets[index] : checkoutTime - (index - 5) * 3211
    );
    return {
      id: `cartlane-${String(index + 1).padStart(3, '0')}`,
      timestamp,
      observed_timestamp: timestamp,
      severity_number: { DEBUG: 5, INFO: 9, WARN: 13, ERROR: 17 }[severity],
      severity_text: severity,
      body,
      trace_id: linked ? 'cartlane-checkout' : null,
      span_id: linked ? ['request', 'rollback', 'pool', 'shipping', 'cart', 'request'][index] : '',
      trace_flags: linked ? 1 : 0,
      resource_attributes: {
        'service.name': service,
        'deployment.environment.name': 'production',
        'cloud.region': 'eu-central-1'
      },
      resource_schema_url: '',
      scope_name: index === 2 ? 'pg-pool' : 'cartlane',
      scope_version: index === 2 ? '3.10.1' : '1.8.4',
      scope_attributes: {},
      scope_schema_url: '',
      log_attributes:
        index === 2
          ? {
              'error.type': 'PoolAcquireTimeout',
              'db.system.name': 'postgresql',
              'db.pool.active': '20',
              'db.pool.idle': '0',
              'db.pool.wait_ms': '1800',
              'http.route': '/v1/checkout'
            }
          : { 'event.name': severity === 'ERROR' ? 'checkout.failed' : 'request.completed' },
      service_name: service,
      deployment_environment: 'production'
    };
  });
  const filterAttributes: FilterBuilderAttribute[] = [
    {
      key: 'service_name',
      label: 'Service',
      source: 'Log',
      type: 'string',
      availableOperators: ['eq', 'neq', 'contains', 'not_contains', 'in', 'not_in']
    },
    {
      key: 'severity_text',
      label: 'Severity',
      source: 'Log',
      type: 'string',
      availableOperators: ['eq', 'neq', 'in', 'not_in']
    },
    {
      key: 'body',
      label: 'Message',
      source: 'Log',
      type: 'string',
      availableOperators: ['eq', 'neq', 'contains', 'not_contains']
    }
  ];
  const panel = new URLSearchParams(window.location.search).get('detail') === '1';
  let selectedLog = $state<LogRecord | null>(panel ? records[2] : null);
  let asideOpen = $state(panel);
  let sortBy = $state<LogSortBy>('timestamp');
  let sortOrder = $state<LogSortOrder>('desc');
  const defaultTime: TimeFilter = { kind: 'preset', preset: 'last_30_minutes' };
  let time = $state<TimeFilter>(defaultTime);
  let live = $state(false);
  let normalizedFilters = $state<FilterBuilderFilter[]>([]);
  const selectedLogId = $derived(asideOpen ? selectedLog?.id : undefined);
  const resolved = $derived(
    resolveTimeFilter(time.kind === 'preset' && time.preset === 'last_30_minutes' ? fullTime : time)
  );
  const rangeStart = $derived(resolved.start);
  const rangeEnd = $derived(resolved.end);
  const logs = $derived.by(() =>
    records
      .filter((row) => {
        const ts = Date.parse(row.timestamp);
        if (ts < +rangeStart || ts > +rangeEnd) return false;
        return normalizedFilters.every(({ attribute, operator, value }) => {
          const field = row[attribute as 'service_name' | 'severity_text' | 'body'].toLowerCase();
          const needle = value.toLowerCase();
          switch (operator) {
            case 'eq':
              return field === needle;
            case 'neq':
              return field !== needle;
            case 'contains':
              return field.includes(needle);
            case 'not_contains':
              return !field.includes(needle);
            case 'in':
              return needle.split('|').includes(field);
            case 'not_in':
              return !needle.split('|').includes(field);
            default:
              return true;
          }
        });
      })
      .sort(
        (a, b) =>
          (sortOrder === 'desc' ? -1 : 1) *
          (sortBy === 'timestamp'
            ? a.timestamp.localeCompare(b.timestamp)
            : sortBy === 'service'
              ? a.service_name.localeCompare(b.service_name)
              : a.severity_number - b.severity_number)
      )
  );
  const logTimezone = 'UTC';
  const onSelectLog = (log: LogRecord) => {
    selectedLog = log;
    asideOpen = true;
  };
  const closeSelectedLog = () => {
    asideOpen = false;
    selectedLog = null;
  };
  const addFilter = (filter: FilterBuilderFilter) => {
    normalizedFilters = [...normalizedFilters, filter];
  };
  const removeFilter = (filter: FilterBuilderFilter) => {
    normalizedFilters = normalizedFilters.filter(
      (item) =>
        !(
          item.attribute === filter.attribute &&
          item.operator === filter.operator &&
          item.value === filter.value
        )
    );
  };
  const loadValueSuggestions = async ({
    attribute,
    query
  }: {
    attribute: string;
    query: string;
  }) => {
    const values = new Map<string, number>();
    for (const row of records) {
      const value = row[attribute as 'service_name' | 'severity_text' | 'body'];
      if (value?.toLowerCase().includes(query.toLowerCase())) {
        values.set(value, (values.get(value) ?? 0) + 1);
      }
    }
    return {
      success: true,
      data: { values: [...values].map(([value, count]) => ({ value, count })).slice(0, 15) }
    };
  };
</script>

<PageContainer
  title="Logs"
  scout={selectedLog
    ? {
        kind: 'log',
        resourceId: selectedLog.id ?? '',
        label: selectedLog.body?.slice(0, 160) || selectedLog.id || 'Log',
        metadata: {
          serviceName: selectedLog.service_name,
          severity: selectedLog.severity_text
        }
      }
    : undefined}
  asideTitle={selectedLog?.id}
  bind:asideOpen
>
  {#snippet actions()}
    <LiveRefreshButtonGroup
      bind:live
      refresh={() => {
        time = defaultTime;
      }}
      disabled={time.kind == 'range'}
    />
  {/snippet}

  {#snippet aside()}
    {#if selectedLog}
      <LogDetailPanel log={selectedLog} timezone={logTimezone} onClose={closeSelectedLog} />
    {/if}
  {/snippet}

  <div data-testid="logs-toolbar" class="flex min-w-0 items-center gap-1.5 p-3">
    <FilterBuilder
      class="min-w-0 flex-1"
      attributes={filterAttributes}
      filters={normalizedFilters}
      subjectLabel="logs"
      {loadValueSuggestions}
      onAddFilter={addFilter}
      onRemoveFilter={removeFilter}
    />
    <LogSortControls bind:sortBy bind:sortOrder />
    <TimeRangePicker
      bind:time
      onApply={() => {
        live = false;
      }}
    />
  </div>

  <div data-testid="logs-volume-chart-container" class="not-md:hidden">
    <LogVolumeChart
      buckets={volumeBuckets}
      loading={false}
      skeletonBucketCount={volumeBuckets.length}
      start={rangeStart}
      end={rangeEnd}
      onBucketClick={(bucketStart, bucketEnd) => {
        time = { kind: 'range', start: bucketStart.toISOString(), end: bucketEnd.toISOString() };
      }}
    />
  </div>

  <div data-testid="logs-content" class="relative flex min-h-0 w-full flex-1 overflow-hidden">
    <LogTable {logs} loading={false} {time} {sortBy} {selectedLogId} {onSelectLog} />
  </div>
</PageContainer>
