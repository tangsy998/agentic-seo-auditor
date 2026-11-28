import { load } from "cheerio";
import type { ExtractedPage } from "@seo-auditor/shared";
import type { FetchedPage } from "./retrieve.js";

const maxSamples = 100;
const brief = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, 300);
const optional = (value: string | undefined) =>
  value === undefined ? null : brief(value);

function displayUrl(url: URL) {
  return url.origin + url.pathname;
}

function resolveWebUrl(href: string | undefined, base: URL) {
  if (!href?.trim() || href.trim().startsWith("#")) return null;
  const url = URL.parse(href, base);
  if (
    !url ||
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password
  )
    return null;
  return displayUrl(url).length <= 2048 ? url : null;
}

export function extractPage(page: FetchedPage): ExtractedPage {
  const $ = load(page.html, { scriptingEnabled: false });
  const metadata = $("head meta").toArray();
  const meta = (name: string) => {
    const tag = metadata.find(
      (element) => $(element).attr("name")?.trim().toLowerCase() === name,
    );
    return tag ? optional($(tag).attr("content")) : null;
  };
  const canonical = $("head link[rel]")
    .toArray()
    .find((element) =>
      $(element).attr("rel")?.toLowerCase().split(/\s+/).includes("canonical"),
    );
  const base =
    resolveWebUrl($("head base[href]").first().attr("href"), page.finalUrl) ??
    page.finalUrl;
  const canonicalUrl = resolveWebUrl(
    canonical ? $(canonical).attr("href") : undefined,
    base,
  );
  const robots: ExtractedPage["robots"] = { total: 0, samples: [] };
  const appendRobot = (
    source: ExtractedPage["robots"]["samples"][number]["source"],
    value: string,
  ) => {
    robots.total++;
    if (robots.samples.length < maxSamples)
      robots.samples.push({ source, value: brief(value) });
  };
  for (const value of page.robotsHeader) appendRobot("x-robots-tag", value);
  for (const element of metadata) {
    const name = $(element).attr("name")?.trim().toLowerCase();
    const value = $(element).attr("content");
    if (
      value !== undefined &&
      (name === "robots" || name === "googlebot" || name === "googlebot-news")
    ) {
      appendRobot(name, value);
    }
  }

  $("script, style, template, noscript").remove();
  const headings: ExtractedPage["headings"] = {
    total: 0,
    h1Count: 0,
    samples: [],
  };
  $("body h1, body h2, body h3").each((_index, element) => {
    const level = element.name === "h1" ? 1 : element.name === "h2" ? 2 : 3;
    headings.total++;
    if (level === 1) headings.h1Count++;
    if (headings.samples.length < maxSamples)
      headings.samples.push({ level, text: brief($(element).text()) });
  });

  const images: ExtractedPage["images"] = {
    total: 0,
    missingAltCount: 0,
    emptyAltCount: 0,
    samples: [],
    missingAltSamples: [],
  };
  $("body img").each((_index, element) => {
    images.total++;
    const alt = $(element).attr("alt");
    if (alt === undefined) images.missingAltCount++;
    if (alt === "") images.emptyAltCount++;
    const keepMissing =
      alt === undefined && images.missingAltSamples.length < maxSamples;
    if (images.samples.length < maxSamples || keepMissing) {
      const src = resolveWebUrl($(element).attr("src"), base);
      const image = {
        alt: alt?.slice(0, 300) ?? null,
        src: src ? displayUrl(src) : null,
      };
      if (images.samples.length < maxSamples) images.samples.push(image);
      if (keepMissing) images.missingAltSamples.push(image);
    }
  });

  const links: ExtractedPage["links"] = {
    internal: { total: 0, samples: [] },
    external: { total: 0, samples: [] },
  };
  $("body a[href]").each((_index, element) => {
    const url = resolveWebUrl($(element).attr("href"), base);
    if (!url) return;
    const group =
      url.hostname === page.finalUrl.hostname ? links.internal : links.external;
    group.total++;
    if (group.samples.length < maxSamples)
      group.samples.push({
        url: displayUrl(url),
        text: brief($(element).text()),
      });
  });

  $("body [hidden], body svg").remove();
  const textParts: string[] = [];
  const stack = $("body:not([hidden])").contents().toArray().reverse();
  let textLength = 0;
  while (stack.length && textLength < 1000) {
    const node = stack.pop();
    if (!node) break;
    if (node.type === "text") {
      const text = node.data
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 1000 - textLength);
      if (text) {
        textParts.push(text);
        textLength += text.length + 1;
      }
    } else if ("children" in node) {
      for (let index = node.children.length - 1; index >= 0; index--)
        stack.push(node.children[index]);
    }
  }

  return {
    sourceUrl: displayUrl(page.sourceUrl),
    finalUrl: displayUrl(page.finalUrl),
    httpStatus: page.httpStatus,
    title: $("head title").length
      ? brief($("head title").first().text())
      : null,
    description: meta("description"),
    viewport: meta("viewport"),
    canonicalUrl: canonicalUrl ? displayUrl(canonicalUrl) : null,
    robots,
    headings,
    images,
    links,
    visibleText: textParts.join(" "),
  };
}
