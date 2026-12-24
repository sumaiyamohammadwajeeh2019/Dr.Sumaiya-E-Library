const { before, after, test } = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");
const sharp = require("sharp");

// Configure the isolated library before loading the server or the data layer.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "medlib-test-"));
process.env.MEDLIB_STORAGE_DIR = dir;
const config = require("../settings");
Object.assign(config, {
  ADMIN_EMAIL: "admin@example.test", ADMIN_PASSWORD: randomUUID(),
  MAX_FILE_MB: 1, COMPRESS_OVER_MB: 0.1, KEEP_ORIGINAL: true
});
const start = require("../server");
const { SUBJECTS } = require("../public/js/data");
const uploads = path.join(dir, "uploads");
let server, base;
const request = (url, options) => fetch(base + url, options);
const list = async () => (await request("/api/items")).json();

before(async () => {
  server = start(0, "127.0.0.1");
  await once(server, "listening");
  base = "http://127.0.0.1:" + server.address().port;
});

after(async () => {
  await new Promise(resolve => server.close(resolve));
  fs.rmSync(dir, { recursive: true, force: true });
});

async function signIn() {
  const res = await request("/api/login", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: config.ADMIN_EMAIL, password: config.ADMIN_PASSWORD })
  });
  assert.equal(res.status, 200);
  const cookie = res.headers.get("set-cookie");
  assert.match(cookie, /HttpOnly/);
  return { Cookie: cookie.split(";")[0] };
}

function add(headers, fields, bytes, name = "test.png") {
  const body = new FormData();
  const entry = { title: "Atlas", type: "book", author: "College", subject: SUBJECTS[0].name, ...fields };
  for (const [key, value] of Object.entries(entry)) body.append(key, value);
  if (bytes) body.append("file", new Blob([bytes]), name);
  return request("/api/items", { method: "POST", headers, body });
}

test("the page serves its styles, scripts and icon without a CDN", async () => {
  const html = await (await request("/")).text();
  const assets = [...html.matchAll(/<(?:script|link) [^>]*?(?:src|href)="([^"]+)"/g)];
  assert.ok(assets.length);
  for (const [, asset] of assets) {
    const url = new URL(asset, base);
    assert.equal(url.origin, base);
    assert.equal((await fetch(url)).status, 200, asset);
  }
  assert.equal((await request("/config.js")).status, 404);
  assert.equal((await request("/storage/library.json")).status, 404);
});

test("admin access stays disabled when credentials are missing", async () => {
  const { ADMIN_EMAIL, ADMIN_PASSWORD } = config;
  try {
    config.ADMIN_EMAIL = config.ADMIN_PASSWORD = "";
    const res = await request("/api/login", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: "{}"
    });
    assert.equal(res.status, 503);
    assert.equal(res.headers.get("set-cookie"), null);
  } finally {
    Object.assign(config, { ADMIN_EMAIL, ADMIN_PASSWORD });
  }
});

test("only a signed-in admin can change the library", async () => {
  const headers = await signIn();
  const me = await (await request("/api/me", { headers })).json();
  assert.equal(me.admin, true);
  assert.equal(me.uploadLimits.maxFileMB, config.MAX_FILE_MB);
  assert.equal(me.uploadLimits.compressOverMB, config.COMPRESS_OVER_MB);
  const link = "https://example.org/notes?id=1";
  assert.equal((await add({}, { link })).status, 401);
  const res = await add(headers, { link });
  assert.equal(res.status, 201);
  const item = await res.json();
  assert.equal((await list()).find(i => i.id === item.id).link, link);
  const url = "/api/items/" + item.id;
  assert.equal((await request(url, { method: "DELETE" })).status, 401);
  assert.equal((await request(url, { method: "DELETE", headers })).status, 200);
  await request("/api/logout", { method: "POST", headers });
  assert.equal((await add(headers, { link })).status, 401);
});

test("invalid links and files leave no records or files behind", async () => {
  const headers = await signIn();
  const initial = await list();
  for (const link of ["", "https://", "https://bad host", "ftp://example.org", "https://example.org/" + "x".repeat(500)]) {
    assert.equal((await add(headers, { link })).status, 400);
  }
  assert.equal((await add(headers, {}, Buffer.alloc(0))).status, 400);
  assert.equal((await add(headers, {}, Buffer.from("wrong format"), "test.pdf")).status, 400);
  assert.equal((await add(headers, {}, Buffer.alloc(1048577))).status, 413);
  assert.deepEqual(await list(), initial);
  assert.deepEqual(fs.readdirSync(uploads), []);
});

test("Bangla filenames, byte ranges and deletion work together", async () => {
  const headers = await signIn();
  const bytes = await sharp({ create: { width: 20, height: 20, channels: 3, background: "blue" } }).png().toBuffer();
  const name = "পরীক্ষা.png";
  const res = await add(headers, {}, bytes, name);
  assert.equal(res.status, 201);
  const item = await res.json();
  assert.equal(item.fileName, name);
  const part = await request(item.fileUrl, { headers: { Range: "bytes=0-7" } });
  assert.equal(part.status, 206);
  assert.deepEqual(Buffer.from(await part.arrayBuffer()), bytes.subarray(0, 8));
  assert.equal((await request("/api/items/" + item.id, { headers, method: "DELETE" })).status, 200);
  assert.equal((await request(item.fileUrl)).status, 404);
});

test("compression preserves old links until deletion, then removes both copies", async () => {
  const headers = await signIn();
  const bytes = await sharp({ create: { width: 300, height: 300, channels: 3, background: "blue" } })
    .png({ compressionLevel: 0 }).toBuffer();
  const original = await (await add(headers, {}, bytes)).json();
  assert.equal(original.compression, "pending");
  let item = original;
  for (let i = 0; i < 200 && item.compression === "pending"; i++) {
    await delay(50);
    item = (await list()).find(i => i.id === original.id);
  }
  assert.equal(item.compression, "done");
  assert.ok(item.size < bytes.length);
  assert.equal(fs.readdirSync(uploads).length, 2);
  const download = await request(original.fileUrl);
  assert.equal(download.url, base + item.fileUrl);
  assert.equal((await download.arrayBuffer()).byteLength, item.size);
  assert.equal((await request("/api/items/" + item.id, { headers, method: "DELETE" })).status, 200);
  assert.equal((await request(original.fileUrl)).status, 404);
  assert.equal((await request(item.fileUrl)).status, 404);
  assert.deepEqual(fs.readdirSync(uploads), []);
});
