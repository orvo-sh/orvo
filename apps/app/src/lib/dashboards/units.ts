const resolvePanelUnit = (sourceUnit: string, requestedUnit: string) => {
  const units: Record<
    string,
    { dimension: string; scale: number; label: string }
  > = {
    ns: { dimension: "duration", scale: 1e-9, label: "ns" },
    us: { dimension: "duration", scale: 1e-6, label: "µs" },
    ms: { dimension: "duration", scale: 0.001, label: "ms" },
    s: { dimension: "duration", scale: 1, label: "s" },
    By: { dimension: "bytes", scale: 1, label: "bytes" },
    bytes: { dimension: "bytes", scale: 1, label: "bytes" },
    "By/s": { dimension: "byte_rate", scale: 1, label: "bytes/s" },
    "bytes/s": { dimension: "byte_rate", scale: 1, label: "bytes/s" },
  };
  const source = units[sourceUnit];
  if (requestedUnit === "auto")
    return { unit: source?.label ?? sourceUnit, multiplier: 1 };
  const target = units[requestedUnit];
  if (source && target && source.dimension === target.dimension)
    return { unit: target.label, multiplier: source.scale / target.scale };
  if (sourceUnit === requestedUnit || !sourceUnit || sourceUnit === "1")
    return { unit: requestedUnit, multiplier: 1 };
  return null;
};
export { resolvePanelUnit };
