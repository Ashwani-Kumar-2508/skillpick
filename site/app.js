const get = (id) => document.getElementById(id);
const task = get("task");
const agent = get("agent");
agent.onchange = () => {
  get("connect").textContent = "skillpick install --agent " + agent.value;
};
agent.onchange();
let timer;
for (const button of document.querySelectorAll(".command button")) {
  const code = button.previousElementSibling;
  button.setAttribute(
    "aria-label",
    "Copy " +
      (code.id
        ? "assistant command"
        : code.textContent.includes("\n")
          ? "setup commands"
          : "npm command"),
  );
  button.onclick = async () => {
    clearTimeout(timer);
    try {
      await navigator.clipboard.writeText(code.textContent);
      get("status").textContent = "Copied to clipboard";
    } catch {
      get("status").textContent = "Select the command and copy it manually.";
    }
    timer = setTimeout(() => (get("status").textContent = ""), 3000);
  };
}
function element(tag, text) {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}
async function playground() {
  const res = await fetch("examples.json");
  if (!res.ok) throw Error("Examples unavailable");
  const rows = await res.json();
  for (const row of rows) task.add(new Option(row.title));
  task.onchange = () => {
    const row = rows[task.selectedIndex];
    get("query").textContent = row.query;
    const hits = get("hits");
    hits.replaceChildren();
    for (const hit of row.results) {
      const item = document.createElement("article");
      const info = document.createElement("div");
      info.append(element("strong", hit.name), element("span", hit.why));
      const flags = [
        hit.link_only && "Link only",
        hit.has_scripts && "Includes scripts",
        hit.warning,
      ].filter(Boolean);
      if (flags.length) {
        const note = element("span", flags.join(" · "));
        note.className = "warning";
        info.append(note);
      }
      item.append(element("b", String(hit.order).padStart(2, "0")), info);
      hits.append(item);
    }
    if (!row.results.length) hits.textContent = "No confident match.";
  };
  task.onchange();
}
playground().catch(() => {
  task.disabled = true;
  get("hits").textContent =
    "Examples could not load. Try the terminal commands below.";
});
