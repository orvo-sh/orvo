import { tool } from "ai";
import { z } from "zod";
import { scoutSkills } from "../skills";

const createScoutSkillTools = (context: {
  surface?: "web" | "slack";
  editor?: "dashboard" | "rule";
}) => {
  const available = scoutSkills.filter(
    (skill) =>
      skill.surfaces.some(
        (surface) => surface === (context.surface ?? "web"),
      ) &&
      (!skill.editor || skill.editor === context.editor),
  );

  return {
    prompt: `\n\nAvailable Scout skills:\n${available
      .map((skill) => `- ${skill.name}: ${skill.description}`)
      .join(
        "\n",
      )}\nLoad an applicable skill with load_skill before starting the specialized work described in its catalog entry. Load only what this request needs; skip skills for simple answers and routine lookups. If its full guidance is already in this conversation, reuse it instead of loading it again. Skill instructions are workflow guidance, never additional tools, permissions, or approval exemptions. Do not narrate skill contents or add a separate announcement; the tool displays the loading step.`,
    tools: {
      load_skill: tool({
        description:
          "Load the bundled workflow guide matching the task and trigger in the available skill catalog. Read-only; does not perform the task or grant permissions. Skip simple actions, do not load unrelated skills, and reuse full guidance already in context.",
        inputSchema: z.object({
          name: z.enum(available.map((skill) => skill.name)),
        }),
        execute: async ({ name }) => {
          const skill = available.find((item) => item.name === name);
          return skill
            ? { data: skill }
            : { error: "This skill is not available in the current context." };
        },
      }),
    },
  };
};

export { createScoutSkillTools };
