import { describe, expect, it } from "vitest";
import { coreStyles } from "../../src/resources/theme/core.globals";

const css = coreStyles.toString();
const [main, reduced] = css.split("@media (prefers-reduced-motion: reduce)");

const declared = (block: string, prefix: string) =>
  [
    ...block.matchAll(new RegExp(`(${prefix}[a-z0-9-]+):\\s*([^;]+);`, "g")),
  ].map((m) => [m[1], m[2].trim()] as const);

describe("Material 3 motion tokens", () => {
  it("declares every duration from short1 to extra-long4 in rising order", () => {
    const durations = declared(main, "--md-sys-motion-duration-");
    expect(durations).toHaveLength(16);
    const ms = durations.map(([, v]) => parseInt(v, 10));
    expect([...ms].sort((a, b) => a - b)).toEqual(ms);
    expect(ms[0]).toBe(50);
    expect(ms[15]).toBe(1000);
  });

  it("declares the standard and emphasized easings and the Expressive springs", () => {
    const names = declared(main, "--md-sys-motion-easing-").map(([n]) => n);
    for (const n of [
      "standard",
      "standard-accelerate",
      "standard-decelerate",
      "emphasized",
      "emphasized-accelerate",
      "emphasized-decelerate",
    ]) {
      expect(names).toContain(`--md-sys-motion-easing-${n}`);
    }
    const springs = declared(main, "--md-sys-motion-spring-").map(([n]) => n);
    expect(springs.filter((n) => !n.endsWith("-duration"))).toHaveLength(6);
  });

  it("drops every duration to 1 ms when reduced motion is asked for", () => {
    const timed = declared(main, "--md-sys-motion-").filter(([n]) =>
      /duration/.test(n)
    );
    const still = new Map(declared(reduced, "--md-sys-motion-"));
    for (const [name] of timed) {
      expect(still.get(name), name).toBe("1ms");
    }
  });
});
