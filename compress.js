// Compresses large uploads in the background, one file at a time.
// Video: ffmpeg (installed by npm). Images: sharp (installed by npm). PDF: Ghostscript (install separately).
const { spawn, spawnSync } = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const config = require("./settings");
const store = require("./store");

const TMP = path.join(store.UPLOADS, "..", "tmp");

function findGhostscript() {
  const local = process.platform === "win32" && path.join(__dirname, ".tools", "ghostscript", "bin", "gswin64c.exe");
  const names = [process.env.GS_PATH, config.GS_PATH, local, "gs", "gswin64c", "gswin32c"];
  const root = path.join(process.env.ProgramFiles || "C:\\Program Files", "gs"); // Windows default
  try { for (const v of fs.readdirSync(root).sort().reverse()) names.push(path.join(root, v, "bin", "gswin64c.exe")); } catch {}
  return names.filter(Boolean).find(n => spawnSync(n, ["--version"], { windowsHide: true }).status === 0);
}
const GS = findGhostscript();
let FFMPEG; try { FFMPEG = require("ffmpeg-static"); } catch {}

let current = null; // { id, child, cancelled }
const queue = [];

function run(cmd, args, job) {
  return new Promise((ok, fail) => {
    const child = job.child = spawn(cmd, args, { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
    let log = "";
    child.stderr.on("data", d => { log = (log + d).slice(-2000); });
    child.on("error", fail);
    child.on("close", code => code === 0 ? ok() : fail(new Error(log || `exit code ${code}`)));
  });
}

async function compress(input, output, job) {
  const ext = path.extname(input);
  if (ext === ".pdf") {
    // /ebook keeps images at about 150 dpi, which stays readable on screen
    await run(GS, ["-sDEVICE=pdfwrite", "-dPDFSETTINGS=/ebook", "-dCompatibilityLevel=1.6",
      "-dSAFER", "-dNOPAUSE", "-dBATCH", "-dQUIET", "-dPDFSTOPONERROR", `-sOutputFile=${output}`, input], job);
  } else if (ext === ".mp4" || ext === ".webm") {
    await run(FFMPEG, ["-nostdin", "-y", "-protocol_whitelist", "file", "-i", input,
      "-map", "0:v:0", "-map", "0:a:0?", "-vf", "scale=-2:'trunc(min(720,ih)/2)*2'",
      "-c:v", "libx264", "-preset", "medium", "-crf", "28", "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", output], job);
  } else {
    const image = require("sharp")(input).rotate().resize({ width: 3000, height: 3000, fit: "inside", withoutEnlargement: true });
    await (ext === ".png" ? image.png({ palette: true, quality: 80 }) : image.jpeg({ quality: 78 })).toFile(output);
  }
}

// Why a file cannot be compressed on this computer, or "" if it can
function unavailable(ext) {
  if (ext === ".pdf" && !GS) return "Ghostscript is not installed";
  if ((ext === ".mp4" || ext === ".webm") && !FFMPEG) return "ffmpeg is not installed";
  return "";
}

function work() {
  if (current || !queue.length) return;
  const job = current = { id: queue.shift() };
  job.done = compressItem(job).finally(() => {
    current = null;
    setImmediate(work);
  });
}

async function compressItem(job) {
  let output;
  try {
    const item = await store.find(job.id);
    if (!item || job.cancelled) return;
    const input = path.join(store.UPLOADS, path.basename(item.fileUrl));
    const ext = path.extname(input).toLowerCase();
    const missing = unavailable(ext);
    if (missing) return void await store.update(job.id, { compression: "skipped", note: missing });

    const outExt = ext === ".webm" ? ".mp4" : ext;
    const name = crypto.randomUUID() + outExt;
    output = path.join(TMP, name);
    await compress(input, output, job);
    if (job.cancelled) return;

    const before = fs.statSync(input).size, after = fs.statSync(output).size;
    // Keep the original unless at least 5% is saved
    if (!after || after > before * 0.95) return void await store.update(job.id, { compression: "kept", note: "Already compact" });

    const destination = path.join(store.UPLOADS, name);
    fs.renameSync(output, destination);
    output = destination;
    const saved = await store.update(job.id, {
      originalUrl: item.fileUrl, fileUrl: "/uploads/" + name,
      fileName: item.fileName.replace(/\.[^.]+$/, "") + outExt,
      size: after, compression: "done", note: ""
    });
    if (saved) {
      output = null; // The library now owns the compressed file.
      if (!config.KEEP_ORIGINAL) await fs.promises.rm(input, { force: true }).catch(console.error);
    }
  } catch (error) {
    if (!job.cancelled) {
      console.error("Compression failed:", error.message);
      await store.update(job.id, { compression: "failed", note: "Original file kept" }).catch(console.error);
    }
  } finally {
    if (output) await fs.promises.rm(output, { force: true }).catch(console.error);
  }
}

module.exports = {
  pdfAvailable: Boolean(GS),
  needed: size => size > config.COMPRESS_OVER_MB * 1024 * 1024,
  add(id) { queue.push(id); setImmediate(work); },
  async cancel(id) {
    const i = queue.indexOf(id);
    if (i >= 0) queue.splice(i, 1);
    const job = current;
    if (job?.id !== id) return;
    job.cancelled = true;
    const child = job.child;
    if (child && child.exitCode === null && child.signalCode === null) {
      child.kill("SIGKILL");
    }
    await job.done; // Also wait for Sharp, which runs in this process.
  },
  // Restart jobs that were unfinished when the server stopped
  async resume() {
    // Clean up only after the server owns the port, never during a failed second start.
    fs.mkdirSync(TMP, { recursive: true });
    for (const file of fs.readdirSync(TMP, { withFileTypes: true })) {
      if (file.isFile() && /^[a-f0-9-]{36}\.(pdf|mp4|jpe?g|png)$/.test(file.name)) {
        fs.rmSync(path.join(TMP, file.name), { force: true });
      }
    }
    for (const item of await store.all()) if (item.compression === "pending") this.add(item.id);
    if (!GS) console.warn("Ghostscript not found: large PDFs will be saved without compression.");
  }
};
