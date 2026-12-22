import { describe, expect, it, vi } from "vitest";
import { saveWithOptionalColumn } from "./optionalColumns";

const unknown = (col) => ({ error: { code: "PGRST204", message: `Could not find the '${col}' column` } });

describe("saveWithOptionalColumn", () => {
  it("saves the full payload when the column exists", async () => {
    const save = vi.fn(async () => ({ error: null }));
    await saveWithOptionalColumn("t1", "c", { a: 1, c: 2 }, save);
    expect(save.mock.calls).toEqual([[{ a: 1, c: 2 }]]);
  });
  it("retries without the column, then skips it straight away next time", async () => {
    const save = vi.fn(async (p) => ("c" in p ? unknown("c") : { error: null }));
    const first = await saveWithOptionalColumn("t2", "c", { a: 1, c: 2 }, save);
    expect(first).toMatchObject({ error: null, skipped: true });
    await saveWithOptionalColumn("t2", "c", { a: 3, c: 4 }, save);
    expect(save.mock.calls).toEqual([[{ a: 1, c: 2 }], [{ a: 1 }], [{ a: 3 }]]);
  });
  it("still returns any other failure", async () => {
    const result = await saveWithOptionalColumn("t3", "c", { a: 1, c: 2 }, async () => ({ error: { code: "500", message: "down" } }));
    expect(result.error.message).toBe("down");
  });
});
