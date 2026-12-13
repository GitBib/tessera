import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { demo, demoTopSites, launch, openBoard, serve } from "./harness.mjs";

const outDir = resolve(process.argv[2] || join(import.meta.dirname, "..", "shots"));

const scenarios = [
  { name: "board-light", settings: { theme: "light" } },
  { name: "board-dark", settings: { theme: "dark" } },
  { name: "empty-light", settings: { theme: "light" }, board: { groups: [] } },
  { name: "empty-dark", settings: { theme: "dark" }, board: { groups: [] } },
  { name: "edit-light", settings: { theme: "light" }, act: (page) => page.click("#edit-toggle") },
  { name: "edit-dark", settings: { theme: "dark" }, act: (page) => page.click("#edit-toggle") },
  {
    name: "tile-dialog-light",
    settings: { theme: "light" },
    act: async (page) => {
      await page.click("#edit-toggle");
      await page.click(".tile.editing >> nth=1");
    }
  },
  {
    name: "tile-dialog-dark",
    settings: { theme: "dark" },
    act: async (page) => {
      await page.click("#edit-toggle");
      await page.click(".tile-add >> nth=0");
      await page.fill('input[name="name"]', "Sonarr");
    }
  },
  { name: "settings-light", settings: { theme: "light" }, act: (page) => page.click("#open-settings") },
  { name: "settings-dark", settings: { theme: "dark" }, act: (page) => page.click("#open-settings") },
  { name: "size-s-dark", settings: { theme: "dark", tileSize: "s" } },
  { name: "size-l-light", settings: { theme: "light", tileSize: "l" } },
  { name: "no-clock-light", settings: { theme: "light", clock: false } },
  { name: "top-sites-light", settings: { theme: "light", topSites: true }, topSites: demoTopSites, granted: ["topSites"] },
  { name: "top-sites-dark", settings: { theme: "dark", topSites: true }, topSites: demoTopSites, granted: ["topSites"] },
  {
    name: "privacy-light",
    settings: { theme: "light", topSites: true, privacy: true },
    topSites: demoTopSites,
    granted: ["topSites"],
    board: { groups: demo.groups.map((group) => ({ ...group, private: group.id === "ops" })) }
  },
  {
    name: "private-groups-edit-dark",
    settings: { theme: "dark", topSites: true },
    topSites: demoTopSites,
    granted: ["topSites"],
    board: { groups: demo.groups.map((group) => ({ ...group, private: group.id === "ops" })) },
    act: (page) => page.click("#edit-toggle")
  },
  {
    name: "settings-top-sites-dark",
    settings: { theme: "dark", topSites: true, topSitesHidden: ["https://www.youtube.com/"] },
    topSites: demoTopSites,
    granted: ["topSites"],
    act: async (page) => {
      await page.click("#open-settings");
      await page.locator("#settings-dialog .sheet-body").evaluate((node) => node.scrollTo(0, 420));
    }
  },
  {
    name: "top-sites-hover-light",
    settings: { theme: "light", topSites: true },
    topSites: demoTopSites,
    granted: ["topSites"],
    act: (page) => page.hover(".top-sites .tile-cell >> nth=1")
  },
  {
    name: "top-sites-empty-dark",
    settings: { theme: "dark", topSites: true },
    topSites: demoTopSites,
    granted: ["topSites"],
    board: { groups: [] }
  },
  {
    name: "search-dark",
    settings: { theme: "dark" },
    act: async (page) => {
      await page.keyboard.press("/");
      await page.keyboard.type("dash");
    }
  },
  { name: "mobile-light", settings: { theme: "light" }, viewport: { width: 390, height: 844 } },
  { name: "mobile-dark", settings: { theme: "dark" }, viewport: { width: 390, height: 844 }, act: (page) => page.click("#edit-toggle") }
];

const server = await serve();
const browser = await launch();
const errors = [];
await mkdir(outDir, { recursive: true });
try {
  for (const scenario of scenarios) {
    const { context, page } = await openBoard(browser, server, { ...scenario, errors, label: scenario.name });
    if (scenario.act) await scenario.act(page);
    await page.waitForTimeout(350);
    await page.screenshot({ path: join(outDir, `${scenario.name}.png`) });
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log(`${scenarios.length} screenshots in ${outDir}`);
