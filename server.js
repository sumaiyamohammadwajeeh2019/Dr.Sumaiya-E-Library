const express = require("express");
const multer = require("multer");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const config = require("./settings");
const hosted = process.env.VERCEL === "1";
const store = hosted ? require("./blob-store") : require("./store");
const compressor = hosted ? null : require("./compress");
const admin = hosted && process.env.MEDLIB_ADMIN ? JSON.parse(process.env.MEDLIB_ADMIN) : null;
const scrypt = require("node:util").promisify(crypto.scrypt);
const { SUBJECTS, TYPES } = require("./public/js/data.js");

const app = express();
app.disable("x-powered-by");
if (hosted || process.env.TRUST_PROXY === "1") app.set("trust proxy", 1);
app.use((req, res, next) => {
  res.set({ "X-Content-Type-Options": "nosniff", "X-Frame-Options": "SAMEORIGIN", "Referrer-Policy": "strict-origin-when-cross-origin" });
  next();
});
app.use(express.json({ limit: "10kb" }));

/* ---------- Admin sessions (shared by the hosted instances) ---------- */
const SESSION_MS = 8 * 60 * 60 * 1000;
const sessions = new Map();
const tries = new Map();

const token = req => (req.headers.cookie || "").match(/(?:^|;\s*)sid=([a-f0-9]{64})/)?.[1];
const isAdmin = req => hosted ? store.isSessionActive(token(req)) : (sessions.get(token(req)) || 0) > Date.now();
const requireAdmin = async (req, res, next) => await isAdmin(req) ? next() : res.status(401).json({ error: "Please sign in as admin." });
const same = (a, b) => {
  const hash = s => crypto.createHash("sha256").update(String(s)).digest();
  return crypto.timingSafeEqual(hash(a), hash(b));
};
const cookie = req => ({ httpOnly: true, sameSite: "strict", secure: hosted || req.secure, path: "/" });

const uploadLimits = {
  maxFileMB: config.MAX_FILE_MB,
  compressOverMB: hosted ? null : config.COMPRESS_OVER_MB,
  pdfCompression: Boolean(compressor?.pdfAvailable),
  directUpload: hosted
};
app.get("/api/me", async (req, res) => res.set("Cache-Control", "no-store").json({ admin: await isAdmin(req), uploadLimits }));

app.post("/api/login", async (req, res) => {
  if ((!admin && (!config.ADMIN_EMAIL || !config.ADMIN_PASSWORD)) || (hosted && !store.connected)) {
    return res.status(503).json({ error: "Admin sign-in has not been configured." });
  }
  const now = Date.now();
  let t = tries.get(req.ip);
  if (!t || t.until < now) t = { count: 0, until: now + 15 * 60 * 1000 };
  if (t.count >= 10) return res.status(429).json({ error: "Too many attempts. Wait 15 minutes." });

  const { email = "", password = "" } = req.body || {};
  const emailOk = typeof email === "string" && same(email.trim().toLowerCase(), (admin?.email || config.ADMIN_EMAIL).toLowerCase());
  const passOk = typeof password === "string" && (admin
    ? same((await scrypt(password, admin.salt, 32)).toString("hex"), admin.hash)
    : same(password, config.ADMIN_PASSWORD));
  if (!emailOk || !passOk) {
    t.count++;
    tries.set(req.ip, t);
    return res.status(401).json({ error: "Wrong email or password. Try again." });
  }
  tries.delete(req.ip);
  const sid = crypto.randomBytes(32).toString("hex");
  if (hosted) await store.createSession(sid, now + SESSION_MS);
  else sessions.set(sid, now + SESSION_MS);
  res.cookie("sid", sid, { ...cookie(req), maxAge: SESSION_MS }).json({ admin: true, uploadLimits });
});

app.post("/api/logout", async (req, res) => {
  if (hosted) await store.endSession(token(req));
  else sessions.delete(token(req));
  res.clearCookie("sid", cookie(req)).json({ admin: false });
});

/* ---------- Library ---------- */
// Check the file header as well as the extension without loading large uploads into memory.
const jpeg = bytes => bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
const formats = {
  ".pdf": bytes => bytes.includes("%PDF-"),
  ".jpg": jpeg,
  ".jpeg": jpeg,
  ".png": bytes => bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")),
  ".mp4": bytes => ["ftyp", "moov", "mdat", "free", "wide"].includes(bytes.toString("latin1", 4, 8)),
  ".webm": bytes => bytes.subarray(0, 4).equals(Buffer.from("1a45dfa3", "hex")) && bytes.includes("webm")
};
async function matchesFormat(file) {
  const handle = await fs.promises.open(file.path, "r");
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(1024));
    return formats[path.extname(file.filename)](buffer.subarray(0, bytesRead));
  } finally {
    await handle.close();
  }
}

const upload = hosted ? (req, res, next) => next() : multer({
  defParamCharset: "utf8",
  storage: multer.diskStorage({
    destination: store.UPLOADS,
    filename: (req, file, done) => done(null, crypto.randomUUID() + path.extname(file.originalname).toLowerCase())
  }),
  limits: { fileSize: config.MAX_FILE_MB * 1024 * 1024, files: 1, fields: 10 },
  fileFilter: (req, file, done) => Object.hasOwn(formats, path.extname(file.originalname).toLowerCase())
    ? done(null, true) : done(new Error("Choose a PDF, MP4, WebM, JPG or PNG file."))
}).single("file");

const mime = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".pdf": "application/pdf", ".mp4": "video/mp4", ".webm": "video/webm" };
if (hosted) app.post("/api/upload-url", requireAdmin, async (req, res) => {
  const { name, size } = req.body || {};
  const ext = typeof name === "string" ? path.extname(name).toLowerCase() : "";
  if (!Object.hasOwn(formats, ext) || !Number.isSafeInteger(size) || size <= 0 || size > config.MAX_FILE_MB * 1048576) {
    return res.status(400).json({ error: "Invalid file type or size." });
  }
  const filename = crypto.randomUUID() + ext;
  const url = await store.uploadUrl(filename, size, mime[ext]);
  res.set("Cache-Control", "no-store").json({ url, filename, contentType: mime[ext] });
});

app.get("/api/items", async (req, res) => {
  res.json((await store.all()).map(({ originalUrl, ...item }) => item));
});

app.post("/api/items", requireAdmin, upload, async (req, res, next) => {
  const discard = async () => {
    if (req.file?.path) await fs.promises.rm(req.file.path, { force: true });
  };
  try {
    const text = (v, max) => typeof v === "string" ? v.trim().slice(0, max) : "";
    const body = req.body || {};
    const { type, subject } = body;
    const title = text(body.title, 120), author = text(body.author, 80);
    const link = typeof body.link === "string" ? body.link.trim() : "";
    const fail = async error => { await discard(); res.status(400).json({ error }); };
    if (hosted && body.filename) {
      const { filename, fileName } = body;
      if (typeof filename !== "string" || !/^[a-f0-9-]{36}\.(pdf|mp4|webm|jpe?g|png)$/.test(filename) ||
          typeof fileName !== "string" || path.extname(fileName).toLowerCase() !== path.extname(filename)) {
        return fail("Invalid upload name.");
      }
      const info = await store.fileInfo(filename);
      if (!info) return fail("The uploaded file could not be found.");
      if (!info.size || info.size > config.MAX_FILE_MB * 1048576 || !formats[path.extname(filename)](info.header)) {
        await store.deleteFile(filename);
        return fail("The file contents do not match its extension or size limit.");
      }
      req.file = { filename, originalname: path.basename(fileName), size: info.size };
    }
    if (!title || !author) return fail("Title and author are required.");
    if (typeof type !== "string" || !Object.hasOwn(TYPES, type) || !SUBJECTS.some(s => s.name === subject)) return fail("Choose a valid type and subject.");
    if (!req.file && !link) return fail("Add a file or a link first.");
    if (link.length > 500) return fail("The link must be 500 characters or less.");
    if (link && (!/^https?:\/\//i.test(link) || !URL.canParse(link))) return fail("Enter a valid http:// or https:// link.");
    if (req.file && !req.file.size) return fail("The file is empty.");
    if (!hosted && req.file && !await matchesFormat(req.file)) return fail("The file contents do not match its extension.");

    const item = { id: crypto.randomUUID(), title, type, subject, author, link, added: Date.now() };
    if (req.file) {
      item.fileUrl = "/uploads/" + req.file.filename;
      item.fileName = req.file.originalname;
      item.size = item.originalSize = req.file.size;
      if (compressor?.needed(req.file.size)) item.compression = "pending";
    }
    await store.add(item);
    if (item.compression) compressor.add(item.id);
    res.status(201).json(item);
  } catch (e) { await discard(); next(e); }
});

app.delete("/api/items/:id", requireAdmin, async (req, res, next) => {
  try {
    await compressor?.cancel(req.params.id);
    const item = await store.find(req.params.id);
    if (!item) return res.status(404).json({ error: "Resource not found." });
    await store.remove(item.id);
    for (const url of [item.fileUrl, item.originalUrl]) {
      if (!url) continue;
      if (hosted) await store.deleteFile(path.basename(url));
      else await fs.promises.rm(path.join(store.UPLOADS, path.basename(url)), { force: true });
    }
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// Only serve library files. A tab opened before compression may still have the old URL.
app.get("/uploads/:filename", async (req, res) => {
  const url = "/uploads/" + req.params.filename;
  const item = (await store.all()).find(i => i.fileUrl === url || i.originalUrl === url);
  if (!item) return res.sendStatus(404);
  if (item.fileUrl !== url) return res.redirect(307, item.fileUrl);
  if (hosted) return res.set("Cache-Control", "no-store").redirect(307, await store.downloadUrl(req.params.filename));
  res.sendFile(path.basename(item.fileUrl), { root: store.UPLOADS });
});

// Vercel serves the built public directory directly, including fonts and scripts.
if (!hosted) {
  const vendor = (url, entry) => app.use("/vendor/" + url, express.static(path.dirname(require.resolve(entry))));
  vendor("bootstrap/css", "bootstrap/dist/css/bootstrap.min.css");
  vendor("bootstrap/js", "bootstrap/dist/js/bootstrap.bundle.min.js");
  vendor("icons", "bootstrap-icons/font/bootstrap-icons.min.css");
  vendor("bricolage", "@fontsource-variable/bricolage-grotesque");
  vendor("figtree", "@fontsource-variable/figtree");
  app.get("/favicon.svg", (req, res) => res.sendFile(require.resolve("bootstrap-icons/icons/heart-pulse-fill.svg")));
  app.use(express.static(path.join(__dirname, "public")));
}

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err.code === "LIMIT_FILE_SIZE") return res.status(413).json({ error: `That file is over ${config.MAX_FILE_MB} MB.` });
  if (err.message?.startsWith("Choose a")) return res.status(400).json({ error: err.message });
  if (err instanceof multer.MulterError) return res.status(400).json({ error: "Invalid upload. Send one file in the \"file\" field." });
  if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: "The request could not be read." });
  console.error(err);
  res.status(500).json({ error: "Something went wrong on the server." });
});

setInterval(() => {
  const now = Date.now();
  for (const [id, until] of sessions) if (until < now) sessions.delete(id);
  for (const [ip, t] of tries) if (t.until < now) tries.delete(ip);
}, 60 * 60 * 1000).unref();

function start(port = config.PORT, host) {
  const server = app.listen(port, host, error => {
    if (error) {
      console.error(error.code === "EADDRINUSE" ? `Port ${port} is already in use. Close the other program or set PORT.` : error.message);
      process.exit(1);
    }
    console.log(`E-library running at http://localhost:${server.address().port}`);
    compressor.resume().catch(console.error); // only after the port is ours
  });
  server.requestTimeout = 60 * 60 * 1000; // allow slow, large uploads
  return server;
}

if (!hosted && require.main === module) start();
module.exports = hosted ? app : start;
