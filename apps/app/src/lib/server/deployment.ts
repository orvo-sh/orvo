const getDeployment = (value = "cloud", retention = "30", credits = "1000") => {
  if (value !== "cloud" && value !== "self-hosted")
    throw new Error("ORVO_DEPLOYMENT must be cloud or self-hosted.");
  const retentionDays = Number(retention);
  const scoutCredits = Number(credits);
  if (value === "self-hosted") {
    if (
      !Number.isInteger(retentionDays) ||
      retentionDays < 1 ||
      retentionDays > 3650
    )
      throw new Error("SELF_HOSTED_RETENTION_DAYS must be between 1 and 3650.");
    if (!Number.isSafeInteger(scoutCredits) || scoutCredits < 0)
      throw new Error(
        "SELF_HOSTED_SCOUT_CREDITS must be a nonnegative safe integer.",
      );
  }
  return { selfHosted: value === "self-hosted", retentionDays, scoutCredits };
};

export { getDeployment };
