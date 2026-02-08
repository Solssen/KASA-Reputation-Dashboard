import { getEnv } from "@/lib/env";

type ActorRunResponse = {
  data?: {
    id?: string;
    defaultDatasetId?: string;
    actorBuildId?: string;
    status?: string;
    [key: string]: unknown;
  };
};

export type ApifyRunOutput = {
  items: unknown[];
  run: {
    runId: string | null;
    datasetId: string | null;
    actorBuildId: string | null;
    status: string | null;
    rawRun: Record<string, unknown> | null;
  };
};

const RUN_POLL_INTERVAL_MS = 3_000;
const RUN_MAX_WAIT_MS = 15 * 60 * 1000;
const DATASET_PAGE_LIMIT = 1_000;
const TERMINAL_STATUSES = new Set(["SUCCEEDED", "FAILED", "TIMED-OUT", "ABORTED"]);

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchAllDatasetItems(datasetId: string, token: string) {
  const allItems: unknown[] = [];
  let offset = 0;

  while (true) {
    const query = new URLSearchParams({
      token,
      format: "json",
      clean: "true",
      offset: String(offset),
      limit: String(DATASET_PAGE_LIMIT),
    });

    const datasetUrl = `https://api.apify.com/v2/datasets/${datasetId}/items?${query.toString()}`;
    const itemsResponse = await fetch(datasetUrl, { method: "GET" });
    if (!itemsResponse.ok) {
      const text = await itemsResponse.text();
      throw new Error(`Apify dataset fetch failed (${itemsResponse.status}): ${text.slice(0, 400)}`);
    }

    const pageItems = (await itemsResponse.json()) as unknown;
    if (!Array.isArray(pageItems)) {
      throw new Error("Apify dataset payload is not an array");
    }

    allItems.push(...pageItems);
    if (pageItems.length < DATASET_PAGE_LIMIT) {
      break;
    }

    offset += pageItems.length;
  }

  return allItems;
}

async function waitForRunToFinish(params: { runId: string; token: string; initialStatus: string | null }) {
  let status = params.initialStatus;
  let payload: ActorRunResponse["data"] | null = null;
  const timeoutAt = Date.now() + RUN_MAX_WAIT_MS;

  while (!status || !TERMINAL_STATUSES.has(status)) {
    if (Date.now() >= timeoutAt) {
      throw new Error(`Apify run ${params.runId} timed out after ${Math.round(RUN_MAX_WAIT_MS / 1000)}s`);
    }

    await sleep(RUN_POLL_INTERVAL_MS);
    const runStatusUrl = `https://api.apify.com/v2/actor-runs/${encodeURIComponent(params.runId)}?token=${encodeURIComponent(
      params.token,
    )}`;
    const statusResponse = await fetch(runStatusUrl, { method: "GET" });
    if (!statusResponse.ok) {
      const text = await statusResponse.text();
      throw new Error(`Apify run status failed (${statusResponse.status}): ${text.slice(0, 400)}`);
    }

    const statusPayload = (await statusResponse.json()) as ActorRunResponse;
    payload = statusPayload.data ?? null;
    status = payload?.status ?? null;
  }

  if (status !== "SUCCEEDED") {
    throw new Error(`Apify run ${params.runId} ended with status ${status}`);
  }

  return payload;
}

export async function runApifyActor(actorId: string, input: Record<string, unknown>): Promise<ApifyRunOutput> {
  const { APIFY_TOKEN } = getEnv();

  const runUrl = `https://api.apify.com/v2/acts/${encodeURIComponent(actorId)}/runs?token=${encodeURIComponent(APIFY_TOKEN)}`;

  const runResponse = await fetch(runUrl, {
    method: "POST",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify(input),
  });

  if (!runResponse.ok) {
    const text = await runResponse.text();
    throw new Error(`Apify run failed (${runResponse.status}): ${text.slice(0, 400)}`);
  }

  const runPayload = (await runResponse.json()) as ActorRunResponse;
  const runId = runPayload.data?.id ?? null;
  const initialDatasetId = runPayload.data?.defaultDatasetId ?? null;
  const initialActorBuildId = (runPayload.data?.actorBuildId as string | undefined) ?? null;
  const initialStatus = (runPayload.data?.status as string | undefined) ?? null;

  if (!runId) {
    throw new Error(`Apify actor ${actorId} did not return a run id`);
  }

  const finalRunPayload = await waitForRunToFinish({
    runId,
    token: APIFY_TOKEN,
    initialStatus,
  });

  const datasetId = finalRunPayload?.defaultDatasetId ?? initialDatasetId;
  const actorBuildId = (finalRunPayload?.actorBuildId as string | undefined) ?? initialActorBuildId;
  const status = (finalRunPayload?.status as string | undefined) ?? initialStatus;

  if (!datasetId) {
    throw new Error(`Apify actor ${actorId} completed without dataset id`);
  }

  const items = await fetchAllDatasetItems(datasetId, APIFY_TOKEN);

  return {
    items,
    run: {
      runId,
      datasetId,
      actorBuildId,
      status,
      rawRun:
        (finalRunPayload && typeof finalRunPayload === "object"
          ? (finalRunPayload as Record<string, unknown>)
          : runPayload.data && typeof runPayload.data === "object"
            ? (runPayload.data as Record<string, unknown>)
            : null),
    },
  };
}
