import { batch } from "../../core/src/event";
interface Env {
  DB: {
    prepare(sql: string): {
      bind(...args: (string | number)[]): { first(): Promise<unknown> };
    };
  };
}
export default {
  async fetch(request: Request, env: Env) {
    if (request.method !== "POST") return new Response(null, { status: 405 });
    if (Number(request.headers.get("content-length")) > 65536)
      return new Response(null, { status: 413 });
    const raw = await request.text();
    if (raw.length > 65536) return new Response(null, { status: 413 });
    let rows;
    try {
      rows = batch.parse(JSON.parse(raw));
    } catch {
      return new Response(null, { status: 400 });
    }
    const saved = await env.DB.prepare(
      "INSERT INTO batches (install_id, day, events) VALUES (?, ?, ?) ON CONFLICT(install_id,day) DO NOTHING RETURNING day",
    )
      .bind(
        rows[0].install_id,
        Math.floor(Date.now() / 86400000),
        JSON.stringify(rows),
      )
      .first();
    return new Response(null, { status: saved ? 204 : 429 });
  },
};
