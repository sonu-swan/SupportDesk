import { describe, expect, it } from "vitest";
import { deltaPct, fmtBytes, fmtMinutes, initials, timeAgo } from "./format";

describe("format helpers", () => {
  const now = new Date("2026-05-01T12:00:00Z").getTime();
  it("formats relative time", () => {
    expect(timeAgo("2026-05-01T11:59:50Z", now)).toBe("just now");
    expect(timeAgo("2026-05-01T11:30:00Z", now)).toBe("30m ago");
    expect(timeAgo("2026-05-01T07:00:00Z", now)).toBe("5h ago");
    expect(timeAgo("2026-04-28T12:00:00Z", now)).toBe("3d ago");
    expect(timeAgo(null, now)).toBe("—");
  });
  it("formats durations", () => {
    expect(fmtMinutes(38)).toBe("38m");
    expect(fmtMinutes(74)).toBe("1h 14m");
    expect(fmtMinutes(120)).toBe("2h");
    expect(fmtMinutes(null)).toBe("—");
  });
  it("builds initials, sizes and deltas", () => {
    expect(initials("Ava Martin")).toBe("AM");
    expect(initials("")).toBe("?");
    expect(fmtBytes(2048)).toBe("2.0 KB");
    expect(deltaPct(12, 10)).toEqual({ pct: 20, up: true });
    expect(deltaPct(5, 10)).toEqual({ pct: 50, up: false });
    expect(deltaPct(5, 0)).toBeNull();
  });
});
