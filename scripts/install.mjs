#!/usr/bin/env node
/**
 * Guided installer for Toolbox, written for people who have never used Google Cloud.
 * Run it with ./install (in Google Cloud Shell, where gcloud and a Google sign-in are ready).
 *
 *   ./install           set up a new Toolbox, or carry on with one that stopped part way
 *   ./install update    bring an existing Toolbox up to the latest version
 *
 * Every step checks whether it's already done, so running it again is always safe.
 * Answers are kept in ~/.toolbox-install.json.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const STATE = join(homedir(), ".toolbox-install.json");
const mode = process.argv[2] ?? "install";

// ---- Output ------------------------------------------------------------------------------

const c = (n) => (s) => (process.stdout.isTTY ? `\x1b[${n}m${s}\x1b[0m` : s);
const bold = c(1);
const dim = c(2);
const green = c(32);
const yellow = c(33);
const red = c(31);
const cyan = c(36);
let stepNo = 0;
const TOTAL = 9;
const step = (title) => console.log(`\n${bold(cyan(`Step ${++stepNo} of ${TOTAL}`))} ${bold(title)}`);
const ok = (s) => console.log(`  ${green("✓")} ${s}`);
const info = (s) => console.log(`  ${s}`);
const warn = (s) => console.log(`  ${yellow("!")} ${s}`);
const fail = (s) => {
  console.log(`\n  ${red("✗")} ${s}`);
  console.log(`\n  Nothing is lost. Fix that, then run ${bold("./install")} again and it carries on from here.\n`);
  process.exit(1);
};

// ---- Input -------------------------------------------------------------------------------

const rl = createInterface({ input: process.stdin, output: process.stdout });
async function ask(q, def = "") {
  const a = (await rl.question(`  ${q}${def ? dim(` [${def}]`) : ""}: `)).trim();
  return a || def;
}
async function yes(q, def = true) {
  const a = (await ask(`${q} ${dim(def ? "(Y/n)" : "(y/N)")}`)).toLowerCase();
  return a ? a.startsWith("y") : def;
}
const pause = (q = "Press Enter when that's done") => rl.question(`  ${dim(`${q}…`)} `);
async function choose(q, options, def = 0) {
  info(q);
  options.forEach((o, i) => info(`  ${bold(String(i + 1))}. ${o}`));
  for (;;) {
    const n = Number(await ask("Number", String(def + 1)));
    if (Number.isInteger(n) && n >= 1 && n <= options.length) return n - 1;
  }
}

// ---- Commands ----------------------------------------------------------------------------

/** Run a command, returning its output (or throwing with its error output). */
function run(cmd, args, { quiet = true, json = false, allowFail = false } = {}) {
  const r = spawnSync(cmd, args, { cwd: root, encoding: "utf8", stdio: quiet ? "pipe" : "inherit", maxBuffer: 64 << 20 });
  if (r.status !== 0 && !allowFail) {
    const msg = `${r.stderr ?? ""}${r.stdout ?? ""}`.trim().split("\n").slice(-12).join("\n    ");
    throw new Error(`${cmd} ${args.slice(0, 3).join(" ")} failed${msg ? `:\n    ${msg}` : ""}`);
  }
  if (r.status !== 0) return null;
  return json ? JSON.parse(r.stdout) : (r.stdout ?? "").trim();
}
const gcloud = (args, o) => run("gcloud", [...args, "--quiet"], o);
const firebase = (args, o) => run("npx", ["--yes", "firebase", ...args, "--non-interactive"], o);
const fbJson = (args) => firebase([...args, "--json"], { json: true }).result;
const token = () => gcloud(["auth", "print-access-token"]);
async function api(url, project, init = {}) {
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token()}`, "X-Goog-User-Project": project, "Content-Type": "application/json" },
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- Saved answers -----------------------------------------------------------------------

const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : {};
const save = () => writeFileSync(STATE, JSON.stringify(state, null, 2));

// Regions where Firestore, Cloud Functions and Cloud Scheduler all run.
const REGIONS = [
  ["us-central1", "USA (Iowa)"],
  ["us-east1", "USA (South Carolina)"],
  ["europe-west2", "UK (London)"],
  ["europe-west1", "Belgium"],
  ["europe-west3", "Germany (Frankfurt)"],
  ["asia-south1", "India (Mumbai)"],
  ["asia-southeast1", "Singapore"],
  ["asia-northeast1", "Japan (Tokyo)"],
  ["australia-southeast1", "Australia (Sydney)"],
  ["northamerica-northeast1", "Canada (Montréal)"],
  ["southamerica-east1", "Brazil (São Paulo)"],
];

const slug = (s) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 20)
    .replace(/-+$/, "");
const validZone = (z) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: z });
    return true;
  } catch {
    return false;
  }
};

// ---- Steps -------------------------------------------------------------------------------

async function welcome() {
  console.log(`\n${bold("Toolbox installer")}`);
  console.log(dim("  Sets up your own private Toolbox on Google's Firebase. It takes about 15 minutes,"));
  console.log(dim("  most of it waiting. You'll be asked a few questions; the answer in [brackets] is"));
  console.log(dim("  used if you just press Enter. You can stop at any time and run ./install again."));
  const account = gcloud(["config", "get-value", "account"], { allowFail: true });
  if (!account || account.includes("(unset)")) {
    info("First, sign in to Google Cloud:");
    run("gcloud", ["auth", "login", "--update-adc"], { quiet: false });
  }
  state.account = gcloud(["config", "get-value", "account"]);
  if (!existsSync(join(root, "node_modules"))) {
    info(dim("Downloading the app's building blocks (a minute or two)…"));
    run("npm", ["ci", "--no-audit", "--no-fund", "--loglevel=error"], { quiet: false });
  }
}

async function aboutYou() {
  step("About your Toolbox");
  if (!state.email) {
    info("Your Google email is the first admin: you'll sign in with it, then add family or friends.");
    for (;;) {
      const e = (await ask("Your Google email", state.account)).toLowerCase();
      if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) {
        state.email = e;
        break;
      }
      warn("That doesn't look like an email address.");
    }
  }
  if (!state.appName) {
    info("What should it be called? Shown on the sign-in screen and under the home-screen icon.");
    state.appName = await ask("Name", "Our Toolbox");
  }
  if (!state.timeZone) {
    info(`Your time zone, for reminders sent at a set time of day. Examples: ${dim("Europe/London, America/New_York, Asia/Dubai")}`);
    for (;;) {
      const z = await ask("Time zone", "Europe/London");
      if (validZone(z)) {
        state.timeZone = z;
        break;
      }
      warn(`"${z}" isn't a time zone name. Find yours at https://en.wikipedia.org/wiki/List_of_tz_database_time_zones`);
    }
  }
  save();
  ok(`${state.appName} · admin ${state.email} · ${state.timeZone}`);
}

async function project() {
  step("A Google Cloud project to hold it");
  if (state.projectId && gcloud(["projects", "describe", state.projectId, "--format=value(projectId)"], { allowFail: true })) {
    ok(`Using project ${bold(state.projectId)}`);
    return;
  }
  info("A project is the box your Toolbox lives in. Its ID becomes your web address:");
  info(dim("https://<project-id>.web.app. It must be unique across Google, so a few random"));
  info(dim("letters are added."));
  const base = slug(state.appName) || "toolbox";
  const suggestion = `${base}-${Math.random().toString(36).slice(2, 6)}`;
  for (;;) {
    const id = (await ask("Project ID", suggestion)).toLowerCase();
    if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(id)) {
      warn("Use 6–30 lowercase letters, numbers and dashes, starting with a letter.");
      continue;
    }
    if (gcloud(["projects", "describe", id, "--format=value(projectId)"], { allowFail: true })) {
      if (await yes(`You already have a project called ${id}. Use it?`, false)) {
        state.projectId = id;
        break;
      }
      continue;
    }
    info(dim("Creating the project…"));
    try {
      gcloud(["projects", "create", id, `--name=${state.appName.slice(0, 30).replace(/[^\w '-]/g, "")}`]);
      state.projectId = id;
      break;
    } catch (e) {
      if (/already (exists|in use)/i.test(String(e))) warn("Someone else has that ID. Try another.");
      else if (/terms of service|tos/i.test(String(e)))
        fail("Google needs you to accept its terms first. Open https://console.cloud.google.com once, accept, then run ./install again.");
      else throw e;
    }
  }
  save();
  gcloud(["config", "set", "project", state.projectId]);
  ok(`Created project ${bold(state.projectId)}`);
}

async function billing() {
  step("Billing (needed, but it should cost nothing)");
  const p = state.projectId;
  const linked = gcloud(["billing", "projects", "describe", p, "--format=value(billingEnabled)"], { allowFail: true });
  if (linked === "True") {
    ok("Billing is on.");
    return;
  }
  info("Toolbox's background jobs (reminders, flight updates) need Firebase's pay-as-you-go");
  info("plan. A household's use stays inside the free allowance, so expect $0 to a few cents a");
  info("month. Google asks for a card anyway. We'll suggest a $1 budget alert at the end.");
  for (;;) {
    const accounts = gcloud(["billing", "accounts", "list", "--filter=open=true", "--format=json"], { json: true }) ?? [];
    if (accounts.length === 0) {
      info(`\n  You don't have a billing account yet. Open this link, add a card, then come back:`);
      info(`  ${cyan("https://console.cloud.google.com/billing/create")}`);
      await pause();
      continue;
    }
    const i =
      accounts.length === 1 ? 0 : await choose("Which billing account?", accounts.map((a) => `${a.displayName} (${a.name.split("/")[1]})`));
    try {
      gcloud(["billing", "projects", "link", p, `--billing-account=${accounts[i].name.split("/")[1]}`]);
      ok(`Linked to ${accounts[i].displayName}`);
      return;
    } catch (e) {
      if (/quota|limit/i.test(String(e))) {
        warn("That billing account has reached its limit of projects. Pick another, or remove an old");
        warn("project from it at https://console.cloud.google.com/billing/projects");
        await pause("Press Enter to try again");
      } else throw e;
    }
  }
}

async function firebaseSetup() {
  step("Turning on Firebase");
  const p = state.projectId;
  // The Firebase command-line tool needs its own sign-in.
  if (!firebase(["projects:list", "--json"], { allowFail: true })) {
    info("Sign in to Firebase with the same Google account. Open the link it shows, allow");
    info("access, and paste the code back here.");
    run("npx", ["--yes", "firebase", "login", "--no-localhost"], { quiet: false });
  }
  const isFirebase = firebase(["projects:list", "--json"], { json: true }).result.some((x) => x.projectId === p);
  if (!isFirebase) {
    info(dim("Adding Firebase to the project…"));
    firebase(["projects:addfirebase", p]);
  }
  ok("Firebase is on");
  info(dim("Switching on the Google services it uses (a couple of minutes)…"));
  gcloud([
    "services",
    "enable",
    "--project",
    p,
    "firestore.googleapis.com",
    "cloudfunctions.googleapis.com",
    "cloudbuild.googleapis.com",
    "artifactregistry.googleapis.com",
    "run.googleapis.com",
    "eventarc.googleapis.com",
    "pubsub.googleapis.com",
    "cloudscheduler.googleapis.com",
    "storage.googleapis.com",
    "identitytoolkit.googleapis.com",
    "firebasehosting.googleapis.com",
    "fcm.googleapis.com",
    "fcmregistrations.googleapis.com",
    "firebaseinstallations.googleapis.com",
  ]);
  ok("Services switched on");
}

async function region() {
  step("Where your data lives");
  const p = state.projectId;
  const existing = gcloud(["firestore", "databases", "describe", "--database=(default)", "--project", p, "--format=value(locationId)"], {
    allowFail: true,
  });
  if (existing) {
    state.region ??= REGIONS.some(([r]) => r === existing) ? existing : "us-central1";
    save();
    ok(`Database is in ${existing}`);
    return;
  }
  info("Pick the place nearest to you. It can't be changed later.");
  const i = await choose(
    "Region",
    REGIONS.map(([id, name]) => `${name} ${dim(id)}`),
    Math.max(0, REGIONS.findIndex(([id]) => id === guessRegion(state.timeZone))),
  );
  state.region = REGIONS[i][0];
  save();
  info(dim("Creating the database…"));
  gcloud(["firestore", "databases", "create", `--location=${state.region}`, "--project", p]);
  ok(`Database created in ${REGIONS[i][1]}`);
}

function guessRegion(tz) {
  const t = tz ?? "";
  if (t === "Europe/London" || t === "Europe/Dublin") return "europe-west2";
  if (t.startsWith("Europe/") || t.startsWith("Africa/")) return "europe-west1";
  if (t.startsWith("Asia/Kolkata") || t.startsWith("Asia/Dubai") || t.startsWith("Asia/Riyadh")) return "asia-south1";
  if (t.startsWith("Asia/Tokyo") || t.startsWith("Asia/Seoul")) return "asia-northeast1";
  if (t.startsWith("Asia/")) return "asia-southeast1";
  if (t.startsWith("Australia/") || t.startsWith("Pacific/Auckland")) return "australia-southeast1";
  if (t.startsWith("America/Sao_Paulo") || t.startsWith("America/Argentina")) return "southamerica-east1";
  if (t.startsWith("America/New_York") || t.startsWith("America/Toronto")) return "us-east1";
  return "us-central1";
}

async function webApp() {
  step("The web app");
  const p = state.projectId;
  const apps = fbJson(["apps:list", "WEB", "--project", p]) ?? [];
  let appId = apps[0]?.appId;
  if (!appId) {
    appId = fbJson(["apps:create", "WEB", state.appName, "--project", p]).appId;
  }
  const res = fbJson(["apps:sdkconfig", "WEB", appId, "--project", p]);
  const cfg = res.sdkConfig ?? JSON.parse(String(res.fileContents).match(/\{[\s\S]*\}/)[0]);
  // The site at <project>.web.app.
  const sites = fbJson(["hosting:sites:list", "--project", p])?.sites ?? [];
  if (!sites.some((s) => s.name.endsWith(`/sites/${p}`))) {
    firebase(["hosting:sites:create", p, "--project", p], { allowFail: true });
  }
  writeConfig(cfg);
  ok(`Web app ready: ${cyan(`https://${p}.web.app`)}`);
}

function writeConfig(cfg) {
  const p = state.projectId;
  const quote = (v) => JSON.stringify(String(v ?? ""));
  writeFileSync(
    join(root, "web/.env.production.local"),
    [
      "# Written by ./install. These are public identifiers, not secrets.",
      `VITE_APP_NAME=${quote(state.appName)}`,
      `VITE_FIREBASE_API_KEY=${cfg.apiKey}`,
      `VITE_FIREBASE_AUTH_DOMAIN=${p}.web.app`,
      `VITE_FIREBASE_PROJECT_ID=${p}`,
      `VITE_FIREBASE_STORAGE_BUCKET=${cfg.storageBucket ?? ""}`,
      `VITE_FIREBASE_MESSAGING_SENDER_ID=${cfg.messagingSenderId}`,
      `VITE_FIREBASE_APP_ID=${cfg.appId}`,
      `VITE_FIREBASE_VAPID_KEY=`,
      `VITE_FUNCTIONS_REGION=${state.region}`,
      `VITE_USE_EMULATORS=false`,
      "",
    ].join("\n"),
  );
  writeFileSync(
    join(root, `functions/.env.${p}`),
    [
      "# Written by ./install. Used once, the first time anyone signs in.",
      `OWNER_EMAIL=${state.email}`,
      `REGION=${state.region}`,
      `TIMEZONE=${state.timeZone}`,
      "",
    ].join("\n"),
  );
  writeFileSync(join(root, ".firebaserc"), JSON.stringify({ projects: { default: p } }, null, 2) + "\n");
  setRegionInFirebaseJson();
}

/** Point Hosting's links to Claude's connector and the flight webhook at the chosen region. */
function setRegionInFirebaseJson() {
  const f = join(root, "firebase.json");
  const j = readFileSync(f, "utf8").replace(/"region": "[a-z0-9-]+"/g, `"region": "${state.region}"`);
  writeFileSync(f, j);
}

async function signIn() {
  step("Google sign-in");
  const p = state.projectId;
  const url = `https://identitytoolkit.googleapis.com/admin/v2/projects/${p}/defaultSupportedIdpConfigs/google.com`;
  const enabled = async () => (await api(url, p)).body.enabled === true;
  if (await enabled()) {
    ok("Google sign-in is on");
    return;
  }
  info("This is the one thing Google makes you do by hand:");
  info(`  1. Open ${cyan(`https://console.firebase.google.com/project/${p}/authentication/providers`)}`);
  info(`  2. Click ${bold("Get started")} if you see it, then ${bold("Google")}`);
  info(`  3. Switch ${bold("Enable")} on, pick your email as the support email, and click ${bold("Save")}`);
  for (;;) {
    await pause();
    if (await enabled()) break;
    warn("Google sign-in still looks off. Check it says Enabled next to Google, then try again.");
  }
  ok("Google sign-in is on");
}

async function deploy() {
  step("Building and publishing (5–10 minutes the first time)");
  const p = state.projectId;
  info(dim("Building…"));
  run("npm", ["run", "build"], { quiet: false });
  for (let attempt = 1; ; attempt++) {
    info(dim("Publishing…"));
    try {
      run("npx", ["--yes", "firebase", "deploy", "--project", p, "--force", "--non-interactive"], { quiet: false });
      break;
    } catch (e) {
      // Brand-new projects often need a few minutes before Google's build service has its permissions.
      if (attempt >= 3) fail(`Publishing didn't finish. The messages above say why.\n    ${String(e).split("\n")[0]}`);
      warn("Google is still setting up the new project. Waiting a minute, then trying again…");
      await sleep(60_000);
    }
  }
  state.installedAt ??= Date.now();
  state.updatedAt = Date.now();
  save();
  ok("Published");
}

function done() {
  step("All done");
  const p = state.projectId;
  console.log(`
  Your Toolbox: ${bold(cyan(`https://${p}.web.app`))}

  ${bold("Next:")}
  • Open it on your phone and sign in with ${bold(state.email)}.
    On Android, Chrome offers "Add to home screen"; on iPhone, use Share → Add to Home Screen.
  • Add the people you live or travel with in ${bold("Settings → People")}, then send them the link.
  • Optional extras, in the app's settings (admins only):
      Travel → flight details and live status need a free AeroDataBox key.
      Meals → importing recipes and AI help need a Gemini or Claude API key.
  • Set a $1 budget alert so you'd hear about any charge:
      ${cyan("https://console.cloud.google.com/billing/budgets")}

  To update later:  cd ${root} && ./install update
`);
}

async function update() {
  console.log(`\n${bold("Updating Toolbox")}`);
  if (!state.projectId || !state.region) fail("No install found in ~/.toolbox-install.json. Run ./install first.");
  run("git", ["checkout", "--", "firebase.json"], { allowFail: true });
  info(dim("Getting the latest version…"));
  run("git", ["pull", "--ff-only"], { quiet: false });
  run("npm", ["ci", "--no-audit", "--no-fund", "--loglevel=error"], { quiet: false });
  setRegionInFirebaseJson();
  stepNo = TOTAL - 2;
  await deploy();
  console.log(`\n  ${green("✓")} Updated ${cyan(`https://${state.projectId}.web.app`)}\n`);
}

try {
  if (mode === "update") await update();
  else if (mode === "install") {
    await welcome();
    await aboutYou();
    await project();
    await billing();
    await firebaseSetup();
    await region();
    await webApp();
    await signIn();
    await deploy();
    done();
  } else {
    console.log("Usage: ./install          set up or carry on\n       ./install update   update to the latest version");
  }
} catch (e) {
  fail(String(e.message ?? e));
} finally {
  rl.close();
}
