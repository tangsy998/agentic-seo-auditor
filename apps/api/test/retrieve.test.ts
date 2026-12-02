import type { IncomingHttpHeaders } from "node:http";
import { addAbortSignal, PassThrough, Readable } from "node:stream";
import { setTimeout } from "node:timers/promises";
import { describe, expect, it, vi } from "vitest";
import { connectionOptions, createPageFetcher } from "../src/audit/retrieve.js";

const publicAddress = "93.184.215.14";
const resolvePublic = async () => [publicAddress];
const target = "https://example.com/start";

function html(): {
  status: number;
  headers: IncomingHttpHeaders;
  body: Readable;
} {
  return {
    status: 200,
    headers: { "content-type": "text/html; charset=UTF-8" },
    body: Readable.from([Buffer.from("<title>OK</title>")]),
  };
}

describe("public webpage retrieval", () => {
  it("redacts upstream TLS diagnostics", async () => {
    const request = vi.fn(async () => {
      throw new Error("Certificate diagnostic with synthetic private details");
    });
    await expect(
      createPageFetcher({ resolve: resolvePublic, request })(target),
    ).rejects.toMatchObject({
      code: "FETCH_FAILED",
      status: 502,
      message: "The webpage could not be retrieved.",
    });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it.each([
    "https://localhost./",
    "http://example.local/",
    "http://127.1/",
    "http://0x7f000001/",
    "http://0177.0.0.1/",
    "http://%31%32%37.0.0.1/",
    "http://[::]/",
    "http://[ff02::1]/",
    "http://2130706433/",
    "http://169.254.169.254/",
    "http://[::1]/",
    "http://[::ffff:10.0.0.1]/",
    "http://[fc00::1]/",
    "http://[fe80::1]/",
  ])(
    "blocks a local name or any IP literal before DNS or transport: %s",
    async (url) => {
      const resolve = vi.fn(resolvePublic);
      const request = vi.fn(async () => html());
      await expect(
        createPageFetcher({ resolve, request })(url),
      ).rejects.toMatchObject({ code: "BLOCKED_URL", status: 400 });
      expect(resolve).not.toHaveBeenCalled();
      expect(request).not.toHaveBeenCalled();
    },
  );

  it.each([
    "10.0.0.1",
    "127.0.0.2",
    "169.254.0.8",
    "172.16.0.1",
    "192.168.0.1",
    "100.64.1.1",
    "198.18.0.1",
    "192.0.2.1",
    "224.0.0.1",
    "240.0.0.1",
    "fe80::1",
    "::ffff:127.0.0.1",
  ])(
    "rejects even a mixed public and blocked DNS answer: %s",
    async (address) => {
      const request = vi.fn(async () => html());
      const fetchPage = createPageFetcher({
        resolve: async () => [publicAddress, address],
        request,
      });
      await expect(fetchPage(target)).rejects.toMatchObject({
        code: "BLOCKED_URL",
      });
      expect(request).not.toHaveBeenCalled();
    },
  );

  it("pins each independent DNS result and preserves the original Host and TLS identity", async () => {
    const resolve = vi
      .fn<(hostname: string) => Promise<string[]>>()
      .mockResolvedValueOnce([publicAddress])
      .mockResolvedValueOnce(["8.8.8.8"]);
    const first = Readable.from([]);
    const request = vi
      .fn(async () => html())
      .mockResolvedValueOnce({
        status: 302,
        headers: { location: "https://www.example.org/final?name=value" },
        body: first,
      });
    const result = await createPageFetcher({ resolve, request })(target);
    expect(result.finalUrl.hostname).toBe("www.example.org");
    expect(resolve.mock.calls.map((args) => args[0])).toEqual([
      "example.com",
      "www.example.org",
    ]);
    expect(request).toHaveBeenNthCalledWith(
      1,
      new URL(target),
      publicAddress,
      expect.any(AbortSignal),
    );
    expect(request).toHaveBeenNthCalledWith(
      2,
      result.finalUrl,
      "8.8.8.8",
      expect.any(AbortSignal),
    );
    expect(first.destroyed).toBe(true);
    expect(
      connectionOptions(
        result.finalUrl,
        "8.8.8.8",
        new AbortController().signal,
      ),
    ).toMatchObject({
      hostname: "8.8.8.8",
      servername: "www.example.org",
      rejectUnauthorized: true,
      path: "/final?name=value",
      agent: false,
      headers: { host: "www.example.org" },
    });
  });

  it.each([
    "http://example.org/",
    "https://[::1]/",
    "//127.0.0.1/",
    "https://localhost./",
    "https://user:pass@example.org/",
  ])("rejects unsafe redirect without dialing it: %s", async (location) => {
    const request = vi.fn(async () => ({
      status: 302,
      headers: { location },
      body: Readable.from([]),
    }));
    await expect(
      createPageFetcher({ resolve: resolvePublic, request })(target),
    ).rejects.toMatchObject({ status: 400 });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("checks redirect DNS independently even if the hostname stays the same", async () => {
    const resolve = vi
      .fn(resolvePublic)
      .mockResolvedValueOnce([publicAddress])
      .mockResolvedValueOnce(["127.0.0.1"]);
    const request = vi.fn(async () => ({
      status: 301,
      headers: { location: "/second" },
      body: Readable.from([]),
    }));
    await expect(
      createPageFetcher({ resolve, request })(target),
    ).rejects.toMatchObject({ code: "BLOCKED_URL" });
    expect(resolve).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("stops after two redirects and uses one deadline signal for every hop", async () => {
    const request = vi.fn(
      async (_url: URL, _address: string, signal: AbortSignal) => {
        expect(signal.aborted).toBe(false);
        return {
          status: 302,
          headers: { location: "/next" },
          body: Readable.from([]),
        };
      },
    );
    await expect(
      createPageFetcher({ resolve: resolvePublic, request })(target),
    ).rejects.toMatchObject({ code: "FETCH_FAILED" });
    expect(request).toHaveBeenCalledTimes(3);
    expect(new Set(request.mock.calls.map((call) => call[2])).size).toBe(1);
  });

  it("times out during DNS and cancels before transport", async () => {
    const request = vi.fn(async () => html());
    const resolve = async (_host: string, signal: AbortSignal) =>
      setTimeout(500, [publicAddress], { signal });
    const fetchPage = createPageFetcher({ resolve, request, timeoutMs: 20 });
    await expect(fetchPage(target)).rejects.toMatchObject({
      code: "FETCH_TIMEOUT",
      status: 504,
    });
    expect(request).not.toHaveBeenCalled();
  });

  it("times out while reading a stalled response", async () => {
    const body = new PassThrough();
    const keepAlive = setTimeout(500);
    const request = async (_url: URL, _ip: string, signal: AbortSignal) => ({
      ...html(),
      body: addAbortSignal(signal, body),
    });
    await expect(
      createPageFetcher({ resolve: resolvePublic, request, timeoutMs: 20 })(
        target,
      ),
    ).rejects.toMatchObject({ code: "FETCH_TIMEOUT" });
    expect(body.destroyed).toBe(true);
    await keepAlive;
  });

  it.each([
    [404, {}, "UPSTREAM_HTTP_ERROR"],
    [503, {}, "UPSTREAM_HTTP_ERROR"],
    [200, { "content-type": "application/json" }, "FETCH_FAILED"],
    [
      200,
      { "content-type": "text/html", "content-encoding": "gzip" },
      "FETCH_FAILED",
    ],
    [200, { "content-type": "text/html; charset=iso-8859-1" }, "FETCH_FAILED"],
    [
      200,
      { "content-type": "text/html; charset=utf-8-invalid" },
      "FETCH_FAILED",
    ],
    [
      200,
      { "content-type": "text/html", "content-length": "1048577" },
      "FETCH_FAILED",
    ],
  ] as const)(
    "rejects unsupported responses (HTTP %s, %j)",
    async (status, headers, code) => {
      const body = Readable.from([]);
      const fetchPage = createPageFetcher({
        resolve: resolvePublic,
        request: async () => ({ status, headers, body }),
      });
      await expect(fetchPage(target)).rejects.toMatchObject({
        code,
        status: 502,
      });
      expect(body.destroyed).toBe(true);
    },
  );

  it("enforces the streamed byte limit without a trustworthy Content-Length", async () => {
    const body = Readable.from([Buffer.alloc(1024 * 1024), Buffer.from("x")]);
    const fetchPage = createPageFetcher({
      resolve: resolvePublic,
      request: async () => ({ ...html(), body }),
    });
    await expect(fetchPage(target)).rejects.toMatchObject({
      code: "FETCH_FAILED",
      message: expect.stringContaining("1 MiB"),
    });
    expect(body.destroyed).toBe(true);
  });
});
