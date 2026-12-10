const formatSignalValue = (value: number | null, unit = "", compact = true) => {
  if (value === null || !Number.isFinite(value)) return "—";
  if (compact && unit === "%" && value !== 0 && Math.abs(value) < 0.01)
    return `${value < 0 ? "−" : ""}<0.01%`;
  if (compact && ["bytes", "By", "bytes/s", "By/s"].includes(unit)) {
    const index = Math.min(
      4,
      Math.floor(Math.log(Math.max(1, Math.abs(value))) / Math.log(1024)),
    );
    return `${(value / 1024 ** index).toLocaleString(undefined, { maximumFractionDigits: 2 })} ${["B", "KB", "MB", "GB", "TB"][index]}${unit.endsWith("/s") ? "/s" : ""}`;
  }
  if (compact && unit === "ms" && Math.abs(value) >= 1000)
    return formatSignalValue(value / 1000, "s");
  const number = value.toLocaleString(undefined, {
    maximumFractionDigits: compact ? 2 : 6,
    notation:
      compact && Math.abs(value) >= 10000 && unit !== "%"
        ? "compact"
        : "standard",
  });
  return `${number}${unit === "%" ? "%" : unit && unit !== "1" ? ` ${unit.replace(/[{}]/g, "")}` : ""}`;
};
const formatShare = (value: number, total: number) => {
  const percent = total > 0 ? (value / total) * 100 : 0;
  return percent > 0 && percent < 0.1
    ? "<0.1%"
    : `${percent.toLocaleString(undefined, { maximumFractionDigits: 1 })}%`;
};
const getPanelComparison = (
  value: number | null,
  previousValue: number | null,
  direction: "higher" | "lower" | "neutral",
) => {
  if (value === null || previousValue === null)
    return {
      change: null,
      label: "No previous data",
      tone: "neutral" as const,
    };
  if (previousValue === 0)
    return {
      change: value === 0 ? 0 : null,
      label: value === 0 ? "No change" : "New",
      tone: "neutral" as const,
    };
  const change = ((value - previousValue) / Math.abs(previousValue)) * 100;
  return {
    change,
    label:
      change === 0
        ? "No change"
        : `${Math.abs(change) < 0.1 ? "<0.1" : Math.abs(change).toLocaleString(undefined, { maximumFractionDigits: 1 })}%`,
    tone:
      change === 0 || direction === "neutral"
        ? ("neutral" as const)
        : (direction === "lower" ? change < 0 : change > 0)
          ? ("positive" as const)
          : ("negative" as const),
  };
};
export {
  formatSignalValue as formatDashboardValue,
  formatShare,
  getPanelComparison,
};
