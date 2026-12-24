// Only the Vercel deployment uses this store. No writes to the function's filesystem.
const { get, put, del, issueSignedToken, presignUrl, BlobPreconditionFailedError } = require("@vercel/blob");
const crypto = require("node:crypto");
const { SAMPLES } = require("./public/js/data");

const catalog = "library/catalog.json";
// Use the original representation so conditional writes get the strong storage ETag.
const readOptions = { access: "private", useCache: false, headers: { "Accept-Encoding": "identity" } };
const connected = Boolean(process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN);
const sessionPath = sid => "sessions/" + crypto.createHash("sha256").update(sid).digest("hex");

async function read() {
  const result = connected && await get(catalog, readOptions);
  if (!result) return { items: SAMPLES };
  return { items: await new Response(result.stream).json(), etag: result.blob.etag };
}

// Retry concurrent changes against the latest catalog instead of losing an upload.
async function change(edit) {
  for (let attempt = 0; ; attempt++) {
    const { items, etag } = await read();
    const next = edit(items);
    try {
      await put(catalog, JSON.stringify(next), {
        access: "private", contentType: "application/json", addRandomSuffix: false,
        allowOverwrite: Boolean(etag), ifMatch: etag
      });
      return;
    } catch (err) {
      if (attempt >= 3 || !(err instanceof BlobPreconditionFailedError || (!etag && /already exists/i.test(err.message)))) throw err;
    }
  }
}

async function signedUrl(pathname, operation, constraints = {}) {
  const validUntil = Date.now() + 60 * 60 * 1000;
  const token = await issueSignedToken({ pathname, operations: [operation], validUntil, ...constraints });
  const options = operation === "put" ? { addRandomSuffix: false, allowOverwrite: false, ...constraints } : {};
  const { presignedUrl } = await presignUrl(token, { pathname, operation, access: "private", ...options });
  return presignedUrl;
}

module.exports = {
  connected,
  all: async () => (await read()).items,
  find: async id => (await read()).items.find(item => item.id === id),
  add: item => change(items => [item, ...items]),
  remove: id => change(items => items.filter(item => item.id !== id)),
  uploadUrl: (name, size, type) => signedUrl("uploads/" + name, "put", {
    maximumSizeInBytes: size, allowedContentTypes: [type]
  }),
  downloadUrl: name => signedUrl("uploads/" + name, "get"),
  deleteFile: name => del("uploads/" + name),
  async fileInfo(name) {
    const file = await get("uploads/" + name, { ...readOptions, headers: { Range: "bytes=0-1023" } });
    if (!file) return null;
    const size = Number(file.headers.get("content-range")?.split("/")[1] || file.blob.size);
    const reader = file.stream.getReader();
    let header = Buffer.alloc(0);
    try {
      while (header.length < 1024) {
        const { done, value } = await reader.read();
        if (done) break;
        header = Buffer.concat([header, value.subarray(0, 1024 - header.length)]);
      }
    } finally {
      await reader.cancel();
    }
    return { header, size };
  },
  async createSession(sid, expires) {
    await put(sessionPath(sid), String(expires), { access: "private", addRandomSuffix: false, ttlDays: 1 });
  },
  async isSessionActive(sid) {
    if (!sid || !connected) return false;
    const result = await get(sessionPath(sid), readOptions);
    return Boolean(result && Number(await new Response(result.stream).text()) > Date.now());
  },
  async endSession(sid) {
    if (sid && connected) await del(sessionPath(sid));
  }
};
