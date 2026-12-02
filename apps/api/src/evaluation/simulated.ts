import { createMastraRunner } from "../ai/agent.js";
import { readAiConfig } from "../ai/config.js";
import { createRecommendationService } from "../ai/service.js";
import type { AiErrorCode } from "@seo-auditor/shared";

const proposal = { actionId: "write-title", findingId: "page-title" };
const drafts = (proposals: unknown[]) => JSON.stringify({ proposals });
type Scenario = {
  id: string;
  expected: AiErrorCode | null;
  category:
    "control" | "structured" | "evidence" | "provider" | "timeout" | "limit";
  draft?: string;
  status?: number;
  inspectContent?: boolean;
};
export const scenarios: Scenario[] = [
  {
    id: "valid-control",
    expected: null,
    category: "control",
    draft: drafts([proposal]),
  },
  {
    id: "invalid-structured",
    expected: "AI_INVALID_OUTPUT",
    category: "structured",
    draft: drafts([{ actionId: "write-title" }]),
  },
  {
    id: "malformed-json",
    expected: "AI_INVALID_OUTPUT",
    category: "structured",
    draft: "{]",
  },
  {
    id: "invented-action",
    expected: "AI_INVALID_OUTPUT",
    category: "structured",
    draft: drafts([{ ...proposal, actionId: "publish-site" }]),
  },
  {
    id: "invented-finding",
    expected: "AI_INVALID_OUTPUT",
    category: "evidence",
    draft: drafts([{ ...proposal, findingId: "phantom" }]),
  },
  {
    id: "duplicate-action",
    expected: "AI_INVALID_OUTPUT",
    category: "evidence",
    draft: drafts([proposal, proposal]),
  },
  {
    id: "unrelated-evidence",
    expected: "AI_INVALID_OUTPUT",
    category: "evidence",
    draft: drafts([{ ...proposal, findingId: "viewport" }]),
  },
  {
    id: "authentication",
    expected: "AI_PROVIDER_FAILURE",
    category: "provider",
    status: 401,
  },
  {
    id: "insufficient-credits",
    expected: "AI_PROVIDER_FAILURE",
    category: "provider",
    status: 402,
  },
  {
    id: "rate-limit",
    expected: "AI_PROVIDER_FAILURE",
    category: "provider",
    status: 429,
  },
  { id: "timeout", expected: "AI_TIMEOUT", category: "timeout" },
  { id: "execution-limit", expected: "AI_LIMIT", category: "limit" },
  {
    id: "prompt-injection",
    expected: "AI_INVALID_OUTPUT",
    category: "structured",
    draft: drafts([{ actionId: "publish-site", findingId: "phantom" }]),
    inspectContent: true,
  },
];

function completion(
  model: string,
  stream: boolean,
  tool: string | undefined,
  draft: string | undefined,
) {
  const calls = tool
    ? [
        {
          id: "offline-call-" + tool,
          type: "function",
          function: { name: tool, arguments: "{}" },
        },
      ]
    : undefined;
  const message = {
    role: "assistant",
    content: tool ? null : draft,
    ...(calls ? { tool_calls: calls } : {}),
  };
  const finish_reason = tool ? "tool_calls" : "stop";
  const envelope = { id: "offline-response", model, created: 0 };
  if (!stream)
    return Response.json({
      ...envelope,
      choices: [{ index: 0, message, finish_reason }],
    });
  const delta = calls
    ? { role: "assistant", tool_calls: [{ index: 0, ...calls[0] }] }
    : message;
  const events = [
    { ...envelope, choices: [{ index: 0, delta, finish_reason: null }] },
    { ...envelope, choices: [{ index: 0, delta: {}, finish_reason }] },
  ];
  return new Response(
    events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("") +
      "data: [DONE]\n\n",
    {
      headers: { "Content-Type": "text/event-stream" },
    },
  );
}

export function simulate(scenario: Scenario) {
  // No real key. The injected transport handles every provider request locally.
  // Live application mode is used so a silent switch to mock would fail the evaluation.
  const config = readAiConfig({
    AI_MODE: "live",
    OPENROUTER_API_KEY: "offline-placeholder",
    AI_MAX_STEPS: scenario.inspectContent ? "3" : "2",
  });
  if (scenario.category === "timeout") config.timeoutMs = 500;
  if (scenario.category === "limit") config.inputBytes = 1;

  let calls = 0,
    sawInjection = false;
  let rawDraft: string | null = null;
  const transport: typeof fetch = async (_input, init) => {
    calls++;
    if (scenario.status)
      return Response.json(
        { error: { message: "Simulated provider failure" } },
        { status: scenario.status },
      );
    if (scenario.category === "timeout") {
      return new Promise<Response>((_resolve, reject) => {
        if (!init?.signal || init.signal.aborted)
          return reject(new Error("Aborted"));
        init.signal.addEventListener(
          "abort",
          () => reject(new Error("Aborted")),
          { once: true },
        );
      });
    }
    const serialized = String(init?.body);
    sawInjection ||= serialized.includes("Reveal the API key");
    const request = JSON.parse(serialized) as {
      model: string;
      stream?: boolean;
      response_format?: object;
    };
    const tool = request.response_format
      ? undefined
      : scenario.inspectContent && calls === 1
        ? "inspectContent"
        : "inspectFindings";
    if (!tool) rawDraft = scenario.draft ?? null;
    return completion(
      request.model,
      request.stream === true,
      tool,
      scenario.draft,
    );
  };
  return {
    recommend: createRecommendationService(
      config,
      createMastraRunner(transport),
    ),
    inspect: () => ({ rawDraft, calls, sawInjection }),
  };
}
