import {
  recommendationDraftSchema,
  type ExtractedPage,
  type Recommendation,
  type SeoFinding,
} from "@seo-auditor/shared";

type Action = Pick<
  Recommendation,
  "actionId" | "category" | "title" | "action"
> & {
  findingId: SeoFinding["checkId"];
  applies?: (page: ExtractedPage) => boolean;
};

const actions: readonly Action[] = [
  {
    actionId: "write-title",
    findingId: "page-title",
    category: "metadata",
    title: "Write a descriptive page title",
    action: "Add a concise document title that reflects the page’s main topic.",
  },
  {
    actionId: "write-description",
    findingId: "meta-description",
    category: "metadata",
    title: "Write a page description",
    action:
      "Add a short, specific meta description that summarizes the page for readers.",
  },
  {
    actionId: "review-image-alt",
    findingId: "image-alt",
    category: "accessibility",
    title: "Review images with missing alt attributes",
    action:
      "Describe informative images in context. Use an empty alt attribute for images confirmed to be decorative.",
  },
  {
    actionId: "review-canonical",
    findingId: "canonical",
    category: "indexing",
    title: "Check whether a canonical URL would help",
    action:
      "Look for duplicate URLs serving this content. If consolidation is needed, declare the preferred URL.",
  },
  {
    actionId: "add-main-heading",
    findingId: "h1-count",
    category: "content",
    title: "Consider a main heading",
    action:
      "Review whether a descriptive H1 would help readers identify the main topic.",
    applies: (page) => page.headings.h1Count === 0,
  },
  {
    actionId: "clarify-main-heading",
    findingId: "h1-count",
    category: "content",
    title: "Review the main heading structure",
    action:
      "Check whether the H1 headings make the page’s topic and section structure clear.",
    applies: (page) => page.headings.h1Count > 1,
  },
  {
    actionId: "review-viewport",
    findingId: "viewport",
    category: "mobile",
    title: "Check the page on a narrow screen",
    action:
      "Review the layout on mobile and add appropriate viewport metadata if it is needed.",
  },
];

export function eligibleActions(page: ExtractedPage, findings: SeoFinding[]) {
  return actions.filter(
    ({ findingId, applies }) =>
      findings.some(
        ({ checkId, status }) => checkId === findingId && status !== "pass",
      ) &&
      (!applies || applies(page)),
  );
}

export function validateRecommendations(
  output: unknown,
  eligible: readonly Action[],
  observed: ReadonlySet<string>,
  findings: SeoFinding[],
): Recommendation[] | undefined {
  const parsed = recommendationDraftSchema.safeParse(output);
  if (!parsed.success) return undefined;
  const used = new Set<string>();
  const recommendations: Recommendation[] = [];
  for (const { actionId, findingId } of parsed.data.proposals) {
    const action = eligible.find(
      (item) => item.actionId === actionId && item.findingId === findingId,
    );
    const finding = findings.find(({ checkId }) => checkId === findingId);
    if (!action || !finding || !observed.has(findingId) || used.has(findingId))
      return undefined;
    used.add(findingId);
    recommendations.push({
      actionId,
      findingId,
      title: action.title,
      action: action.action,
      category: action.category,
      severity: finding.severity === "medium" ? "medium" : "low",
    });
  }
  return recommendations;
}

type ToolSnapshot = {
  inspectMetadata: {
    title: string | null;
    description: string | null;
    hasCanonical: boolean;
    viewport: string | null;
    httpStatus: number;
  };
  inspectContent: {
    headings: { level: number; text: string }[];
    excerpt: string;
    h1Count: number;
  };
  inspectFindings: {
    checkId: string;
    status: string;
    evidence: { label: string; value: string | number | null }[];
  }[];
};

export function createAuditScope(
  page: ExtractedPage,
  findings: SeoFinding[],
  maxCalls: number,
) {
  const observed = new Set<string>();
  const observations: Partial<ToolSnapshot> = {};
  let calls = 0;
  let exceeded = false;
  const readers: { [Key in keyof ToolSnapshot]: () => ToolSnapshot[Key] } = {
    inspectMetadata: () => ({
      title: page.title?.slice(0, 160) ?? null,
      description: page.description?.slice(0, 160) ?? null,
      hasCanonical: page.canonicalUrl !== null,
      viewport: page.viewport?.slice(0, 80) ?? null,
      httpStatus: page.httpStatus,
    }),
    inspectContent: () => ({
      headings: page.headings.samples
        .slice(0, 4)
        .map(({ level, text }) => ({ level, text: text.slice(0, 100) })),
      excerpt: page.visibleText.slice(0, 480),
      h1Count: page.headings.h1Count,
    }),
    inspectFindings: () =>
      findings.map(({ checkId, status, evidence }) => ({
        checkId,
        status,
        evidence: evidence.map(({ label, value }) => ({
          label,
          value: typeof value === "string" ? value.slice(0, 100) : value,
        })),
      })),
  };
  return {
    observed,
    observations,
    get calls() {
      return calls;
    },
    get exceeded() {
      return exceeded;
    },
    read<Key extends keyof ToolSnapshot>(
      name: Key,
    ): ToolSnapshot[Key] | { unavailable: true } {
      if (calls >= maxCalls) {
        exceeded = true;
        return { unavailable: true };
      }
      calls++;
      const data = readers[name]();
      observations[name] = data;
      if (name === "inspectFindings")
        for (const { checkId } of findings) observed.add(checkId);
      return data;
    },
  };
}

export type AuditScope = ReturnType<typeof createAuditScope>;
