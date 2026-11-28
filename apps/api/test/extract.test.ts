import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { extractedPageSchema } from "@seo-auditor/shared";
import {
  analyzePage,
  checkDescription,
  checkH1Count,
  checkImageAlt,
  checkTitle,
} from "../src/audit/checks.js";
import { extractPage } from "../src/audit/extract.js";

const source = new URL("https://example.com/landing?private=value#fragment");

async function fixture(name: string) {
  const html = await readFile(
    new URL(`./fixtures/${name}.html`, import.meta.url),
    "utf8",
  );
  const page = extractPage({
    html,
    sourceUrl: source,
    finalUrl: source,
    httpStatus: 200,
    robotsHeader: ["noarchive"],
  });
  return extractedPageSchema.parse(page);
}

describe("HTML extraction and SEO checks", () => {
  it("extracts metadata, headings, images, robots, visible text and classified links", async () => {
    const page = await fixture("valid");
    expect(page).toMatchObject({
      sourceUrl: "https://example.com/landing",
      finalUrl: "https://example.com/landing",
      httpStatus: 200,
      title: "Example Garden",
      description: "A guide to growing vegetables.",
      canonicalUrl: "https://example.com/guide/garden",
      viewport: "width=device-width, initial-scale=1",
      headings: {
        total: 3,
        h1Count: 1,
        samples: [
          { level: 1, text: "Example Garden" },
          { level: 2, text: "Vegetables" },
          { level: 3, text: "Tomatoes" },
        ],
      },
      images: { total: 2, missingAltCount: 0, emptyAltCount: 1 },
      links: {
        internal: {
          total: 1,
          samples: [{ url: "https://example.com/guide/seeds", text: "Seeds" }],
        },
        external: {
          total: 1,
          samples: [{ url: "https://grow.example.org/soil", text: "Soil" }],
        },
      },
      robots: {
        total: 3,
        samples: [
          { source: "x-robots-tag", value: "noarchive" },
          { source: "robots", value: "index, follow" },
          { source: "googlebot", value: "max-snippet:120" },
        ],
      },
    });
    expect(page.visibleText).toContain("Grow healthy vegetables.");
    expect(page.visibleText).not.toMatch(
      /hidden words|injected script|template words/,
    );
    expect(analyzePage(page).map((finding) => finding.status)).toEqual(
      Array(6).fill("pass"),
    );
  });

  it("reports absent title and description as issues, and absent H1 as review", async () => {
    const page = await fixture("missing-metadata");
    expect(checkTitle(page)).toMatchObject({
      status: "issue",
      evidence: [{ label: "Title", value: null }],
    });
    expect(checkDescription(page)).toMatchObject({
      status: "issue",
      evidence: [{ label: "Meta description", value: null }],
    });
    expect(checkH1Count(page)).toMatchObject({
      status: "review",
      evidence: [{ label: "H1 count", value: 0 }],
    });
  });

  it("preserves missing alt separately from explicitly empty alt", async () => {
    const page = await fixture("image-alt");
    expect(page.images.samples.map(({ alt }) => alt)).toEqual([
      null,
      "",
      "A small garden",
    ]);
    expect(checkImageAlt(page)).toMatchObject({
      status: "issue",
      evidence: [
        { label: "Images inspected", value: 3 },
        { label: "Missing alt attributes", value: 1 },
        { label: "Explicitly empty alt attributes", value: 1 },
        {
          label: "Image without alt (source URL)",
          value: "https://example.com/missing.jpg",
        },
      ],
    });
  });

  it("accepts decorative empty alt and recovers malformed HTML", async () => {
    expect(checkImageAlt(await fixture("valid")).status).toBe("pass");
    const malformed = await fixture("malformed");
    expect(malformed.title).toBe("Recovered page");
    expect(malformed.visibleText).toContain("First paragraph Second paragraph");
  });

  it("uses full counts even when evidence samples are capped", () => {
    const html = `<title>   </title><meta name="description" content=" ">${"<img alt=''>".repeat(105)}<img src="/late.jpg"><h1>A</h1><h1>B</h1><p>${"x".repeat(2000)}</p>`;
    const page = extractedPageSchema.parse(
      extractPage({
        html,
        sourceUrl: source,
        finalUrl: source,
        httpStatus: 200,
        robotsHeader: [],
      }),
    );
    expect(page.images.samples).toHaveLength(100);
    expect(page.images.total).toBe(106);
    expect(checkImageAlt(page).evidence.at(-1)?.value).toBe(
      "https://example.com/late.jpg",
    );
    expect(checkH1Count(page).status).toBe("review");
    expect(checkTitle(page).status).toBe("issue");
    expect(checkDescription(page).status).toBe("issue");
    expect(page.visibleText).toHaveLength(1000);
  });
});
