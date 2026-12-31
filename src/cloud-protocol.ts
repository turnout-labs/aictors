// What `aictors run --cloud` (cloud.ts), the cloud Worker (cloud/src) and the
// container it starts (cloud/container) say to each other. All three validate
// with these schemas, so a run the cloud cannot do is refused on the person's
// computer, before anything is sent. Nothing here calls a model.

import { isPrivateHost } from '@stuntkit/browser-toolset/executor';
import { z } from 'zod';

import { ActorSchema, ChecklistSchema, ConfigSchema } from './files.ts';

export const MAX_REQUEST_BYTES = 1_000_000;
export const MAX_STEPS = 200;

const isPublic = (href: string): boolean => {
  const url = URL.parse(href);
  return url !== null && !isPrivateHost(url.hostname);
};

export const RunRequestSchema = z
  .strictObject({
    checklist: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
    definition: ChecklistSchema,
    actor: ActorSchema,
    /** Swaps the checklist URL's origin, as `local_base_url` does locally: a preview deployment, say. */
    base_url: z.url({ protocol: /^https?$/ }).optional(),
    safety: ConfigSchema.shape.safety,
    model_screenshots: ConfigSchema.shape.model_screenshots,
    /** The person's own model connection. Held in memory for the run, never stored. */
    connection: z.strictObject({
      provider: z.enum(['anthropic', 'openai']),
      model: z.string().min(1).max(200),
      base_url: z.url({ protocol: /^https$/ }),
      api_key: z.string().max(500).nullable(),
    }),
    max_steps: z.int().min(1).max(MAX_STEPS).optional(),
  })
  .superRefine((request, ctx) => {
    const refuse = (path: string[], message: string) =>
      ctx.addIssue({ code: 'custom', path, message });
    if (!isPublic(request.base_url ?? request.definition.url)) {
      refuse(
        request.base_url ? ['base_url'] : ['definition', 'url'],
        'A cloud run can only reach a public address. Give the public one with --url, or run it on this computer.'
      );
    }
    if (!isPublic(request.connection.base_url)) {
      refuse(['connection', 'base_url'], 'A cloud run cannot reach a model on this computer.');
    }
    if (request.actor.persist_login) {
      refuse(
        ['actor', 'persist_login'],
        'This actor keeps its login on this computer, which a cloud run does not have.'
      );
    }
  });
export type RunRequest = z.infer<typeof RunRequestSchema>;

export const CLOUD_STATUSES = ['starting', 'running', 'completed', 'stopped', 'failed'] as const;
export type CloudStatus = (typeof CLOUD_STATUSES)[number];
export const isOver = (status: CloudStatus): boolean =>
  status !== 'starting' && status !== 'running';

/** The only files a run writes, so neither side can be talked into another path. */
export const RUN_FILE =
  /^(?:run\.json|activity\.jsonl|shots\/[a-z0-9][a-z0-9-]*\.png|steps\/\d+\.jpg)$/;

/** A run, as `GET /v1/runs/:id` gives it. */
export const CloudRunSchema = z.object({
  id: z.string(),
  checklist: z.string(),
  url: z.string(),
  model: z.string(),
  status: z.enum(CLOUD_STATUSES),
  outcome: z.string().nullable(),
  /** Why a run failed, in a sentence. */
  error: z.string().nullable(),
  /** The latest step, in a line. */
  last: z.string().nullable(),
  steps: z.number(),
  created_at: z.string(),
  finished_at: z.string().nullable(),
  files: z.array(z.string().regex(RUN_FILE)).optional(),
});
export type CloudRun = z.infer<typeof CloudRunSchema>;

/** What the container answers on `GET /status`. */
export type RunnerStatus = {
  done: boolean;
  /** Set once done. */
  status: Extract<CloudStatus, 'completed' | 'stopped' | 'failed'> | null;
  outcome: string | null;
  error: string | null;
  last: string | null;
  steps: number;
  files: Array<{ path: string; version: string }>;
};
