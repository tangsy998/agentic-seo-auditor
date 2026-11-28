import { Resolver } from "node:dns/promises";
import { request as httpRequest, type IncomingHttpHeaders } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP } from "node:net";
import type { Readable } from "node:stream";
import { MIMEType } from "node:util";
import { auditRequestSchema } from "@seo-auditor/shared";
import { AuditError } from "./error.js";

const maxBytes = 1024 * 1024;
const redirects = new Set([301, 302, 303, 307, 308]);
// Deny nonpublic IPv4 and special-use ranges before constructing a socket.
const blocked = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  blocked.addSubnet(network, prefix);
}

type UpstreamResponse = {
  status: number;
  headers: IncomingHttpHeaders;
  body: Readable;
};
type Resolve = (hostname: string, signal: AbortSignal) => Promise<string[]>;
type Transport = (
  url: URL,
  address: string,
  signal: AbortSignal,
) => Promise<UpstreamResponse>;

export type FetchedPage = {
  sourceUrl: URL;
  finalUrl: URL;
  html: string;
  httpStatus: number;
  robotsHeader: string[];
};

function blockedUrl() {
  return new AuditError(
    "BLOCKED_URL",
    400,
    "The requested destination is outside the allowed public web.",
  );
}

function validateTarget(value: string) {
  const parsed = auditRequestSchema.safeParse({ url: value });
  if (!parsed.success)
    throw new AuditError(
      "INVALID_URL",
      400,
      "Enter an absolute HTTP or HTTPS URL without credentials or a custom port.",
    );
  const url = new URL(parsed.data.url);
  const hostname = url.hostname.replace(/\.$/, "");
  if (
    isIP(hostname.replace(/^\[|\]$/g, "")) ||
    hostname.length > 253 ||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(
      hostname,
    ) ||
    /\.(?:localhost|local|internal|test|invalid|example|onion|arpa|lan|home|corp)$/i.test(
      hostname,
    )
  )
    throw blockedUrl();
  url.hostname = hostname;
  url.hash = "";
  if (url.href.length > 2048) throw blockedUrl();
  return url;
}

async function resolvePublicCandidate(hostname: string, signal: AbortSignal) {
  signal.throwIfAborted();
  const resolver = new Resolver();
  const cancel = () => resolver.cancel();
  signal.addEventListener("abort", cancel, { once: true });
  try {
    return await resolver.resolve4(hostname + ".");
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}

export function connectionOptions(
  url: URL,
  address: string,
  signal: AbortSignal,
) {
  return {
    hostname: address,
    servername: url.hostname,
    rejectUnauthorized: true,
    path: url.pathname + url.search,
    agent: false as const,
    signal,
    headers: {
      host: url.host,
      accept: "text/html",
      "accept-encoding": "identity",
      "user-agent": "AgenticSEOAuditor/0.1",
    },
  };
}

const requestPinned: Transport = (url, address, signal) =>
  new Promise((resolve, reject) => {
    const request = url.protocol === "https:" ? httpsRequest : httpRequest;
    const outgoing = request(
      connectionOptions(url, address, signal),
      (response) => {
        resolve({
          status: response.statusCode ?? 0,
          headers: response.headers,
          body: response,
        });
      },
    );
    outgoing.on("error", reject);
    outgoing.end();
  });

async function readHtml(response: UpstreamResponse) {
  const { headers, body } = response;
  try {
    const type = new MIMEType(headers["content-type"] ?? "");
    const charset = type.params.get("charset")?.toLowerCase() ?? "utf-8";
    const encoding =
      headers["content-encoding"]?.trim().toLowerCase() ?? "identity";
    if (
      type.essence !== "text/html" ||
      charset !== "utf-8" ||
      encoding !== "identity"
    ) {
      throw new Error("Unsupported HTML representation");
    }
  } catch {
    throw new AuditError(
      "FETCH_FAILED",
      502,
      "The destination must return uncompressed UTF-8 HTML.",
    );
  }
  const tooLarge = () =>
    new AuditError(
      "FETCH_FAILED",
      502,
      "The webpage exceeds the 1 MiB response limit.",
    );
  if (Number(headers["content-length"]) > maxBytes) throw tooLarge();
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of body as AsyncIterable<Buffer>) {
    bytes += chunk.length;
    if (bytes > maxBytes) throw tooLarge();
    chunks.push(chunk);
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(
      Buffer.concat(chunks, bytes),
    );
  } catch {
    throw new AuditError(
      "FETCH_FAILED",
      502,
      "The webpage is not valid UTF-8.",
    );
  }
}

function redirectTarget(location: string, base: URL) {
  if (
    location.length > 2048 ||
    /[\\\s]/u.test(location) ||
    Array.from(location).some(
      (character) =>
        character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
    )
  )
    throw blockedUrl();
  const next = URL.parse(location, base);
  if (!next || (base.protocol === "https:" && next.protocol !== "https:"))
    throw blockedUrl();
  return validateTarget(next.href);
}

export function createPageFetcher({
  resolve = resolvePublicCandidate,
  request = requestPinned,
  timeoutMs = 10_000,
}: { resolve?: Resolve; request?: Transport; timeoutMs?: number } = {}) {
  return async (value: string): Promise<FetchedPage> => {
    const sourceUrl = validateTarget(value);
    let url = sourceUrl;
    const signal = AbortSignal.timeout(timeoutMs);
    try {
      for (let hop = 0; ; hop++) {
        signal.throwIfAborted();
        const addresses = await resolve(url.hostname, signal);
        signal.throwIfAborted();
        if (addresses.length === 0)
          throw new AuditError(
            "FETCH_FAILED",
            502,
            "The hostname has no IPv4 address.",
          );
        if (
          addresses.some(
            (address) => isIP(address) !== 4 || blocked.check(address),
          )
        )
          throw blockedUrl();
        const { status, headers, body } = await request(
          url,
          addresses[0],
          signal,
        );
        try {
          signal.throwIfAborted();
          if (redirects.has(status)) {
            if (hop === 2 || !headers.location)
              throw new AuditError(
                "FETCH_FAILED",
                502,
                "The redirect could not be followed within the two-hop limit.",
              );
            url = redirectTarget(headers.location, url);
            continue;
          }
          if (status < 200 || status > 299) {
            throw new AuditError(
              "UPSTREAM_HTTP_ERROR",
              502,
              `The webpage returned HTTP ${status}.`,
            );
          }
          const html = await readHtml({ status, headers, body });
          signal.throwIfAborted();
          const robots = headers["x-robots-tag"];
          return {
            sourceUrl,
            finalUrl: url,
            html,
            httpStatus: status,
            robotsHeader:
              typeof robots === "string" ? [robots] : (robots ?? []),
          };
        } finally {
          body.destroy();
        }
      }
    } catch (error) {
      if (signal.aborted)
        throw new AuditError(
          "FETCH_TIMEOUT",
          504,
          "The webpage retrieval timed out.",
        );
      if (error instanceof AuditError) throw error;
      throw new AuditError(
        "FETCH_FAILED",
        502,
        "The webpage could not be retrieved.",
      );
    }
  };
}

export const fetchPublicHtml = createPageFetcher();
