import { describe, expect, it } from "vitest";
import { parseSetting, parseTransfer, parseTransferAll } from "../supabase/functions/_shared/validation.ts";

const KEY = "6f1c2a3e-1b2c-4d5e-8f90-a1b2c3d4e5f6";
const KEY2 = "7f1c2a3e-1b2c-4d5e-8f90-a1b2c3d4e5f6";
const ok = { source: "cash", amount: 10000, client_key: KEY };

describe("parseTransfer", () => {
  it("accepts a plain cash or card transfer", () => {
    expect(parseTransfer(ok)).toMatchObject({ ok: true, value: { source: "cash", amount: 10000, reference: null, note: null, at: null } });
    expect(parseTransfer({ ...ok, source: "card", amount: "153200.50" })).toMatchObject({ ok: true, value: { source: "card", amount: 153200.5 } });
  });
  it("rejects zero, negative, 3-decimals, text and unknown sources", () => {
    for (const amount of [0, -5, 10.005, "abc", null, undefined, 1e12]) expect(parseTransfer({ ...ok, amount }).ok).toBe(false);
    for (const source of ["bank", "", null, undefined]) expect(parseTransfer({ ...ok, source }).ok).toBe(false);
  });
  it("requires a valid client key (idempotency)", () => {
    expect(parseTransfer({ ...ok, client_key: "nope" })).toEqual({ ok: false, error: "invalid_client_key" });
    expect(parseTransfer({ source: "cash", amount: 5 })).toEqual({ ok: false, error: "invalid_client_key" });
  });
  it("keeps optional reference and note, trimmed, and enforces limits", () => {
    expect(parseTransfer({ ...ok, reference: "  REF  123 ", note: " ok " })).toMatchObject({ ok: true, value: { reference: "REF 123", note: "ok" } });
    expect(parseTransfer({ ...ok, reference: "x".repeat(61) }).ok).toBe(false);
    expect(parseTransfer({ ...ok, note: "x".repeat(201) }).ok).toBe(false);
  });
  it("accepts a past time and rejects a time far in the future or a bad date", () => {
    expect(parseTransfer({ ...ok, at: "2026-12-01T10:00:00+03:00" })).toMatchObject({ ok: true, value: { at: "2026-12-01T07:00:00.000Z" } });
    expect(parseTransfer({ ...ok, at: new Date(Date.now() + 5 * 86_400_000).toISOString() }).ok).toBe(false);
    expect(parseTransfer({ ...ok, at: "yesterday" }).ok).toBe(false);
  });
});

describe("parseTransferAll", () => {
  it("needs two distinct valid keys", () => {
    expect(parseTransferAll({ client_key_cash: KEY, client_key_card: KEY2 })).toMatchObject({ ok: true });
    expect(parseTransferAll({ client_key_cash: KEY }).ok).toBe(false);
    expect(parseTransferAll({ client_key_cash: "x", client_key_card: KEY2 }).ok).toBe(false);
  });
});

describe("opening balance settings", () => {
  it("accepts zero or positive money with two decimals only", () => {
    expect(parseSetting({ key: "opening_cash", value: 0 })).toMatchObject({ ok: true, value: { value: 0 } });
    expect(parseSetting({ key: "opening_card", value: 1250.5 })).toMatchObject({ ok: true, value: { value: 1250.5 } });
    for (const value of [-1, 1.234, "x", true]) expect(parseSetting({ key: "opening_cash", value }).ok).toBe(false);
  });
});
