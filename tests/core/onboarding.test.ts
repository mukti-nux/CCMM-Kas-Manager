import { describe, expect, it } from "vitest";
import {
  approveJoinRequestSchema,
  generateJoinCode,
  hashJoinCode,
  joinCodeInputSchema,
  normalizeJoinCode,
} from "@/modules/onboarding/onboarding-service";

describe("onboarding join code & approval guards", () => {
  it("normalizes and hashes join codes deterministically", () => {
    const a = hashJoinCode("ccmm-8x2k4p");
    const b = hashJoinCode("  CCMM-8X2K4P ");
    expect(normalizeJoinCode("  ccmm-8x2k4p ")).toBe("CCMM-8X2K4P");
    expect(a).toBe(b);
    expect(a).toHaveLength(64);
  });

  it("generates uppercase alphanumeric codes with prefix", () => {
    const code = generateJoinCode("ccmm-pusat");
    expect(code).toMatch(/^CCMM-[A-Z0-9]{6}$/);
    expect(joinCodeInputSchema.safeParse(code).success).toBe(true);
  });

  it("rejects invalid join code characters or lengths", () => {
    expect(joinCodeInputSchema.safeParse("AB").success).toBe(false);
    expect(joinCodeInputSchema.safeParse("CCMM 123").success).toBe(false);
    expect(joinCodeInputSchema.safeParse("CCMM_123").success).toBe(false);
  });

  it("defaults approved role to VIEWER and disallows OWNER via join approval", () => {
    const parsedDefault = approveJoinRequestSchema.parse({});
    expect(parsedDefault.role).toBe("VIEWER");
    expect(approveJoinRequestSchema.safeParse({ role: "TREASURER", displayTitle: "Logistik" }).success).toBe(true);
    expect(approveJoinRequestSchema.safeParse({ role: "OWNER" }).success).toBe(false);
  });
});
