import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, test } from "node:test";

const script = resolve(import.meta.dirname, "..", "scripts", "verify-signed.sh");
const root = mkdtempSync(join(tmpdir(), "tessera-verify-"));
const manifest = { manifest_version: 3, name: "Tessera", version: "0.1.0" };

after(() => rmSync(root, { recursive: true, force: true }));

function pack(name, files) {
  const dir = join(root, `${name}-src`);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(dir, path, ".."), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  const archive = join(root, name);
  const result = spawnSync("zip", ["-qr", archive, "."], { cwd: dir, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return archive;
}

function verify(zip, xpi) {
  return spawnSync("bash", [script, zip, xpi], { encoding: "utf8" });
}

const built = pack("built.zip", { "manifest.json": `${JSON.stringify(manifest, null, 2)}\n`, "board.js": "ok" });
const signature = { "META-INF/mozilla.rsa": "sig", "META-INF/cose.sig": "sig" };

test("accepts a signed copy whose manifest was only reformatted", () => {
  const xpi = pack("reformatted.xpi", { ...signature, "manifest.json": JSON.stringify(manifest), "board.js": "ok" });
  const result = verify(built, xpi);
  assert.equal(result.status, 0, result.stderr);
});

test("rejects a changed manifest value", () => {
  const xpi = pack("changed.xpi", { ...signature, "manifest.json": JSON.stringify({ ...manifest, version: "9.9.9" }), "board.js": "ok" });
  assert.notEqual(verify(built, xpi).status, 0);
});

test("rejects a changed or extra file", () => {
  const changed = pack("tampered.xpi", { ...signature, "manifest.json": JSON.stringify(manifest), "board.js": "evil" });
  assert.notEqual(verify(built, changed).status, 0);
  const extra = pack("extra.xpi", { ...signature, "manifest.json": JSON.stringify(manifest), "board.js": "ok", "evil.js": "x" });
  assert.notEqual(verify(built, extra).status, 0);
});

test("rejects an unsigned package", () => {
  const xpi = pack("unsigned.xpi", { "manifest.json": JSON.stringify(manifest), "board.js": "ok" });
  assert.notEqual(verify(built, xpi).status, 0);
});
