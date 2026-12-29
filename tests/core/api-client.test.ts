import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch, invalidateApiCache, isAbortError } from "@/components/api-client";

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify({ success: true, data }), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("api-client caching, deduplication, invalidation, and abort", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    invalidateApiCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    invalidateApiCache();
  });

  it("caches reference GET endpoints automatically for 30s and expires after TTL", async () => {
    fetchMock.mockImplementation(async () => jsonResponse([{ id: "acc-1" }]));

    const first = await apiFetch<Array<{ id: string }>>(
      "/api/v1/organizations/org-1/accounts"
    );
    const second = await apiFetch<Array<{ id: string }>>(
      "/api/v1/organizations/org-1/accounts"
    );

    expect(first).toEqual([{ id: "acc-1" }]);
    expect(second).toEqual([{ id: "acc-1" }]);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(30_001);

    await apiFetch("/api/v1/organizations/org-1/accounts");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("respects explicit cacheTtlMs: 0 to bypass reference cache and custom cacheTtlMs on non-reference GETs", async () => {
    fetchMock.mockImplementation(async () => jsonResponse({ ok: true }));

    await apiFetch("/api/v1/organizations/org-1/categories", { cacheTtlMs: 0 });
    await apiFetch("/api/v1/organizations/org-1/categories", { cacheTtlMs: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await apiFetch("/api/v1/organizations/org-1/dashboard", { cacheTtlMs: 5_000 });
    await apiFetch("/api/v1/organizations/org-1/dashboard", { cacheTtlMs: 5_000 });
    expect(fetchMock).toHaveBeenCalledTimes(3);

    vi.advanceTimersByTime(5_001);
    await apiFetch("/api/v1/organizations/org-1/dashboard", { cacheTtlMs: 5_000 });
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("deduplicates concurrent identical GET requests without custom AbortSignal", async () => {
    let resolveFetch!: (value: Response) => void;
    fetchMock.mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        })
    );

    const p1 = apiFetch<{ count: number }>("/api/v1/organizations/org-1/dashboard");
    const p2 = apiFetch<{ count: number }>("/api/v1/organizations/org-1/dashboard");

    expect(fetchMock).toHaveBeenCalledTimes(1);

    resolveFetch(jsonResponse({ count: 42 }));
    const [r1, r2] = await Promise.all([p1, p2]);

    expect(r1).toEqual({ count: 42 });
    expect(r2).toEqual({ count: 42 });
  });

  it("auto-invalidates matching org cache entries after non-GET mutations", async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("org-1")) {
        return jsonResponse({ org: "org-1" });
      }
      return jsonResponse({ org: "org-2" });
    });

    await apiFetch("/api/v1/organizations/org-1/accounts");
    await apiFetch("/api/v1/organizations/org-2/accounts");
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await apiFetch("/api/v1/organizations/org-1/transactions", {
      method: "POST",
      body: { amount: "1000" },
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);

    await apiFetch("/api/v1/organizations/org-2/accounts");
    expect(fetchMock).toHaveBeenCalledTimes(3);

    await apiFetch("/api/v1/organizations/org-1/accounts");
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("forwards AbortSignal to fetch and re-throws AbortError cleanly", async () => {
    const controller = new AbortController();

    fetchMock.mockImplementation((_input, init) => {
      return new Promise<Response>((_resolve, reject) => {
        const sig = init?.signal;
        if (sig?.aborted) {
          reject(new DOMException("The operation was aborted.", "AbortError"));
          return;
        }
        sig?.addEventListener("abort", () => {
          reject(new DOMException("The operation was aborted.", "AbortError"));
        });
      });
    });

    const promise = apiFetch("/api/v1/organizations/org-1/transactions", {
      signal: controller.signal,
    });

    controller.abort();

    let caught: unknown;
    try {
      await promise;
    } catch (err) {
      caught = err;
    }

    expect(isAbortError(caught)).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/organizations/org-1/transactions",
      expect.objectContaining({ signal: controller.signal })
    );
  });
});
