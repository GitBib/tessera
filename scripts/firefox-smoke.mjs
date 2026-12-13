import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Builder, By, until } from "selenium-webdriver";
import firefox from "selenium-webdriver/firefox.js";

const { version } = JSON.parse(await readFile(new URL("../manifest.json", import.meta.url), "utf8"));
const addon = resolve(process.argv[2] || `web-ext-artifacts/tessera-${version}.zip`);
const uuid = "6b1f3c0e-7a52-4c1e-9d0b-2f6a4e8c1d11";
const base = `moz-extension://${uuid}/board.html`;

const legacy = {
  groups: [
    { name: "Media", links: [{ name: "Shows", url: "https://shows.example.net/", description: "Series", icon: "icons/sonarr.png" }] },
    { name: "Tools", links: [{ name: "Box", url: "http://192.0.2.10:8090/", description: "", icon: "" }] }
  ]
};

const options = new firefox.Options()
  .addArguments("-headless")
  .setPreference("extensions.webextensions.uuids", JSON.stringify({ "tessera@gitbib": uuid }))
  .setPreference("media.volume_scale", "0.0");
if (process.env.FIREFOX_BIN) options.setBinary(process.env.FIREFOX_BIN);

const server = createServer((request, response) => {
  response.writeHead(200, { "content-type": "text/html" });
  response.end("<!DOCTYPE html><title>Smoke page</title><p>Smoke page</p>");
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));

const service = new firefox.ServiceBuilder().addArguments("--allow-system-access");
const driver = await new Builder().forBrowser("firefox").setFirefoxOptions(options).setFirefoxService(service).build();
const check = (condition, message) => {
  if (!condition) throw new Error(message);
  console.log(`ok - ${message}`);
};

try {
  await driver.installAddon(addon, true);
  const before = await driver.getAllWindowHandles();
  await driver.setContext(firefox.Context.CHROME);
  await driver.executeScript("BrowserCommands.openTab();");
  await driver.setContext(firefox.Context.CONTENT);
  await driver.wait(async () => (await driver.getAllWindowHandles()).length > before.length, 5000);
  const handles = await driver.getAllWindowHandles();
  await driver.switchTo().window(handles.find((handle) => !before.includes(handle)));
  await driver.wait(until.elementLocated(By.css("#board:not([aria-busy]) .empty")), 10000);
  const url = await driver.getCurrentUrl();
  check(url === base, `a new tab opens the board in Firefox (${url})`);

  const background = await driver.executeAsyncScript(`
    const done = arguments[arguments.length - 1];
    browser.runtime.getBackgroundPage().then((page) => done(Boolean(page)), (error) => done(String(error)));
  `);
  check(background === true, `background page is running (${background})`);

  const dir = await mkdtemp(join(tmpdir(), "tessera-smoke-"));
  const file = join(dir, "links.json");
  await writeFile(file, JSON.stringify(legacy));
  await driver.findElement(By.id("open-settings")).click();
  await driver.findElement(By.id("import-file")).sendKeys(file);
  await driver.wait(until.elementIsVisible(driver.findElement(By.id("import-review"))), 5000);
  await driver.findElement(By.id("import-merge")).click();
  await driver.wait(async () => (await driver.findElements(By.css("a.tile"))).length === 2, 5000);
  check(true, "legacy file imports two tiles");

  await driver.findElement(By.id("open-settings")).click();
  await driver.findElement(By.css('label:has(input[name="theme"][value="dark"])')).click();
  await driver.findElement(By.css("#settings-dialog [data-close]")).click();
  await driver.navigate().refresh();
  await driver.wait(until.elementLocated(By.css("#board:not([aria-busy]) a.tile")), 10000);
  const theme = await driver.findElement(By.css("html")).getAttribute("data-theme");
  const tiles = (await driver.findElements(By.css("a.tile"))).length;
  check(theme === "dark" && tiles === 2, `settings and tiles survive a reload (theme=${theme}, tiles=${tiles})`);

  const icon = await driver.executeScript(`return document.querySelector('a.tile img')?.naturalWidth || 0`);
  check(icon > 0, `bundled icon loads (${icon}px)`);

  const boardHandle = await driver.getWindowHandle();
  await driver.switchTo().window(before[0]);
  await driver.get(`http://127.0.0.1:${server.address().port}/`);
  await driver.setContext(firefox.Context.CHROME);
  const clicked = await driver.executeAsyncScript(`
    const done = arguments[arguments.length - 1];
    const popup = document.getElementById("tabContextMenu");
    popup.addEventListener("popupshown", () => {
      const item = [...popup.querySelectorAll("menuitem")].find((node) => node.label === "Add to Tessera");
      if (!item) {
        popup.hidePopup();
        done("menu item missing");
        return;
      }
      popup.activateItem(item);
      done("clicked");
    }, { once: true });
    popup.openPopup(gBrowser.selectedTab, "after_start");
  `);
  await driver.setContext(firefox.Context.CONTENT);
  check(clicked === "clicked", `tab context menu has “Add to Tessera” (${clicked})`);
  await driver.switchTo().window(boardHandle);
  await driver.wait(async () => (await driver.findElements(By.xpath("//a[contains(@class,'tile')][.//span[text()='Smoke page']]"))).length === 1, 5000);
  const inbox = await driver.findElement(By.css(".group h2")).getText();
  check(inbox === "New", `the page lands in the “New” group (${inbox})`);

  const permissionBefore = await driver.executeAsyncScript(`
    const done = arguments[arguments.length - 1];
    browser.permissions.contains({ permissions: ["topSites"] }).then(done, (error) => done(String(error)));
  `);
  check(permissionBefore === false, `top sites are not readable until the user allows it (${permissionBefore})`);
  await driver.findElement(By.id("open-settings")).click();
  await driver.findElement(By.css('label:has(input[name="topSites"])')).click();
  await driver.setContext(firefox.Context.CHROME);
  const prompt = await driver.executeAsyncScript(`
    const done = arguments[arguments.length - 1];
    const started = Date.now();
    const poll = () => {
      const notification = PopupNotifications.getNotification("addon-webext-permissions");
      if (notification) {
        const text = PopupNotifications.panel.firstElementChild?.textContent || "";
        PopupNotifications.panel.firstElementChild.button.click();
        done("allowed: " + text.replace(/\\s+/g, " ").trim().slice(0, 120));
      } else if (Date.now() - started > 8000) {
        done("no prompt");
      } else {
        setTimeout(poll, 100);
      }
    };
    poll();
  `);
  await driver.setContext(firefox.Context.CONTENT);
  check(prompt.startsWith("allowed"), `Firefox asks for the top sites permission (${prompt})`);
  await driver.wait(until.elementLocated(By.css(".top-sites a.tile")), 10000);
  const topNames = await driver.executeScript(`return [...document.querySelectorAll(".top-sites .tile-name")].map((node) => node.textContent)`);
  const enabled = await driver.executeAsyncScript(`
    const done = arguments[arguments.length - 1];
    browser.storage.local.get("settings").then((data) => done(data.settings.topSites));
  `);
  check(topNames.length > 0 && enabled === true, `frequently visited sites show Firefox's list (${topNames.join(", ")})`);

  const cachedCount = await driver.executeAsyncScript(`const done = arguments[arguments.length - 1];
    browser.storage.session.get("topSitesCache").then((stored) => done(stored.topSitesCache?.links?.length ?? 0), (error) => done(String(error)));`);
  check(cachedCount === topNames.length, `the row is kept in session memory for the next tab (${cachedCount})`);

  await driver.findElement(By.css("#settings-dialog [data-close]")).click();
  await driver.findElement(By.id("privacy-toggle")).click();
  await driver.wait(async () => (await driver.findElements(By.css(".top-sites"))).length === 0, 5000);
  const pressed = await driver.findElement(By.id("privacy-toggle")).getAttribute("aria-pressed");
  check(pressed === "true", "privacy mode hides frequently visited sites");
} finally {
  await driver.quit();
  server.close();
}
