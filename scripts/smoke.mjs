import { spawn } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
const server = spawn(
  "D:/Qwen/llama/llama-server.exe",
  [
    "-m",
    "D:/Qwen/models/Qwen3-4B-heretic-Q4_K_M.gguf",
    "--host",
    "127.0.0.1",
    "--port",
    "18089",
    "-a",
    "skillpick-qwen",
    "--reasoning",
    "off",
    "-np",
    "2",
    "-c",
    "16384",
  ],
  { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] },
);
server.stderr.on("data", (b) => {
  for (const line of String(b).split("\n"))
    if (line.includes("general.architecture")) console.log(line);
});
const url = "http://127.0.0.1:18089";
try {
  for (let i = 0; i < 60; i++) {
    await wait(1000);
    if (server.exitCode !== null) throw Error("Server failed");
    if ((await fetch(url + "/health").catch(() => null))?.ok) break;
  }
  const start = Date.now();
  const response = await fetch(url + "/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "skillpick-qwen",
      temperature: 0.3,
      json_schema: {
        type: "object",
        properties: { ready: { type: "boolean" } },
        required: ["ready"],
      },
      messages: [
        {
          role: "user",
          content:
            "Return one JSON object with the boolean field ready set to true.",
        },
      ],
      max_tokens: 40,
    }),
    signal: AbortSignal.timeout(60000),
  });
  const data = await response.json();
  if (
    JSON.parse(
      data.choices[0].message.content.replace(/^```json\s*|\s*```$/g, ""),
    ).ready !== true
  )
    throw Error("Invalid response");
  console.log(
    "elapsed ms",
    Date.now() - start,
    "tokens/s",
    data.timings.predicted_per_second,
  );
} finally {
  server.kill();
}
