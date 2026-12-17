import { expect, test } from "vitest";
import { toDetailFieldValue } from "../../../src/routes/(dashboard)/a/[app_id]/_components/detail-field-value";

test("numeric attribute strings render as plain text, not expandable JSON", () => {
  expect(toDetailFieldValue("443")).toEqual({ type: "text", value: "443" });
  expect(toDetailFieldValue("47000")).toEqual({ type: "text", value: "47000" });
  expect(toDetailFieldValue("0")).toEqual({ type: "text", value: "0" });
});

test("other JSON primitives stay plain", () => {
  expect(toDetailFieldValue("true")).toEqual({ type: "text", value: "true" });
  expect(toDetailFieldValue("null")).toEqual({ type: "text", value: "null" });
  expect(toDetailFieldValue('"quoted"')).toEqual({
    type: "text",
    value: '"quoted"',
  });
  expect(toDetailFieldValue(443)).toEqual({ type: "number", value: 443 });
  expect(toDetailFieldValue(false)).toEqual({ type: "text", value: "false" });
});

test("objects and arrays are expandable", () => {
  expect(toDetailFieldValue('{"a":1}')).toEqual({
    type: "object",
    value: { a: 1 },
  });
  expect(toDetailFieldValue(" [1, 2] ")).toEqual({
    type: "object",
    value: [1, 2],
  });
  expect(toDetailFieldValue({ a: 1 })).toEqual({
    type: "object",
    value: { a: 1 },
  });
});

test("malformed JSON-looking strings stay as text", () => {
  expect(toDetailFieldValue("{not json")).toEqual({
    type: "text",
    value: "{not json",
  });
});
