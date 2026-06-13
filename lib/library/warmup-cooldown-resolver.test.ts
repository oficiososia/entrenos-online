import { describe, it, expect } from "vitest";
import { resolveWarmupCooldown } from "./warmup-cooldown-resolver";

const WU = "wu-session-uuid";
const CD = "cd-session-uuid";
const WU_BLOCK = "wu-block-default-uuid";
const CD_BLOCK = "cd-block-default-uuid";
const OVERRIDE_WU = "override-wu-uuid";
const OVERRIDE_CD = "override-cd-uuid";

describe("resolveWarmupCooldown — precedence: override > block_default > none", () => {
  it("returns none when all inputs are null/undefined", () => {
    const res = resolveWarmupCooldown(null, null, null, null);
    expect(res.warmup_session_id).toBeNull();
    expect(res.cooldown_session_id).toBeNull();
    expect(res.warmup_source).toBe("none");
    expect(res.cooldown_source).toBe("none");
  });

  it("falls back to block default when no override", () => {
    const res = resolveWarmupCooldown(null, null, WU_BLOCK, CD_BLOCK);
    expect(res.warmup_session_id).toBe(WU_BLOCK);
    expect(res.cooldown_session_id).toBe(CD_BLOCK);
    expect(res.warmup_source).toBe("block_default");
    expect(res.cooldown_source).toBe("block_default");
  });

  it("override wins over block default", () => {
    const res = resolveWarmupCooldown(OVERRIDE_WU, OVERRIDE_CD, WU_BLOCK, CD_BLOCK);
    expect(res.warmup_session_id).toBe(OVERRIDE_WU);
    expect(res.cooldown_session_id).toBe(OVERRIDE_CD);
    expect(res.warmup_source).toBe("override");
    expect(res.cooldown_source).toBe("override");
  });

  it("override wins even when block default is null", () => {
    const res = resolveWarmupCooldown(OVERRIDE_WU, OVERRIDE_CD, null, null);
    expect(res.warmup_session_id).toBe(OVERRIDE_WU);
    expect(res.cooldown_session_id).toBe(OVERRIDE_CD);
    expect(res.warmup_source).toBe("override");
    expect(res.cooldown_source).toBe("override");
  });

  it("can override warmup only, cooldown falls back to block default", () => {
    const res = resolveWarmupCooldown(OVERRIDE_WU, null, WU_BLOCK, CD_BLOCK);
    expect(res.warmup_session_id).toBe(OVERRIDE_WU);
    expect(res.warmup_source).toBe("override");
    expect(res.cooldown_session_id).toBe(CD_BLOCK);
    expect(res.cooldown_source).toBe("block_default");
  });

  it("can override cooldown only, warmup falls back to none", () => {
    const res = resolveWarmupCooldown(null, OVERRIDE_CD, null, null);
    expect(res.warmup_session_id).toBeNull();
    expect(res.warmup_source).toBe("none");
    expect(res.cooldown_session_id).toBe(OVERRIDE_CD);
    expect(res.cooldown_source).toBe("override");
  });

  it("treats undefined the same as null for override inputs", () => {
    const res = resolveWarmupCooldown(undefined, undefined, WU_BLOCK, CD_BLOCK);
    expect(res.warmup_session_id).toBe(WU_BLOCK);
    expect(res.warmup_source).toBe("block_default");
  });

  it("treats undefined the same as null for block inputs", () => {
    const res = resolveWarmupCooldown(null, null, undefined, undefined);
    expect(res.warmup_session_id).toBeNull();
    expect(res.warmup_source).toBe("none");
  });

  it("block default only — no override, partial block defaults", () => {
    const res = resolveWarmupCooldown(null, null, WU, null);
    expect(res.warmup_session_id).toBe(WU);
    expect(res.warmup_source).toBe("block_default");
    expect(res.cooldown_session_id).toBeNull();
    expect(res.cooldown_source).toBe("none");
  });

  it("all IDs present — override always wins for both", () => {
    const res = resolveWarmupCooldown(WU, CD, WU_BLOCK, CD_BLOCK);
    expect(res.warmup_session_id).toBe(WU);
    expect(res.cooldown_session_id).toBe(CD);
    expect(res.warmup_source).toBe("override");
    expect(res.cooldown_source).toBe("override");
  });
});
