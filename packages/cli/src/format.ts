import type { Match } from "../../core/src/router";
import { stripVTControlCharacters } from "node:util";

function plain(value: string) {
  return stripVTControlCharacters(value)
    .replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, " ")
    .trim();
}

// Let the terminal wrap long names and warnings without losing content.
export function formatSearch(reply: {
  results: Match[];
  engine: string;
  tip?: string;
}) {
  const count = reply.results.length;
  const lines = [
    count === 0 ? "No matches" : count === 1 ? "1 skill" : count + " skills",
  ];
  for (const hit of reply.results) {
    lines.push(
      "",
      hit.order + ". " + plain(hit.name),
      "   " + plain(hit.why),
      "   " + plain(hit.id),
    );
    if (hit.link_only || hit.tier === "link-only")
      lines.push("   Link only. Opening may require network access.");
    if (hit.light) lines.push("   Lightweight guide");
    if (hit.has_scripts)
      lines.push("   Contains scripts. Review before running.");
    if (hit.warning) lines.push("   Warning: " + plain(hit.warning));
  }
  if (reply.tip) lines.push(plain(reply.tip));
  if (!count) lines.push("Try a framework name or a more specific task.");
  lines.push("", "Local search · " + plain(reply.engine));
  return lines.join("\n");
}
