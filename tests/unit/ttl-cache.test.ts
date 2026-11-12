import { describe, expect, it, vi } from "vitest";
import { ttlCache } from "@/lib/cache/ttl";

describe("ttlCache", () => {
  it("loads once within the time limit, again after it", async () => {
    let t = 0;
    const load = vi.fn(async () => t);
    const cache = ttlCache(load, 1000, () => t);

    expect(await cache.get()).toBe(0);
    t = 999;
    expect(await cache.get()).toBe(0);
    expect(load).toHaveBeenCalledTimes(1);

    t = 1000;
    expect(await cache.get()).toBe(1000);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("shares one load between callers at the same moment", async () => {
    const load = vi.fn(async () => "x");
    const cache = ttlCache(load, 1000, () => 0);
    await Promise.all([cache.get(), cache.get(), cache.get()]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("never keeps a failed load", async () => {
    let fail = true;
    const load = vi.fn(async () => {
      if (fail) throw new Error("down");
      return "ok";
    });
    const cache = ttlCache(load, 1000, () => 0);
    await expect(cache.get()).rejects.toThrow("down");
    fail = false;
    expect(await cache.get()).toBe("ok");
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("clear forgets the value", async () => {
    const load = vi.fn(async () => "x");
    const cache = ttlCache(load, 1000, () => 0);
    await cache.get();
    cache.clear();
    await cache.get();
    expect(load).toHaveBeenCalledTimes(2);
  });
});
