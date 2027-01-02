import { expect, test, vi } from "vitest";
import { createEmptyAlertRuleForm } from "$lib/alerts";
import { createRuleEditorController } from "$lib/alerts/rule-editor-controller";

const setup = () => {
  let form = createEmptyAlertRuleForm();
  let tab = "condition";
  let active = true;
  const destinations = [
    { id: "email-1", name: "Team email", kind: "email", isEnabled: true },
  ];
  const save = vi.fn(async () => ({ success: true }));
  const loadMetric = vi.fn(async () => ({
    type: "gauge",
    unit: "%",
    isMonotonic: false,
  }));
  const refreshDestinations = vi.fn(async () => {});
  const editor = createRuleEditorController({
    editorId: "editor-1",
    ruleId: "rule-1",
    isActive: () => active,
    getForm: () => form,
    setForm: (next) => {
      form = next;
    },
    getTab: () => tab,
    reveal: async (next) => {
      tab = next;
    },
    getDestinations: () => destinations,
    loadMetric,
    refreshDestinations,
    createDestination: async () => {
      destinations.push({
        id: "email-2",
        name: "New email",
        kind: "email",
        isEnabled: true,
      });
      return { success: true, data: { id: "email-2" } };
    },
    save,
  });
  const state = () => ({ form, tab });
  return {
    editor,
    state,
    save,
    loadMetric,
    refreshDestinations,
    change: () => {
      form.name = "User edit";
    },
    close: () => {
      active = false;
    },
  };
};
const target = { editorId: "editor-1", ruleId: "rule-1" };

test("stale or closed editors cannot overwrite user edits or save", async () => {
  const { editor, change, close, save, state } = setup();
  change();
  expect(
    await editor.execute("edit_rule_condition", {
      ...target,
      revision: 0,
      condition: { name: "Scout overwrite" },
    }),
  ).toMatchObject({ error: expect.stringContaining("form changed") });
  expect(state().form.name).toBe("User edit");
  close();
  expect(
    await editor.execute("save_rule", { ...target, revision: 1 }),
  ).toMatchObject({ error: expect.stringContaining("no longer open") });
  expect(save).not.toHaveBeenCalled();
});

test("notification selection refreshes choices and rejects unknown IDs", async () => {
  const { editor, state, refreshDestinations } = setup();
  expect(
    await editor.execute("edit_rule_notifications", {
      ...target,
      revision: 0,
      destinationIds: ["missing"],
    }),
  ).toMatchObject({ error: expect.stringContaining("unavailable") });
  expect(state().form.destinationIds).toEqual([]);
  expect(
    await editor.execute("edit_rule_notifications", {
      ...target,
      revision: 0,
      destinationIds: ["email-1"],
    }),
  ).toMatchObject({ data: { revision: 1, tab: "notifications" } });
  expect(refreshDestinations).toHaveBeenCalledTimes(2);
});

test("rejected rule edits explain the field instead of returning raw validation JSON", async () => {
  const { editor, state } = setup();
  const before = structuredClone(state().form);
  const result = await editor.execute("edit_rule_condition", {
    ...target,
    revision: 0,
    condition: { windowMinutes: 0 },
  });
  expect(result).toMatchObject({
    error: expect.stringMatching(/^condition\.windowMinutes: [^{}[\]]+\.$/),
  });
  expect(state().form).toEqual(before);
});
