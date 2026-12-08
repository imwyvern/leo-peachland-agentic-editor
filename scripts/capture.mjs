import fs from "fs";
import path from "path";
import puppeteer from "puppeteer-core";

const base = process.env.BASE_URL || "http://127.0.0.1:3000";
const out = path.join(process.cwd(), "docs", "evidence");
fs.mkdirSync(out, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none"],
});

async function scrollContext(page) {
  await page.evaluate(() => {
    const block = document.querySelector(".context-block");
    if (block) block.scrollTop = block.scrollHeight;
  });
}

async function shot(page, name) {
  await new Promise((resolve) => setTimeout(resolve, 250));
  await page.screenshot({ path: path.join(out, name), fullPage: false });
  console.log(name);
}

async function clickText(page, text) {
  const clicked = await page.evaluate((label) => {
    const node = [...document.querySelectorAll("button, a")].find((element) => element.textContent?.includes(label));
    if (!node) return false;
    node.click();
    return true;
  }, text);
  if (!clicked) throw new Error(`找不到「${text}」`);
}

async function reset() {
  await fetch(`${base}/api/project`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "reset" }),
  });
}

try {
  await reset();
  const desktop = await browser.newPage();
  await desktop.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });

  await desktop.goto(`${base}/`, { waitUntil: "networkidle0" });
  await desktop.waitForSelector("h1");
  await shot(desktop, "01-home.png");

  await desktop.goto(`${base}/editor`, { waitUntil: "networkidle0" });
  await desktop.waitForSelector("[data-testid=hotzone-snack]");
  await shot(desktop, "02-editor-final.png");

  await clickText(desktop, "提出修改");
  await desktop.waitForSelector("[data-testid=proposal-failed]");
  await shot(desktop, "03-proposal-fail.png");

  await clickText(desktop, "演练：一条能通过校验的提案");
  await clickText(desktop, "提出修改");
  await desktop.waitForSelector("[data-testid=proposal-pending]");
  await clickText(desktop, "模拟草稿变化");
  await desktop.waitForFunction(() => document.body.textContent?.includes("修订号已经加一"));
  await clickText(desktop, "应用");
  await desktop.waitForFunction(() => document.body.textContent?.includes("草稿已发生变化"));
  await shot(desktop, "11-stale-draft.png");

  const phone = await browser.newPage();
  await phone.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });

  await phone.goto(`${base}/play?v=ver-1`, { waitUntil: "networkidle0" });
  await phone.waitForSelector("[data-testid=dm-thread]");
  await shot(phone, "04-dm-initial.png");

  await phone.goto(`${base}/play?v=ver-2`, { waitUntil: "networkidle0" });
  await phone.waitForSelector("[data-testid=nav-living]");
  await shot(phone, "05-dm-entry.png");
  await phone.click("[data-testid=nav-living]");
  await phone.waitForSelector("[data-testid=button-snack]");
  const buttonVisible = await phone.evaluate(() => {
    const element = document.querySelector("[data-testid=button-snack]");
    if (!element) return false;
    const box = element.getBoundingClientRect();
    return box.top >= 0 && box.bottom <= window.innerHeight - 4;
  });
  console.log("snack button in view", buttonVisible);
  await shot(phone, "06-living-room-button.png");

  await phone.goto(`${base}/play?v=ver-4`, { waitUntil: "networkidle0" });
  await phone.waitForSelector("[data-testid=nav-living]");
  await phone.click("[data-testid=nav-living]");
  await phone.waitForSelector("[data-testid=hotzone-snack]");
  await shot(phone, "07-living-room-hotzone.png");
  await phone.click("[data-testid=hotzone-snack]");
  await phone.waitForSelector("[data-testid=snack-bag]");
  await clickText(phone, "回到私信");
  await phone.waitForSelector("[data-testid=scene-event]");
  await shot(phone, "08-dm-after-snack.png");

  const wide = await browser.newPage();
  await wide.setViewport({ width: 1280, height: 860, deviceScaleFactor: 1 });
  await wide.goto(`${base}/play?v=ver-4`, { waitUntil: "networkidle0" });
  await wide.waitForSelector("[data-testid=nav-living]");
  await wide.click("[data-testid=nav-living]");
  await wide.waitForSelector("[data-testid=hotzone-snack]");
  await wide.click("[data-testid=hotzone-snack]");
  await clickText(wide, "回到私信");
  await wide.waitForSelector("[data-testid=scene-event]");
  await clickText(wide, "夜宵还热着，你吃不吃");
  await wide.waitForSelector("[data-testid=worldbook-wb-snack-ritual][data-hit=yes]");
  await scrollContext(wide);
  await shot(wide, "09-context-hit.png");
  await clickText(wide, "今天直播顺利吗");
  await wide.waitForSelector("[data-testid=worldbook-wb-snack-ritual][data-hit=no]");
  await scrollContext(wide);
  await shot(wide, "10-context-miss.png");

  await reset();
  console.log("capture ok");
} finally {
  await browser.close();
}
