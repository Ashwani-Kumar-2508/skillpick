import { z } from "zod";
import { agents, id } from "./schema";
export const event = z
  .object({
    install_id: z.string().uuid(),
    agent: z.enum([...agents, "unknown"]),
    os: z.enum(["win32", "darwin", "linux"]),
    version: z.literal("1.0.0"),
    skill_id: id.and(z.string().max(200)),
    action: z.enum(["find", "feedback"]),
    outcome: z.enum(["helped", "not_helpful", "wrong_skill", "unknown"]),
    engine: z.enum(["cache", "keyword-only", "hybrid", "unknown"]),
    latency_ms: z.number().int().min(0).max(600000),
  })
  .strict();
export type Event = z.infer<typeof event>;
export const batch = event
  .array()
  .min(1)
  .max(100)
  .refine((rows) => rows.every((r) => r.install_id === rows[0].install_id));
