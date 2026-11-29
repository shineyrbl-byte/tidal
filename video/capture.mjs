// Records a complete live run of Tidal (practice mode: simulated chest at a known rate) with scene marks.
import { chromium } from "/Users/avishasrivastava/moss-and-moon/node_modules/playwright/index.mjs";
import { writeFileSync, mkdirSync, rmSync } from "node:fs";
const U = process.env.URL || "https://tidal-psi.vercel.app/";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const ctx = await browser.newContext({ viewport: { width: 760, height: 700 }, deviceScaleFactor: 2, colorScheme: "light" });
const p = await ctx.newPage();
const W = (ms) => p.waitForTimeout(ms);
await p.goto(U, { waitUntil: "domcontentloaded", timeout: 60000 }); await p.evaluate(() => localStorage.clear());
await p.reload({ waitUntil: "domcontentloaded" }); await W(1000);
rmSync("video/raw", { recursive: true, force: true }); mkdirSync("video/raw", { recursive: true });
const cdp = await ctx.newCDPSession(p);
const frames = [];
cdp.on("Page.screencastFrame", async (f) => {
  const name = `video/raw/f${String(frames.length).padStart(5, "0")}.jpg`;
  writeFileSync(name, Buffer.from(f.data, "base64")); frames.push({ name, t: f.metadata.timestamp });
  await cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
});
await cdp.send("Page.startScreencast", { format: "jpeg", quality: 90, maxWidth: 1520, maxHeight: 1400, everyNthFrame: 1 });
const t0 = Date.now(), marks = {};
const mark = (k) => { marks[k] = (Date.now() - t0) / 1000; console.log(k, marks[k]); };
const scroll = async (sel, block = "start") => { await p.evaluate(([s, b]) => document.querySelector(s)?.scrollIntoView({ behavior: "smooth", block: b }), [sel, block]); await W(900); };

await W(1200); mark("age");
await W(1200);
await p.click('[data-act="age"][data-m="6"]'); await W(1500);
await p.click('[data-act="go"][data-s="danger"]'); await W(1200);
mark("danger");
for (const d of ["unable-to-drink", "vomits-everything", "convulsions", "lethargic", "chest-indrawing", "stridor"]) { await p.click(`[data-act="danger"][data-d="${d}"][data-v="0"]`); await W(450); }
await W(800);
await p.click('[data-act="go"][data-s="mode"]'); await W(1500);
mark("modes"); await W(3000);
await p.selectOption('[data-act="pbpm"]', "54"); await W(800);
await p.click('[data-act="mode"][data-m="practice"]');
mark("measure");
await p.waitForSelector(".result", { timeout: 90000 }); await W(1500);
mark("result"); await W(3000);
await scroll(".rbody", "center"); await W(3500);
await scroll(".result", "start"); await W(800);
await p.click('[data-act="save"]'); await W(1500);
// Danger sign path
mark("refer");
await p.click('[data-act="go"][data-s="age"]'); await W(800);
await p.click('[data-act="age"][data-m="24"]'); await W(700);
await p.click('[data-act="go"][data-s="danger"]'); await W(900);
await p.click('[data-act="none"]'); await W(500);
await p.click('[data-act="danger"][data-d="chest-indrawing"][data-v="1"]'); await W(1200);
await p.click('[data-act="refer"]'); await W(3500);
await p.click('[data-act="save"]'); await W(1200);
// Tap mode
mark("tap");
await p.click('[data-act="go"][data-s="age"]'); await W(700);
await p.click('[data-act="age"][data-m="24"]'); await W(600);
await p.click('[data-act="go"][data-s="danger"]'); await W(700);
await p.click('[data-act="none"]'); await W(500);
await p.click('[data-act="go"][data-s="mode"]'); await W(900);
await p.click('[data-act="tapmode"]'); await W(1000);
for (let i = 0; i < 12; i++) { await p.click('[data-act="tap"]'); await W(1700); }
await p.click('[data-act="tapdone"]'); await W(3500);
await p.click('[data-act="save"]'); await W(1000);
mark("history"); await W(4000);
mark("end");
await cdp.send("Page.stopScreencast");
marks.t0 = t0 / 1000;
writeFileSync("video/raw/frames.json", JSON.stringify(frames));
writeFileSync("video/marks.json", JSON.stringify(marks, null, 1));
await browser.close();
