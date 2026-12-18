import { describe, expect, it } from "vitest";

import { formatBytes, percent, titleCase, toNumber } from "./utils";

describe("formatBytes", () => {
  it("returns 0 B for empty values", () => {
    expect(formatBytes(null)).toBe("0 B");
    expect(formatBytes(0)).toBe("0 B");
  });

  it("scales units", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(formatBytes(10 * 1024 * 1024)).toBe("10 MB");
  });
});

describe("titleCase", () => {
  it("converts snake case to title case", () => {
    expect(titleCase("roc_auc")).toBe("Roc Auc");
    expect(titleCase("final_validation")).toBe("Final Validation");
  });
});

describe("percent", () => {
  it("rounds a fraction to a percentage", () => {
    expect(percent(0.456)).toBe("46%");
    expect(percent(1)).toBe("100%");
    expect(percent(undefined)).toBe("—");
  });
});

describe("toNumber", () => {
  it("parses finite numeric values", () => {
    expect(toNumber(3.5)).toBe(3.5);
    expect(toNumber("42")).toBe(42);
    expect(toNumber("")).toBeNull();
    expect(toNumber("abc")).toBeNull();
    expect(toNumber(Number.POSITIVE_INFINITY)).toBeNull();
  });
});
