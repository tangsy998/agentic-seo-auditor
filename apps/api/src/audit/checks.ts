import type { ExtractedPage, SeoFinding } from "@seo-auditor/shared";

export function checkTitle(page: ExtractedPage): SeoFinding {
  return {
    checkId: "page-title",
    status: page.title ? "pass" : "issue",
    severity: page.title ? "info" : "medium",
    description: page.title
      ? "The document title contains text."
      : "The document title is missing or blank.",
    evidence: [{ label: "Title", value: page.title }],
  };
}

export function checkDescription(page: ExtractedPage): SeoFinding {
  return {
    checkId: "meta-description",
    status: page.description ? "pass" : "issue",
    severity: page.description ? "info" : "low",
    description: page.description
      ? "The meta description contains text."
      : "The meta description is missing or blank.",
    evidence: [{ label: "Meta description", value: page.description }],
  };
}

export function checkImageAlt(page: ExtractedPage): SeoFinding {
  const { missingAltCount, emptyAltCount, missingAltSamples } = page.images;
  return {
    checkId: "image-alt",
    status: missingAltCount ? "issue" : "pass",
    severity: missingAltCount ? "medium" : "info",
    description: missingAltCount
      ? "Some images omit the alt attribute. Check whether each image needs a description or is decorative."
      : "Every inspected image declares an alt attribute. Empty alt may be appropriate for decorative images.",
    evidence: [
      { label: "Images inspected", value: page.images.total },
      { label: "Missing alt attributes", value: missingAltCount },
      { label: "Explicitly empty alt attributes", value: emptyAltCount },
      ...missingAltSamples.slice(0, 3).map(({ src }) => ({
        label: "Image without alt (source URL)",
        value: src,
      })),
    ],
  };
}

export function checkCanonical(page: ExtractedPage): SeoFinding {
  return {
    checkId: "canonical",
    status: page.canonicalUrl ? "pass" : "review",
    severity: page.canonicalUrl ? "info" : "low",
    description: page.canonicalUrl
      ? "A canonical URL is declared in the HTML."
      : "No usable HTML canonical URL was found. Review whether duplicate URLs need consolidation.",
    evidence: [{ label: "Declared canonical URL", value: page.canonicalUrl }],
  };
}

export function checkH1Count(page: ExtractedPage): SeoFinding {
  const { h1Count, samples } = page.headings;
  return {
    checkId: "h1-count",
    status: h1Count === 1 ? "pass" : "review",
    severity: h1Count === 1 ? "info" : "low",
    description:
      h1Count === 1
        ? "The HTML contains one H1."
        : "Review whether the H1 structure makes the page topic clear.",
    evidence: [
      { label: "H1 count", value: h1Count },
      ...samples
        .filter(({ level }) => level === 1)
        .slice(0, 3)
        .map(({ text }) => ({ label: "H1 text", value: text })),
    ],
  };
}

export function checkViewport(page: ExtractedPage): SeoFinding {
  return {
    checkId: "viewport",
    status: page.viewport ? "pass" : "review",
    severity: page.viewport ? "info" : "low",
    description: page.viewport
      ? "Viewport metadata is present."
      : "Viewport metadata is missing or blank. Review mobile rendering.",
    evidence: [{ label: "Viewport content", value: page.viewport }],
  };
}

export function analyzePage(page: ExtractedPage) {
  return [
    checkTitle,
    checkDescription,
    checkImageAlt,
    checkCanonical,
    checkH1Count,
    checkViewport,
  ].map((check) => check(page));
}
