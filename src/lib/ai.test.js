import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn();
vi.mock("./supabase", () => ({ supabase: { functions: { invoke: (...args) => invoke(...args) } } }));
const { askAI, daySchedule } = await import("./ai");

describe("askAI", () => {
  beforeEach(() => invoke.mockReset());
  it("shows the function's own message when the call fails", async () => {
    invoke.mockResolvedValue({ data: null, error: { message: "non-2xx", context: { json: async () => ({ error: "Too blurry" }) } } });
    await expect(askAI("x", {})).rejects.toThrow("Too blurry");
  });
  it("falls back to a plain message when there is nothing to read", async () => {
    invoke.mockResolvedValue({ data: null, error: { message: "Failed to fetch", context: new TypeError("x") } });
    await expect(askAI("x", {})).rejects.toThrow("Couldn't reach the planner");
  });
  it("refuses a plan that ignored the photos", async () => {
    invoke.mockResolvedValue({ data: { steps: [] }, error: null });
    await expect(askAI("x", { images: [{}] })).rejects.toThrow("Photos aren't turned on yet");
    await expect(askAI("x", { images: [] })).resolves.toEqual({ steps: [] });
  });
});

describe("daySchedule", () => {
  const tasks = [
    { date: "2027-01-04", duration: 45, title: "Secret" },
    { date: "2027-01-04" },
    { date: "2027-01-05", duration: 60, done: true },
  ];
  it("adds up each day before the due date and marks blocked ones", () => {
    const days = daySchedule("2027-01-07", tasks, [{ date: "2027-01-05", duration: 90 }], ["2027-01-06"], "2027-01-04");
    expect(days).toEqual([
      { date: "2027-01-04", busyMinutes: 75, blocked: false },
      { date: "2027-01-05", busyMinutes: 90, blocked: false },
      { date: "2027-01-06", busyMinutes: 0, blocked: true },
    ]);
  });
  it("still covers today when it's due today, and stops at three weeks", () => {
    expect(daySchedule("2027-01-04", [], [], [], "2027-01-04")).toHaveLength(1);
    expect(daySchedule("2027-06-01", [], [], [], "2027-01-04")).toHaveLength(21);
  });
});
