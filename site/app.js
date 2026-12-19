const get = (id) => document.getElementById(id);
const task = get("task");
const agent = get("agent");
const menu = document.querySelector(".menu-toggle");
const nav = get("navigation");

function setMenu(open) {
  if (menu.getAttribute("aria-expanded") === String(open)) return;
  menu.setAttribute("aria-expanded", String(open));
  menu.querySelector("use").setAttribute("href", open ? "#close" : "#menu");
}
menu.hidden = false;
menu.addEventListener("click", () =>
  setMenu(menu.getAttribute("aria-expanded") !== "true"),
);
document.addEventListener("click", (event) => {
  if (!menu.contains(event.target)) setMenu(false);
});
document.addEventListener("focusin", (event) => {
  if (!menu.contains(event.target) && !nav.contains(event.target))
    setMenu(false);
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && menu.getAttribute("aria-expanded") === "true") {
    setMenu(false);
    menu.focus();
  }
});
window
  .matchMedia("(max-width: 760px)")
  .addEventListener("change", () => setMenu(false));

const sections = [...nav.querySelectorAll("a")].map((link) => ({
  link,
  target: get(link.hash.slice(1)),
}));
let active;
function updateSection() {
  // On tall screens the last section can never reach the sticky header.
  const atEnd =
    window.scrollY + window.innerHeight >=
    document.documentElement.scrollHeight - 1;
  const threshold = Math.min(300, Math.max(110, window.innerHeight * 0.4));
  const section = atEnd
    ? sections.at(-1).link
    : sections.findLast(
        ({ target }) => target.getBoundingClientRect().top < threshold,
      )?.link;
  if (section === active) return;
  active?.removeAttribute("aria-current");
  active = section;
  active?.setAttribute("aria-current", "location");
}
window.addEventListener("scroll", updateSection, { passive: true });
window.addEventListener("resize", updateSection);
requestAnimationFrame(updateSection);

function updateAgent() {
  const preview = get("dry").checked;
  get("connect").textContent =
    "skillpick install --agent " + agent.value + (preview ? " --dry-run" : "");
  get("agent-hint").textContent = preview
    ? "No settings will change. If the catalog is missing, run skillpick update and preview again."
    : "The install command adds the router and MCP server.";
}
agent.disabled = false;
document.querySelector(".dry").hidden = false;
agent.addEventListener("change", updateAgent);
get("dry").addEventListener("change", updateAgent);
document.querySelectorAll("[data-agent]").forEach((link) => {
  link.addEventListener("click", () => {
    agent.value = link.dataset.agent;
    updateAgent();
    agent.focus({ preventScroll: true });
  });
});
updateAgent();

let timer;
function notify(message) {
  clearTimeout(timer);
  get("status").textContent = message;
  timer = setTimeout(() => {
    get("status").textContent = "";
  }, 3200);
}
for (const button of document.querySelectorAll(".copy")) {
  const code = button.closest(".command").querySelector("code");
  button.hidden = false;
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(code.textContent);
      const glyph = button.querySelector("use");
      glyph.setAttribute("href", "#check");
      setTimeout(() => glyph.setAttribute("href", "#copy"), 1500);
      notify("Copied to clipboard");
    } catch {
      // Show the search command as well if clipboard permissions are denied.
      code.hidden = false;
      const range = document.createRange();
      range.selectNodeContents(code);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      notify("Copy the selected command manually.");
    }
  });
}

const glyphs = {
  layout: "M3 4h18v16H3z M3 9h18 M9 9v11",
  card: "M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2Z M2 10h20 M6 15h4",
  rocket:
    "M7 14Q9 4 21 3q0 12-11 14l-3-3Z M9 9 5 9l-3 4 5 1 M15 15v4l-4 3-1-5 M5 17l-2 4 4-2 M14 9a1.2 1.2 0 1 1 2.4 0 1.2 1.2 0 1 1-2.4 0",
  code: "m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16",
  data: "M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0 M4 6v12a8 3 0 0 0 16 0V6 M4 12a8 3 0 0 0 16 0",
  guide: "M5 3h10l4 4v14H5z M14 3v5h5 M9 12h6 M9 16h4",
};
function skillIcon(name) {
  const icon = document.createElement("span");
  icon.className = "skill-icon";
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "icon");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(svg.namespaceURI, "path");
  const shapes = {
    "frontend-design": "layout",
    "responsive-design": "layout",
    "stripe-integration": "card",
    "vercel-deploy": "rocket",
  };
  const shape =
    shapes[name] ||
    (/sql|postgres/.test(name)
      ? "data"
      : /deploy|pipeline/.test(name)
        ? "rocket"
        : /api|react|debug/.test(name)
          ? "code"
          : "guide");
  path.setAttribute("d", glyphs[shape]);
  svg.append(path);
  icon.append(svg);
  return icon;
}
function element(tag, text, className) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  el.textContent = text;
  return el;
}
function skill(hit) {
  const item = document.createElement("article");
  const info = element("div", "", "hit-info");
  const title = element("div", "", "hit-title");
  title.append(element("strong", hit.name));
  if (hit.link_only) title.append(element("span", "Link only", "link-only"));
  info.append(title, element("p", hit.why));
  const notes = [hit.has_scripts && "Includes scripts", hit.warning].filter(
    Boolean,
  );
  if (notes.length) info.append(element("p", notes.join(" · "), "warning"));
  item.append(skillIcon(hit.name), info);
  return item;
}

let examples = [];
function showExample(index) {
  const row = examples[index];
  task.selectedIndex = index;
  get("position").textContent = index + 1 + " / " + examples.length;
  get("query").textContent = row.query;
  get("count").textContent = row.results.length;
  get("hits").replaceChildren(...row.results.map(skill));
  if (!row.results.length) get("hits").textContent = "No confident match.";
  get("search").hidden = true;
  get("search").textContent = 'skillpick search "' + row.query + '"';
  get("announcement").textContent =
    row.query +
    ". " +
    row.results.length +
    (row.results.length === 1 ? " match. " : " matches. ") +
    row.results.map((hit) => hit.name).join(", ");
}
task.addEventListener("change", () => showExample(task.selectedIndex));
get("previous").addEventListener("click", () =>
  showExample((task.selectedIndex + examples.length - 1) % examples.length),
);
get("next").addEventListener("click", () =>
  showExample((task.selectedIndex + 1) % examples.length),
);

async function loadExamples() {
  const screen = document.querySelector(".screen");
  screen.setAttribute("aria-busy", "true");
  get("retry").disabled = true;
  get("query").textContent = "Loading examples…";
  get("failure").textContent = "Loading examples…";
  get("announcement").textContent = get("query").textContent;
  try {
    const response = await fetch("examples.json");
    if (!response.ok) throw Error("Missing examples");
    const data = await response.json();
    // Only offer simple, single-line recorded prompts for shell copy.
    if (
      !Array.isArray(data) ||
      !data.length ||
      !data.every(
        (row) =>
          row.title &&
          typeof row.query === "string" &&
          /^[\w ,.+?-]+$/.test(row.query) &&
          Array.isArray(row.results) &&
          row.results.every(
            (hit) =>
              typeof hit.name === "string" && typeof hit.why === "string",
          ),
      )
    )
      throw Error("Invalid examples");
    examples = data;
    task.replaceChildren(...data.map((row) => new Option(row.title)));
    showExample(0);
    task.disabled = false;
    const retried = !get("load-error").hidden;
    get("load-error").hidden = true;
    for (const el of document.querySelectorAll(".results, .pager, .replay"))
      el.hidden = false;
    if (retried) task.focus({ preventScroll: true });
  } catch {
    get("load-error").hidden = false;
    get("failure").textContent =
      location.protocol === "file:"
        ? "Open this site through a local web server to load the examples."
        : "The recorded examples couldn’t load. Check your connection or try the CLI below.";
    get("announcement").textContent = get("failure").textContent;
    get("retry").disabled = false;
  } finally {
    screen.removeAttribute("aria-busy");
  }
}
get("retry").addEventListener("click", loadExamples);
loadExamples();
