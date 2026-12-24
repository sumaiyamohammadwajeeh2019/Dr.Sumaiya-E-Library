const express = require("express");
const multer = require("multer");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const config = require("./settings");
const store = require("./store");
const compressor = require("./compress");
const { SUBJECTS, TYPES } = require("./public/js/data.js");

const app = express();
app.disable("x-powered-by");
if (process.env.TRUST_PROXY === "1") app.set("trust proxy", 1);
app.use((req, res, next) => {
  res.set({ "X-Content-Type-Options": "nosniff", "X-Frame-Options": "SAMEORIGIN", "Referrer-Policy": "strict-origin-when-cross-origin" });
  next();
});
app.use(express.json({ limit: "10kb" }));

/* ---------- Admin sessions (kept in memory, so a restart signs the admin out) ---------- */
const SESSION_MS = 8 * 60 * 60 * 1000;
const sessions = new Map();
const tries = new Map();

const token = req => (req.headers.cookie || "").match(/(?:^|;\s*)sid=([a-f0-9]{64})/)?.[1];
const isAdmin = req => (sessions.get(token(req)) || 0) > Date.now();
const requireAdmin = (req, res, next) => isAdmin(req) ? next() : res.status(401).json({ error: "Please sign in as admin." });
const same = (a, b) => {
  const hash = s => crypto.createHash("sha256").update(String(s)).digest();
  return crypto.timingSafeEqual(hash(a), hash(b));
};
const cookie = req => ({ httpOnly: true, sameSite: "strict", secure: req.secure, path: "/" });

const uploadLimits = {
  maxFileMB: config.MAX_FILE_MB,
  compressOverMB: config.COMPRESS_OVER_MB,
  pdfCompression: compressor.pdfAvailable
};
app.get("/api/me", (req, res) => res.set("Cache-Control", "no-store").json({ admin: isAdmin(req), uploadLimits }));

app.post("/api/login", (req, res) => {
  if (!config.ADMIN_EMAIL || !config.ADMIN_PASSWORD) {
    return res.status(503).json({ error: "Admin sign-in has not been configured." });
  }
  const now = Date.now();
  let t = tries.get(req.ip);
  if (!t || t.until < now) t = { count: 0, until: now + 15 * 60 * 1000 };
  if (t.count >= 10) return res.status(429).json({ error: "Too many attempts. Wait 15 minutes." });

  const { email = "", password = "" } = req.body || {};
  const emailOk = typeof email === "string" && same(email.trim().toLowerCase(), config.ADMIN_EMAIL.toLowerCase());
  const passOk = typeof password === "string" && same(password, config.ADMIN_PASSWORD);
  if (!emailOk || !passOk) {
    t.count++;
    tries.set(req.ip, t);
    return res.status(401).json({ error: "Wrong email or password. Try again." });
  }
  tries.delete(req.ip);
  const sid = crypto.randomBytes(32).toString("hex");
  sessions.set(sid, now + SESSION_MS);
  res.cookie("sid", sid, { ...cookie(req), maxAge: SESSION_MS }).json({ admin: true, uploadLimits });
});

app.post("/api/logout", (req, res) => {
  sessions.delete(token(req));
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

const upload = multer({
  defParamCharset: "utf8",
  storage: multer.diskStorage({
    destination: store.UPLOADS,
    filename: (req, file, done) => done(null, crypto.randomUUID() + path.extname(file.originalname).toLowerCase())
  }),
  limits: { fileSize: config.MAX_FILE_MB * 1024 * 1024, files: 1, fields: 10 },
  fileFilter: (req, file, done) => Object.hasOwn(formats, path.extname(file.originalname).toLowerCase())
    ? done(null, true) : done(new Error("Choose a PDF, MP4, WebM, JPG or PNG file."))
});

app.get("/api/items", async (req, res) => {
  res.json((await store.all()).map(({ originalUrl, ...item }) => item));
});

app.post("/api/items", requireAdmin, upload.single("file"), async (req, res, next) => {
  const discard = async () => {
    if (req.file) await fs.promises.rm(req.file.path, { force: true });
  };
  try {
    const text = (v, max) => typeof v === "string" ? v.trim().slice(0, max) : "";
    const body = req.body || {};
    const { type, subject } = body;
    const title = text(body.title, 120), author = text(body.author, 80);
    const link = typeof body.link === "string" ? body.link.trim() : "";
    const fail = async error => { await discard(); res.status(400).json({ error }); };
    if (!title || !author) return fail("Title and author are required.");
    if (typeof type !== "string" || !Object.hasOwn(TYPES, type) || !SUBJECTS.some(s => s.name === subject)) return fail("Choose a valid type and subject.");
    if (!req.file && !link) return fail("Add a file or a link first.");
    if (link.length > 500) return fail("The link must be 500 characters or less.");
    if (link && (!/^https?:\/\//i.test(link) || !URL.canParse(link))) return fail("Enter a valid http:// or https:// link.");
    if (req.file && !req.file.size) return fail("The file is empty.");
    if (req.file && !await matchesFormat(req.file)) return fail("The file contents do not match its extension.");

    const item = { id: crypto.randomUUID(), title, type, subject, author, link, added: Date.now() };
    if (req.file) {
      item.fileUrl = "/uploads/" + req.file.filename;
      item.fileName = req.file.originalname;
      item.size = item.originalSize = req.file.size;
      if (compressor.needed(req.file.size)) item.compression = "pending";
    }
    await store.add(item);
    if (item.compression) compressor.add(item.id);
    res.status(201).json(item);
  } catch (e) { await discard(); next(e); }
});

app.delete("/api/items/:id", requireAdmin, async (req, res, next) => {
  try {
    await compressor.cancel(req.params.id);
    const item = await store.find(req.params.id);
    if (!item) return res.status(404).json({ error: "Resource not found." });
    await store.remove(item.id);
    for (const url of [item.fileUrl, item.originalUrl]) {
      if (url) await fs.promises.rm(path.join(store.UPLOADS, path.basename(url)), { force: true });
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
  res.sendFile(path.basename(item.fileUrl), { root: store.UPLOADS });
});

// Keep the library usable on a local network without a connection to a CDN.
const vendor = (url, entry) => app.use("/vendor/" + url, express.static(path.dirname(require.resolve(entry))));
vendor("bootstrap/css", "bootstrap/dist/css/bootstrap.min.css");
vendor("bootstrap/js", "bootstrap/dist/js/bootstrap.bundle.min.js");
vendor("icons", "bootstrap-icons/font/bootstrap-icons.min.css");
vendor("bricolage", "@fontsource-variable/bricolage-grotesque");
vendor("figtree", "@fontsource-variable/figtree");
app.get("/favicon.svg", (req, res) => res.sendFile(require.resolve("bootstrap-icons/icons/heart-pulse-fill.svg")));
app.use(express.static(path.join(__dirname, "public")));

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

if (require.main === module) start();
module.exports = start;
