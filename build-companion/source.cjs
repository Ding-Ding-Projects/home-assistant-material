const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFile, spawn, spawnSync } = require("node:child_process");
const { once } = require("node:events");
const { setTimeout: delay } = require("node:timers/promises");
const { promisify } = require("node:util");

const execFileAsync = promisify(execFile);
const gitOptions = { windowsHide: true, maxBuffer: 64 * 1024 * 1024 };

const checkoutConfig = [
  ["core.protectNTFS", "true"],
  ["core.longpaths", "true"],
  ["core.autocrlf", "false"],
  ["core.symlinks", "false"],
];
const checkoutOverrides = checkoutConfig.flatMap(([key, value]) => ["-c", `${key}=${value}`]);

function git(cwd, args, options = {}) {
  const result = spawnSync("git", args, { cwd, ...gitOptions, ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr?.toString().trim() || "Git operation failed");
  return result.stdout;
}

async function readGit(cwd, args) {
  const { stdout } = await execFileAsync("git", args, {
    cwd, ...gitOptions, env: { ...process.env, LC_ALL: "C" },
  });
  return stdout;
}

function entries(cwd, revision) {
  const rows = git(cwd, ["ls-tree", "-rz", revision]).toString("utf8").split("\0").filter(Boolean);
  return rows.map(row => {
    const match = /^(100644|100755|120000) blob ([a-f0-9]{40})\t([\s\S]+)$/.exec(row);
    if (!match || /[\\:\x00-\x1f]/.test(match[3]) || match[3].split("/").some(p => !p || p === "." || p === ".." || /^\.git$/i.test(p))) {
      throw new Error("Unsupported or unsafe path in source snapshot");
    }
    return { path: match[3], mode: match[1], oid: match[2] };
  });
}

// Read exact blob bytes, including symlink targets, without Windows checkout filtering.
async function inventory(cwd, revision) {
  const rows = entries(cwd, revision);
  const ids = [...new Set(rows.map(row => row.oid))];
  const child = spawn("git", ["cat-file", "--batch"], { cwd, windowsHide: true });
  const done = once(child, "close");
  child.stdin.on("error", () => {});
  const hashes = new Map();
  let header = Buffer.alloc(0), remaining = 0, hash, index = 0;
  child.stdin.end(ids.join("\n") + "\n");
  try {
    for await (const chunk of child.stdout) {
      let pos = 0;
      while (pos < chunk.length) {
        if (!hash) {
          const endl = chunk.indexOf(10, pos);
          if (endl < 0) { header = Buffer.concat([header, chunk.subarray(pos)]); break; }
          const line = Buffer.concat([header, chunk.subarray(pos, endl)]).toString();
          const match = /^([a-f0-9]{40}) blob (\d+)$/.exec(line);
          if (!match || match[1] !== ids[index]) throw new Error("Unexpected source object");
          remaining = Number(match[2]);
          header = Buffer.alloc(0);
          hash = crypto.createHash("sha256");
          pos = endl + 1;
        }
        const bytes = Math.min(remaining, chunk.length - pos);
        hash.update(chunk.subarray(pos, pos + bytes));
        remaining -= bytes;
        pos += bytes;
        if (!remaining && pos < chunk.length) {
          if (chunk[pos++] !== 10) throw new Error("Malformed source object");
          hashes.set(ids[index++], hash.digest("hex"));
          hash = undefined;
        }
      }
    }
    const [code] = await done;
    if (code !== 0 || hashes.size !== ids.length) throw new Error("Incomplete source inventory");
  } finally { if (child.exitCode === null) child.kill(); }
  return rows.map(row => ({ ...row, sha256: hashes.get(row.oid) }));
}

async function pack(cwd, destination) {
  const revision = git(cwd, ["rev-parse", "HEAD"]).toString().trim();
  const files = await inventory(cwd, revision);
  const treeAndBlobs = git(cwd, ["ls-tree", "-rt", "--format=%(objectname)", revision]).toString().trim().split("\n");
  const tree = git(cwd, ["rev-parse", revision + "^{tree}"]).toString().trim();
  const objects = [...new Set([revision, tree, ...treeAndBlobs])];
  fs.mkdirSync(destination, { recursive: true });
  const fd = fs.openSync(path.join(destination, "source.pack"), "w");
  try { git(cwd, ["pack-objects", "--stdout", "--threads=2"], { input: objects.join("\n") + "\n", stdio: ["pipe", fd, "pipe"] }); }
  finally { fs.closeSync(fd); }
  fs.writeFileSync(path.join(destination, "manifest.json"), JSON.stringify({ revision, files }));
  console.log("Embedded " + files.length + " source files at " + revision);
}

function cacheEntry(target) {
  return fs.lstatSync(target, { throwIfNoEntry: false });
}

async function saveCheckoutConfig(work) {
  for (const retryDelay of [0, 25, 75]) {
    await delay(retryDelay);
    const existing = (await readGit(work, ["config", "--local", "--null", "--list"])).split("\0");
    try {
      for (const [key, value] of checkoutConfig) {
        const field = key.toLowerCase() + "\n";
        const values = existing.filter(entry => entry.startsWith(field));
        if (values.length !== 1 || values[0] !== field + value) {
          await readGit(work, ["config", "--local", "--replace-all", key, value]);
        }
      }
      return;
    } catch (error) {
      if (!/could not lock config file .*: File exists/.test(error.stderr || "")) throw error;
    }
  }
  throw new Error("The embedded source cache configuration is busy. Retry after the other process finishes.");
}

async function verifyRestoredSource(target) {
  const revision = path.basename(target);
  if (!cacheEntry(target)?.isDirectory() || !cacheEntry(path.join(target, ".git"))?.isDirectory()) {
    throw new Error("The embedded source cache is not a standalone checkout.");
  }
  const topLevel = (await readGit(target, ["rev-parse", "--show-toplevel"])).trimEnd();
  const [resolvedTarget, resolvedTopLevel] = await Promise.all([
    fs.promises.realpath(target),
    fs.promises.realpath(topLevel),
  ]);
  if (path.relative(resolvedTarget, resolvedTopLevel)) {
    throw new Error("Git resolved a different checkout than the embedded source cache.");
  }
  if ((await readGit(target, ["rev-parse", "HEAD"])).trim() !== revision) {
    throw new Error("Cached source revision changed. Use --repo to build from an editable checkout.");
  }
  // Apply the original extraction semantics while checking a cache from an older app.
  const indexEntries = (await readGit(target, [...checkoutOverrides, "ls-files", "-v", "-z"])).split("\0");
  const status = await readGit(target, [
    ...checkoutOverrides, "-c", "core.fsmonitor=false", "-c", "core.untrackedCache=false",
    "--no-optional-locks", "--no-replace-objects", "status", "--porcelain=v1",
    "--untracked-files=all", "--ignore-submodules=none",
  ]);
  if (indexEntries.some(entry => entry && !entry.startsWith("H ")) || status.length) {
    throw new Error("The embedded source cache has local changes. The files are preserved. Use --repo to build from an editable checkout.");
  }
  await saveCheckoutConfig(target);
  return target;
}

async function restore(resources, cache) {
  const manifest = JSON.parse(fs.readFileSync(path.join(resources, "manifest.json"), "utf8"));
  const revision = manifest.revision;
  if (!/^[a-f0-9]{40}$/.test(revision)) throw new Error("Invalid embedded revision");
  const target = path.join(cache, revision);
  if (cacheEntry(target)) return verifyRestoredSource(target);
  fs.mkdirSync(cache, { recursive: true });
  const work = fs.mkdtempSync(path.join(cache, "extract-"));
  try {
    git(work, ["init", "--quiet"]);
    await saveCheckoutConfig(work);
    fs.writeFileSync(path.join(work, ".git", "shallow"), revision + "\n");
    const fd = fs.openSync(path.join(resources, "source.pack"), "r");
    try { git(work, ["index-pack", "--stdin"], { stdio: [fd, "pipe", "pipe"] }); }
    finally { fs.closeSync(fd); }
    if (JSON.stringify(await inventory(work, revision)) !== JSON.stringify(manifest.files)) throw new Error("Embedded file manifest mismatch");
    git(work, ["checkout", "--detach", revision]);
    if (cacheEntry(target)) return verifyRestoredSource(target);
    try {
      fs.renameSync(work, target);
    } catch (error) {
      if (cacheEntry(target)) return verifyRestoredSource(target);
      throw error;
    }
    return target;
  } finally { fs.rmSync(work, { force: true, recursive: true }); }
}

module.exports = { inventory, pack, restore, verifyRestoredSource };
if (require.main === module && process.argv[2] === "pack") {
  pack(path.resolve(__dirname, ".."), path.join(__dirname, ".snapshot")).catch(err => { console.error(err.message); process.exitCode = 1; });
}
