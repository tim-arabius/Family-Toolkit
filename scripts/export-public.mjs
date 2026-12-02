#!/usr/bin/env node
/**
 * Make a clean copy of this repo for publishing, as a single fresh commit.
 *
 *   node scripts/export-public.mjs <empty-dir> --repo <owner>/<name>
 *
 * Copies the tracked files except the private ones below, swaps the household's names in
 * examples for neutral ones, fills in the "Open in Cloud Shell" link, then refuses to finish
 * if any line of deploy/private-strings.txt still appears anywhere.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = process.argv[2];
const repo = process.argv[process.argv.indexOf("--repo") + 1];
if (!out || !process.argv.includes("--repo") || !/^[\w.-]+\/[\w.-]+$/.test(repo ?? "")) {
  console.error("Usage: node scripts/export-public.mjs <empty-dir> --repo <owner>/<name>");
  process.exit(1);
}
if (existsSync(out) && readdirSync(out).some((f) => f !== ".git")) {
  console.error(`${out} isn't empty.`);
  process.exit(1);
}

const PRIVATE = [
  /^deploy\//,
  /^\.github\/workflows\/deploy\.yml$/,
  /^\.firebaserc$/,
  /^web\/\.env\.(production|development)$/,
  /\.log$/,
];
// Example names in tests, comments and docs.
const NAMES = [
  [/\bEmily\b/g, "Alex"],
  [/\bemily\b/g, "alex"],
  [/\bTim\b/g, "Sam"],
  [/\btim\b/g, "sam"],
];
const BINARY = /\.(png|jpg|jpeg|gif|webp|ico|woff2?|pdf)$/i;

const files = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { cwd: root, encoding: "utf8" })
  .split("\0")
  .filter((f) => f && existsSync(join(root, f)) && !PRIVATE.some((r) => r.test(f)));

const banned = readFileSync(join(root, "deploy/private-strings.txt"), "utf8")
  .split("\n")
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith("#"))
  .map((l) => l.toLowerCase());

const problems = [];
for (const f of files) {
  const dest = join(out, f);
  mkdirSync(dirname(dest), { recursive: true });
  const buf = readFileSync(join(root, f));
  if (BINARY.test(f)) {
    writeFileSync(dest, buf);
    continue;
  }
  let text = buf.toString("utf8");
  if (f !== "package-lock.json") for (const [re, to] of NAMES) text = text.replace(re, to);
  // Placeholders are built here so this script doesn't rewrite its own copy.
  const [URL_MARK, NAME_MARK] = ["URL", "NAME"].map((k) => `__REPO_${k}__`);
  text = text.replaceAll(URL_MARK, `https://github.com/${repo}`).replaceAll(NAME_MARK, repo.split("/")[1]);
  if (f === ".gitignore") text += "\n# Written by ./install\n.firebaserc\n";
  // The public repo's own address is allowed (it names the account it lives under).
  const lower = text.toLowerCase().replaceAll(`github.com/${repo}`.toLowerCase(), "");
  for (const b of banned) if (lower.includes(b)) problems.push(`${f}: contains "${b}"`);
  writeFileSync(dest, text, { mode: f === "install" ? 0o755 : 0o644 });
}

if (problems.length) {
  console.error(`Not published. Private details found:\n  ${problems.join("\n  ")}`);
  process.exit(1);
}

const git = (...a) => execFileSync("git", a, { cwd: out, stdio: "inherit" });
if (!existsSync(join(out, ".git"))) git("init", "-q", "-b", "main");
git("add", "-A");
git(
  "-c",
  "user.name=Toolbox",
  "-c",
  "user.email=toolbox@users.noreply.github.com",
  "commit",
  "-q",
  "-m",
  "Toolbox: a private, installable app of everyday tools for a household",
);
console.log(`Exported ${files.length} files to ${out} as one commit. Push it with:
  cd ${out} && git remote add origin https://github.com/${repo}.git && git push -u origin main`);
