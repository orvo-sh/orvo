const getDeployment = (
  value = "cloud",
  retention = "30",
  credits = "1000",
  allowSignUp = "false",
) => {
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
    if (allowSignUp !== "true" && allowSignUp !== "false")
      throw new Error("ORVO_ALLOW_SIGNUP must be true or false.");
  }
  return {
    selfHosted: value === "self-hosted",
    retentionDays,
    scoutCredits,
    /** Self-hosted installs take one open sign-up, then need an invitation. */
    inviteOnly: value === "self-hosted" && allowSignUp !== "true",
  };
};

export { getDeployment };
