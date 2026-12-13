import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, before, test } from "node:test";

const script = resolve(import.meta.dirname, "..", "scripts", "leakcheck.sh");
const marker = "zq-forbidden-marker";
let repo;

function git(...args) {
  const result = spawnSync("git", args, { cwd: repo, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
}

function gate(pattern, ...archives) {
  return spawnSync("bash", [script, ...archives], { cwd: repo, encoding: "utf8", env: { ...process.env, LEAK_PATTERN: pattern } });
}

before(() => {
  repo = mkdtempSync(join(tmpdir(), "tessera-leak-"));
  git("init", "-q");
  git("config", "user.name", "Test");
  git("config", "user.email", "test@example.org");
  for (let index = 0; index < 4; index += 1) {
    writeFileSync(join(repo, `blob-${index}.txt`), randomBytes(60000).toString("base64"));
    git("add", ".");
    git("commit", "-q", "-m", `filler ${index}`);
  }
  writeFileSync(join(repo, "clean.txt"), "nothing to see\n");
  git("add", ".");
  git("commit", "-q", "-m", `mention ${marker} in the newest message`);
});

after(() => rmSync(repo, { recursive: true, force: true }));

test("finds a match in the newest commit of a large history", () => {
  const result = gate(marker);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /match in history/);
});

test("passes when nothing matches", () => {
  const result = gate("pattern-that-is-not-there");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /clean/);
});

test("refuses an empty or malformed pattern", () => {
  assert.equal(gate("").status, 2);
  assert.equal(gate("[").status, 2);
});

test("fails closed on an archive it cannot read", () => {
  writeFileSync(join(repo, "broken.zip"), "not a zip");
  const result = gate("pattern-that-is-not-there", join(repo, "broken.zip"));
  assert.equal(result.status, 2);
});
