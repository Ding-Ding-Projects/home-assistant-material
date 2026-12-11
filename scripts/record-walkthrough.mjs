// Records the README walkthrough (docs/recordings/walkthrough.webm) from a running instance.
// Only the app's own page is recorded, never the screen. Run it against a throwaway instance:
//
//   HAM_URL=http://localhost:8123 HAM_USER=<user> HAM_PASSWORD=<password> \
//     node scripts/record-walkthrough.mjs
//
// The raw recording lands in HAM_VIDEO_DIR (default ./walkthrough-video); encode it small with
//   ffmpeg -i <raw>.webm -vf "fps=12,scale=960:-2" -c:v libvpx-vp9 -b:v 0 -crf 42 -an docs/recordings/walkthrough.webm
// It creates one automation named "Every day at a chosen time" on that instance.
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const { chromium } = await import(pathToFileURL(path.join(here, "..", "frontend", "node_modules", "@playwright", "test", "index.mjs")).href);
const BASE = (process.env.HAM_URL || "http://localhost:8123").replace(/\/$/, "");
const USER = process.env.HAM_USER;
const PASSWORD = process.env.HAM_PASSWORD;
const VIDEO_DIR = process.env.HAM_VIDEO_DIR || "walkthrough-video";
if (!USER || !PASSWORD) {
  console.error("Set HAM_USER and HAM_PASSWORD for a throwaway account on the instance.");
  process.exit(2);
}
const b = await chromium.launch();
const H = `const deep = (root, out = []) => { root.querySelectorAll("*").forEach((el) => { out.push(el); if (el.shadowRoot) deep(el.shadowRoot, out); }); return out; };`;
// Sign in without recording, then record only the app's own page.
const c0 = await b.newContext({ viewport: { width: 1280, height: 800 } });
const p0 = await c0.newPage();
await p0.goto(BASE + "/", { waitUntil: "load" }); await p0.waitForTimeout(6000);
if (/auth\/authorize/.test(p0.url())) {
  await p0.evaluate(`(() => { ${H} const ins = deep(document).filter(e => e.tagName === "INPUT"); const set=(el,v)=>{el.value=v; el.dispatchEvent(new Event("input",{bubbles:true,composed:true}));}; set(ins.find(i=>i.type!=="password"&&i.type!=="checkbox"),${JSON.stringify(USER)}); set(ins.find(i=>i.type==="password"),${JSON.stringify(PASSWORD)}); })()`);
  await p0.keyboard.press("Enter"); await p0.waitForTimeout(12000);
}
await p0.waitForTimeout(2000);
const state = await c0.storageState();
await c0.close();
const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, storageState: state, recordVideo: { dir: VIDEO_DIR, size: { width: 1280, height: 800 } } });
const p = await ctx.newPage();
const errs = []; p.on("pageerror", (e) => errs.push(e.message.slice(0, 140)));
const center = (re, tag) => p.evaluate(`(() => { ${H} const rx=new RegExp(${JSON.stringify(re)},"i"); const els = deep(document).filter(e => (!${JSON.stringify(tag||"")} || new RegExp(${JSON.stringify(tag||".")}).test(e.tagName)) && rx.test((e.textContent||e.label||"").trim()) && e.getBoundingClientRect().width>0 && e.getBoundingClientRect().height>0); const el = els[els.length-1]; if (!el) return null; const r = el.getBoundingClientRect(); return [r.x + r.width/2, r.y + r.height/2]; })()`);
const clickAt = async (re, tag) => { const c = await center(re, tag); if (!c) { console.log("missing", re); return false; } await p.mouse.move(c[0], c[1], { steps: 12 }); await p.waitForTimeout(250); await p.mouse.click(c[0], c[1]); return true; };
const nav = async (url, wait = 3000) => { await p.evaluate((u) => { history.pushState(null, "", u); window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } })); }, url); await p.waitForTimeout(wait); };
await p.goto(BASE + "/lovelace/0"); await p.waitForTimeout(6000);
// Search everything for the theme setting
await p.keyboard.press("Control+Shift+F"); await p.waitForTimeout(1800);
await clickAt("^$", "INPUT");
await p.keyboard.type("theme", { delay: 220 });
await p.waitForTimeout(2200); await p.keyboard.press("Escape"); await p.waitForTimeout(900);
// Settings, then Automations, inside the app
await clickAt("^Settings$", "SPAN|A|DIV"); await p.waitForTimeout(3000);
await clickAt("^Automations & scenes$", "SPAN|DIV|H2|H3"); await p.waitForTimeout(3000);
// A new automation from a starting point
await nav("/config/automation/edit/new", 3500);
console.log("start", await clickAt("^Every day at a chosen time", "BUTTON"));
await p.waitForTimeout(2500);
await p.mouse.wheel(0, 400); await p.waitForTimeout(1500);
console.log("save", await clickAt("^Save$", "HA-BUTTON"));
await p.waitForTimeout(2000);
await p.waitForTimeout(1500);
await nav("/config/automation/dashboard", 4000);
console.log("listed", await p.evaluate(`(() => { ${H} return deep(document).some(e => /^Every day at a chosen time$/.test((e.textContent||"").trim())); })()`));
console.log("errors", errs.join(" | "));
const v = p.video(); await ctx.close(); console.log("video", await v.path());
await b.close();
