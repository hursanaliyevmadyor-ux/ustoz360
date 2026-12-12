import { describe, expect, it } from "vitest";
import { INFRA_RETRY, isInfraError, raceWithRetry, withInfraRetry } from "./realdb-util";

const infra = Object.assign(new Error("Server has closed the connection."), { code: "P1017" });
const settled = (...x: unknown[]): PromiseSettledResult<unknown>[] => x.map((v) => (v instanceof Error ? { status: "rejected", reason: v } : { status: "fulfilled", value: v }));

describe("haqiqiy baza sinovi yordamchisi", () => {
  it("tarmoq xatosini mantiqiy xatodan ajratadi", () => {
    expect(isInfraError(infra)).toBe(true);
    expect(isInfraError(Object.assign(new Error("x"), { code: "P1001" }))).toBe(true);
    expect(isInfraError(new Error("Can't reach database server at `host:6543`"))).toBe(true);
    expect(isInfraError(Object.assign(new Error("Bu holatda bo'lmaydi."), { status: 409 }))).toBe(false);
    expect(isInfraError(Object.assign(new Error("Unique constraint"), { code: "P2002" }))).toBe(false);
    expect(isInfraError(null)).toBe(false);
  });

  it("tarmoq xatosi chiqsa urinishni yangidan yuritadi, toza urinish natijasini qaytaradi", async () => {
    const seen: number[] = [];
    const r = await raceWithRetry(async (n) => { seen.push(n); return { ctx: n, results: n < 3 ? settled(1, infra) : settled(1, new Error("409")) }; });
    expect(seen).toEqual([1, 2, 3]);
    expect(r).toMatchObject({ ctx: 3, attempts: 3 });
  });

  it("mantiqiy xatoni qayta yuritmaydi", async () => {
    let calls = 0;
    const r = await raceWithRetry(async () => { calls++; return { ctx: null, results: settled(1, new Error("409")) }; });
    expect(calls).toBe(1);
    expect(r.attempts).toBe(1);
  });

  it("withInfraRetry: tarmoq xatosida qayta urinadi, mantiqiy xatoni darhol tashlaydi, urinishlar tugasa xatoni tashlaydi", async () => {
    let n = 0;
    expect(await withInfraRetry(async () => { if (++n < 3) throw infra; return "ok"; }, 5, 1)).toBe("ok");
    expect(n).toBe(3);
    let m = 0;
    await expect(withInfraRetry(async () => { m++; throw new Error("409"); }, 5, 1)).rejects.toThrow("409");
    expect(m).toBe(1);
    let k = 0;
    await expect(withInfraRetry(async () => { k++; throw infra; }, 3, 1)).rejects.toBe(infra);
    expect(k).toBe(3);
  });

  it("INFRA_RETRY sharti tarmoq xabarlariga mos, mantiqiy xabarlarga mos emas", () => {
    for (const m of ["Server has closed the connection.", "Can't reach database server at `x:6543`", "Timed out fetching a new connection from the connection pool", "kod P1017"]) expect(INFRA_RETRY.condition.test(m), m).toBe(true);
    for (const m of ["expected 1 to be 2", "Unique constraint failed on the fields: (`email`)", "Bu holatda bo'lmaydi.", "P20250 emas"]) expect(INFRA_RETRY.condition.test(m), m).toBe(false);
  });

  it("urinishlar tugasa oxirgi natijani qaytaradi (cheksiz aylanmaydi)", async () => {
    let calls = 0;
    const r = await raceWithRetry(async () => { calls++; return { ctx: calls, results: settled(infra) }; }, 3);
    expect(calls).toBe(3);
    expect(r).toMatchObject({ ctx: 3, attempts: 3 });
  });
});
