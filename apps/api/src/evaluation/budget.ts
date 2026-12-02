import { parseArgs } from "node:util";

export function parseOptions(args: string[], live: boolean) {
  const commandOptions = {
    args,
    options: {
      mode: { type: "string" },
      case: { type: "string", multiple: true },
      out: { type: "string" },
      repetitions: { type: "string" },
      "allow-live": { type: "boolean" },
      "max-cases": { type: "string" },
      "max-requests": { type: "string" },
      "max-repetitions": { type: "string" },
      "budget-usd": { type: "string" },
      "estimated-request-usd": { type: "string" },
    },
  } as const;
  let parsed: ReturnType<typeof parseArgs<typeof commandOptions>>;
  try {
    parsed = parseArgs(commandOptions);
  } catch {
    throw new Error("Invalid evaluation arguments. See README.md.");
  }
  const { values } = parsed;
  const integer = (value: string | undefined, max: number, name: string) => {
    if (
      !value ||
      !/^\d+$/.test(value) ||
      Number(value) < 1 ||
      Number(value) > max
    )
      throw new Error(`--${name} must be an integer from 1 to ${max}.`);
    return Number(value);
  };
  const usd = (value: string | undefined, name: string) => {
    if (
      !value ||
      !/^\d+(?:\.\d{1,9})?$/.test(value) ||
      Number(value) <= 0 ||
      Number(value) > 10
    ) {
      throw new Error(
        `--${name} must be a positive USD amount no greater than 10, with up to 9 decimal places.`,
      );
    }
    return Number(value);
  };
  const repetitions = integer(values.repetitions ?? "1", 5, "repetitions");
  const mode = values.mode ?? "all";
  if (!["all", "mock", "simulated"].includes(mode))
    throw new Error("Offline --mode must be all, mock, or simulated.");
  if (live && !values["allow-live"])
    throw new Error(
      "Live evaluation requires --allow-live and explicit case, request, repetition, and USD limits.",
    );
  if (
    !live &&
    (values["allow-live"] ||
      values["max-cases"] ||
      values["max-requests"] ||
      values["max-repetitions"] ||
      values["budget-usd"] ||
      values["estimated-request-usd"])
  ) {
    throw new Error(
      "Live authorization and budgets are accepted only by eval:live.",
    );
  }
  if (live && values.mode)
    throw new Error("Use eval for offline mode selection.");
  if (mode === "simulated" && values.case?.length)
    throw new Error(
      "Case filtering applies to the fixture dataset, not standalone provider scenarios.",
    );
  const limits = live
    ? {
        maxCases: integer(values["max-cases"], 12, "max-cases"),
        maxRequests: integer(values["max-requests"], 60, "max-requests"),
        maxRepetitions: integer(
          values["max-repetitions"],
          5,
          "max-repetitions",
        ),
        budgetUsd: usd(values["budget-usd"], "budget-usd"),
        estimatedRequestUsd: usd(
          values["estimated-request-usd"],
          "estimated-request-usd",
        ),
      }
    : null;
  if (limits && repetitions > limits.maxRepetitions)
    throw new Error("Requested repetitions exceed --max-repetitions.");
  return {
    mode,
    caseIds: values.case ?? [],
    out: values.out ?? ".evaluation",
    repetitions,
    limits,
  };
}

export type LiveLimits = NonNullable<ReturnType<typeof parseOptions>["limits"]>;

export function createBudget(limits: LiveLimits) {
  let requests = 0,
    observedUsd = 0,
    estimatedUsd = 0;
  let stopped: string | null = null;
  const nanos = (usd: number) => Math.round(usd * 1e9);
  const budget = nanos(limits.budgetUsd);
  const perRequest = nanos(limits.estimatedRequestUsd);
  return {
    reserve(maximumRequests: number) {
      if (stopped) return false;
      if (requests + maximumRequests > limits.maxRequests)
        stopped = "The next audit could exceed the request limit.";
      else if (
        Math.max(observedUsd, estimatedUsd) + maximumRequests * perRequest >
        budget
      ) {
        stopped =
          "The estimated reservation for the next audit exceeds the remaining USD budget.";
      }
      return !stopped;
    },
    request() {
      if (
        stopped ||
        requests >= limits.maxRequests ||
        Math.max(observedUsd, estimatedUsd) + perRequest > budget
      ) {
        stopped ??= "The live request or estimated budget limit was reached.";
        throw new Error(stopped);
      }
      requests++;
      estimatedUsd += perRequest;
    },
    settle(cost: number | null, requestsUsed: number) {
      if (!requestsUsed) return;
      if (cost === null)
        stopped ??=
          "Provider cost was unavailable. No further audits were started.";
      else {
        observedUsd += Math.ceil(cost * 1e9);
        if (observedUsd >= budget)
          stopped ??= "Observed provider cost reached the budget.";
      }
    },
    snapshot: () => ({
      requests,
      estimatedUsd: estimatedUsd / 1e9,
      stopReason: stopped,
    }),
  };
}
