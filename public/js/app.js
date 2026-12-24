const $ = s => document.querySelector(s);
const view = $("#view");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};
const subjectOf = name => SUBJECTS.find(s => s.name === name) || { color: "#47545c", phase: "" };
let items = [];
const storedList = key => {
  const list = store.get(key, []);
  return Array.isArray(list) ? list : [];
};
const saved = new Set(storedList("saved"));
let recent = storedList("recent");
let uploadLimits;

async function load() {
  try { items = (await API.all()).sort((a, b) => b.added - a.added); }
  catch { toast("Cannot reach the server. Start it with npm start."); }
}
function toast(msg) {
  $("#toastMsg").textContent = msg;
  bootstrap.Toast.getOrCreateInstance($("#toast")).show();
}

/* Reusable pieces */
const card = it => {
  const t = TYPES[it.type], c = subjectOf(it.subject).color, on = saved.has(it.id);
  return `<article class="item">
    <button class="cover ${it.type}" style="--c:${c}" data-open="${esc(it.id)}" aria-label="Open ${esc(it.title)}">
      <strong>${esc(it.title)}</strong><i class="bi ${t.icon}"></i>
    </button>
    <div class="meta">
      <p><b>${esc(it.subject)}</b>${t.label}</p>
      <button class="save-btn" data-save="${esc(it.id)}" aria-pressed="${on}" aria-label="${on ? "Remove from saved" : "Save"}"><i class="bi bi-bookmark${on ? "-fill" : ""}"></i></button>
    </div></article>`;
};
const row = it => `<button class="row-item" data-open="${esc(it.id)}">
  <span class="dot" style="--c:${subjectOf(it.subject).color}"><i class="bi ${TYPES[it.type].icon}"></i></span>
  <span><b>${esc(it.title)}</b><small>${esc(it.author)}</small></span><i class="bi bi-chevron-right"></i></button>`;
const empty = (title, text, link, label) => `<div class="empty"><i class="bi bi-inbox"></i><h2 class="h5 mt-2">${title}</h2><p class="text-secondary">${text}</p><a class="btn btn-primary" href="${link}">${label}</a></div>`;
const options = (list, sel) => list.map(([v, l]) => `<option value="${esc(v)}" ${v === sel ? "selected" : ""}>${esc(l)}</option>`).join("");

/* Pages */
function recentRows() {
  const opened = recent.map(id => items.find(i => i.id === id)).filter(Boolean).slice(0, 4);
  return opened.map(row).join("") || '<p class="text-secondary mb-0">Items you open will appear here.</p>';
}

function home(params) {
  const course = courseOf(params), shelf = inCourse(course);
  view.innerHTML = `
  <section class="hero">
    <h1>What are you studying today?</h1>
    <p>Books, lecture notes, videos and question banks for medical and dental students.</p>
    <div class="hero-actions"><a class="btn btn-light" href="#/library">Browse library</a><a class="btn btn-outline-light" href="#/saved">Open saved</a></div>
    <div class="hero-stats">${Object.entries(TYPES).map(([k, t]) => { const n = items.filter(i => i.type === k).length;
      return `<a class="stat" href="#/library?type=${k}"><b data-count="${n}">${n}</b>${t.label}s</a>`; }).join("")}</div>
    <span class="pulse" aria-hidden="true"><i class="bi bi-heart-pulse-fill"></i></span>
    <i class="bi bi-journal-medical float" style="right:19%;top:12%;animation-delay:-3s" aria-hidden="true"></i>
    <i class="bi bi-capsule float" style="right:30%;top:16%" aria-hidden="true"></i>
    <i class="bi bi-virus float" style="right:5%;top:10%;animation-delay:-2s" aria-hidden="true"></i>
    <i class="bi bi-lungs float" style="right:28%;bottom:24%;animation-delay:-4s" aria-hidden="true"></i>
    <svg class="ecg" viewBox="0 0 600 120" preserveAspectRatio="none" aria-hidden="true"><path d="M0 70H140l14-12 14 12h30l12 14 18-72 20 92 16-34h40l18-20 22 20H600"/></svg>
  </section>
  <section class="shelf-wrap">
    <div class="page-head mb-0"><div><h2>Subject shelf</h2>
    <p class="text-secondary mb-0">Pull a subject off the shelf to see its resources.</p></div>${courseTabs(course, "#/home")}</div>
    <div class="shelf">${shelf.map((s, i) => `
      <a class="spine" style="--c:${s.color};height:${[232,212,196,224][i % 4]}px" href="#/library?subject=${encodeURIComponent(s.name)}"
         aria-label="${esc(s.name)}, ${items.filter(x => x.subject === s.name).length} resources">
        <span>${esc(s.name)}</span><small>${items.filter(x => x.subject === s.name).length}</small></a>`).join("")}
    </div>
  </section>
  <div class="section-title"><h2>Recently added</h2><a href="#/library">View all</a></div>
  <div class="grid">${items.slice(0, 5).map(card).join("") || "<p>No resources yet.</p>"}</div>
  <div class="columns" style="grid-template-columns:1fr">
    <section class="panel"><div class="section-title"><h2>Continue reading</h2></div>
      <div id="recentItems">${recentRows()}</div></section>
  </div>`;
}

function library(params) {
  const f = { q: "", type: "", subject: "", phase: "", sort: "new", ...Object.fromEntries(params) };
  const phases = [...new Set(SUBJECTS.map(s => s.phase))];
  view.innerHTML = `
  <div class="page-head"><div><h1>${f.type && TYPES[f.type] ? TYPES[f.type].label + "s" : "All resources"}</h1><span class="text-secondary" id="count" aria-live="polite"></span></div></div>
  <div class="filters">
    <select class="form-select" data-f="type" aria-label="Type">${options([["", "All types"], ...Object.entries(TYPES).map(([k, t]) => [k, t.label])], f.type)}</select>
    <select class="form-select" data-f="phase" aria-label="Phase">${options([["", "All phases"], ...phases.map(p => [p, p])], f.phase)}</select>
    <select class="form-select" data-f="subject" aria-label="Subject">${options([["", "All subjects"], ...SUBJECTS.map(s => [s.name, s.name])], f.subject)}</select>
    <select class="form-select" data-f="sort" aria-label="Sort">${options([["new", "Newest first"], ["az", "Title A to Z"]], f.sort)}</select>
  </div><div id="results"></div>`;
  const q = f.q.toLowerCase();
  const list = items.filter(i =>
    (!f.type || i.type === f.type) && (!f.subject || i.subject === f.subject) &&
    (!f.phase || subjectOf(i.subject).phase === f.phase) &&
    (!q || `${i.title} ${i.author} ${i.subject}`.toLowerCase().includes(q)));
  if (f.sort === "az") list.sort((a, b) => a.title.localeCompare(b.title));
  $("#count").textContent = `${list.length} found${f.q ? ` for "${f.q}"` : ""}`;
  $("#results").innerHTML = list.length ? `<div class="grid">${list.map(card).join("")}</div>`
    : empty("Nothing matches", "Clear the filters or try a different word.", "#/library", "Clear filters");
  view.querySelectorAll("[data-f]").forEach(el => el.onchange = () => {
    f[el.dataset.f] = el.value;
    location.hash = "#/library?" + new URLSearchParams(Object.entries(f).filter(([, v]) => v));
  });
}

/* Subject-wise books, grouped by course */
const isDental = s => s.phase === "Dental";
const courseTabs = (course, base) => `<div class="tabs">${["Medical", "Dental"].map(c =>
  `<a href="${base}?course=${c}" class="${c === course ? "active" : ""}" ${c === course ? 'aria-current="page"' : ""}>${c}</a>`).join("")}</div>`;
const courseOf = params => params.get("course") === "Dental" ? "Dental" : "Medical";
const inCourse = course => SUBJECTS.filter(s => isDental(s) === (course === "Dental"));

function subjects(params) {
  const course = courseOf(params), list = inCourse(course);
  view.innerHTML = `
  <div class="page-head"><div><h1>Books by subject</h1><span class="text-secondary">Choose a course, then a subject.</span></div>${courseTabs(course, "#/subjects")}</div>
  <nav class="chips" aria-label="Jump to subject">${list.map((s, i) => `<a href="#/library?type=book&subject=${encodeURIComponent(s.name)}" data-jump="sub${i}" style="--c:${s.color}"><i></i>${esc(s.name)}</a>`).join("")}</nav>
  ${list.map((s, i) => {
    const books = items.filter(x => x.type === "book" && x.subject === s.name);
    return `<section class="subject-block" id="sub${i}" style="--c:${s.color}">
      <div class="section-title"><h2>${esc(s.name)}</h2><a href="#/library?subject=${encodeURIComponent(s.name)}">All resources</a></div>
      ${books.length ? `<div class="grid">${books.map(card).join("")}</div>` : '<p class="text-secondary">No books yet. <a class="admin-only" href="#/upload">Upload one</a></p>'}
    </section>`;
  }).join("")}`;
}

function savedPage() {
  const list = items.filter(i => saved.has(i.id));
  view.innerHTML = `<div class="page-head"><h1>Saved</h1></div>` + (list.length
    ? `<div class="grid">${list.map(card).join("")}</div>`
    : empty("Nothing saved yet", "Tap the bookmark under any resource to keep it here.", "#/library", "Browse the library"));
}

function upload() {
  const { maxFileMB, compressOverMB, pdfCompression } = uploadLimits;
  const compressed = pdfCompression ? "Files" : "Videos and images";
  const compressionNote = compressOverMB == null ? "Original quality is preserved." : `${compressed} over ${compressOverMB} MB are compressed automatically.`;
  view.innerHTML = `
  <div class="page-head"><div><h1>Upload a resource</h1><span class="text-secondary">PDF, video or image, or paste a YouTube / Drive link.</span></div></div>
  <form id="upForm" class="row g-4" style="max-width:940px">
    <div class="col-lg-5">
      <label class="drop" id="drop">
        <i class="bi bi-cloud-arrow-up"></i><p class="fw-semibold mb-1" id="fileName">Drop a file here or click to choose</p>
        <small class="text-secondary">PDF, MP4, WebM, JPG or PNG, up to ${maxFileMB} MB. ${compressionNote}</small>
        <input type="file" id="file" class="visually-hidden" accept=".pdf,.mp4,.webm,.jpg,.jpeg,.png">
      </label>
      <label class="form-label mt-3" for="link">Or a link</label>
      <input class="form-control" id="link" type="url" placeholder="https://">
    </div>
    <div class="col-lg-7"><div class="panel row g-3 m-0">
      <div class="col-12"><label class="form-label" for="title">Title</label><input class="form-control" id="title" required maxlength="120"></div>
      <div class="col-sm-6"><label class="form-label" for="type">Type</label><select class="form-select" id="type">${options(Object.entries(TYPES).map(([k, t]) => [k, t.label]))}</select></div>
      <div class="col-sm-6"><label class="form-label" for="subject">Subject</label><select class="form-select" id="subject">${options(SUBJECTS.map(s => [s.name, s.name]))}</select></div>
      <div class="col-12"><label class="form-label" for="author">Author or department</label><input class="form-control" id="author" required maxlength="80"></div>
      <div class="col-12"><div class="progress mb-3" id="bar" role="progressbar" aria-label="Upload progress" hidden><div class="progress-bar" style="width:0"></div></div>
        <button class="btn btn-primary px-4" id="upBtn">Upload resource</button></div>
    </div></div>
  </form>`;
  let file = null, suggestedTitle = "", autoVideo = false;
  const drop = $("#drop"), title = $("#title"), type = $("#type");
  const prompt = $("#fileName").textContent;
  type.onchange = () => { autoVideo = false; };
  const pick = f => {
    file = null;
    $("#file").value = "";
    $("#fileName").textContent = prompt;
    if (title.value === suggestedTitle) title.value = "";
    if (autoVideo) type.value = "book";
    autoVideo = false;
    if (!f) return;
    if (!/\.(pdf|mp4|webm|jpe?g|png)$/i.test(f.name)) return toast("Choose a PDF, MP4, WebM, JPG or PNG file.");
    if (!f.size) return toast("The file is empty.");
    if (f.size > maxFileMB * 1048576) return toast(`That file is over ${maxFileMB} MB.`);
    file = f;
    $("#fileName").textContent = `${f.name} (${(f.size / 1048576).toFixed(1)} MB)`;
    suggestedTitle = f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").slice(0, 120);
    if (!title.value) title.value = suggestedTitle;
    if (/\.(mp4|webm)$/i.test(f.name) && type.value === "book") {
      type.value = "video";
      autoVideo = true;
    }
  };
  $("#file").onchange = e => pick(e.target.files[0]);
  drop.ondragover = e => { e.preventDefault(); drop.classList.add("over"); };
  drop.ondragleave = () => drop.classList.remove("over");
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove("over"); pick(e.dataTransfer.files[0]); };
  $("#upForm").onsubmit = async e => {
    e.preventDefault();
    const link = $("#link").value.trim();
    if (!title.value.trim() || !$("#author").value.trim()) return toast("Title and author are required.");
    if (!file && !link) return toast("Add a file or a link first.");
    if (link.length > 500) return toast("The link must be 500 characters or less.");
    if (link && !/^https?:\/\//i.test(link)) return toast("The link must start with http:// or https://");
    const form = new FormData();
    ["title", "type", "subject", "author"].forEach(k => form.append(k, $("#" + k).value.trim()));
    form.append("link", link);
    if (file) form.append("file", file);
    const btn = $("#upBtn"), bar = $("#bar");
    btn.disabled = true;
    bar.hidden = false;
    try {
      const added = await API.add(form, p => { bar.firstElementChild.style.width = p + "%"; bar.firstElementChild.textContent = p + "%"; }, uploadLimits.directUpload);
      await load();
      if (!btn.isConnected) return;
      const current = items.find(i => i.id === added.id) || added;
      toast(current.compression === "pending" ? "Uploaded. Compressing in the background." : "Resource uploaded");
      location.hash = "#/manage";
    } catch (err) {
      btn.disabled = false;
      bar.hidden = true;
      fail(err);
    }
  };
}

const mb = n => (n / 1048576).toFixed(1) + " MB";
function sizeCell(i) {
  if (!i.size) return "";
  if (i.compression === "pending") return `${mb(i.size)}<small class="d-block text-secondary"><span class="spinner-border spinner-border-sm"></span> Compressing</small>`;
  if (i.compression === "done") return `${mb(i.size)}<small class="d-block text-secondary">was ${mb(i.originalSize)}</small>`;
  return mb(i.size) + (i.note ? `<small class="d-block text-secondary">${esc(i.note)}</small>` : "");
}
let poll;
function watchCompression() {
  clearTimeout(poll);
  if (!items.some(i => i.compression === "pending")) return;
  poll = setTimeout(async () => {
    await load();
    if (location.hash === "#/manage" && isAdmin()) { const y = scrollY; manage(); scrollTo(0, y); }
    else watchCompression();
  }, 4000);
}

function manage() {
  watchCompression();
  view.innerHTML = `<div class="page-head"><h1>Manage files</h1><a class="btn btn-primary" href="#/upload"><i class="bi bi-plus-lg"></i> Add resource</a></div>` +
  (items.length ? `<div class="panel table-responsive"><table class="table mb-0">
    <thead><tr><th>Title</th><th>Type</th><th>Subject</th><th>Size</th><th>Added</th><th><span class="visually-hidden">Actions</span></th></tr></thead>
    <tbody>${items.map(i => `<tr><td class="fw-semibold">${esc(i.title)}</td><td>${TYPES[i.type].label}</td><td>${esc(i.subject)}</td><td class="text-nowrap">${sizeCell(i)}</td>
      <td class="text-nowrap">${new Date(i.added).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</td>
      <td class="text-end text-nowrap"><button class="icon-btn" data-open="${esc(i.id)}" aria-label="Open"><i class="bi bi-eye"></i></button>
      <button class="icon-btn text-danger" data-del="${esc(i.id)}" aria-label="Delete"><i class="bi bi-trash"></i></button></td></tr>`).join("")}
    </tbody></table></div>` : empty("No files yet", "Upload your first book, note or video.", "#/upload", "Upload resource"));
}

/* Viewer */
function embedUrl(link) {
  try {
    const u = new URL(link);
    if (!/^https?:$/.test(u.protocol)) return null;
    const host = u.hostname.replace(/^www\./, "");
    const yt = host === "youtu.be" ? u.pathname.slice(1)
      : host === "youtube.com" ? (u.searchParams.get("v") || u.pathname.split("/").pop()) : null;
    if (yt && /^[\w-]{11}$/.test(yt)) return "https://www.youtube-nocookie.com/embed/" + yt;
    const drive = host === "drive.google.com" && u.pathname.match(/\/file\/d\/([\w-]+)/);
    if (drive) return `https://drive.google.com/file/d/${drive[1]}/preview`;
    return null;
  } catch { return null; }
}
function openItem(id) {
  const it = items.find(i => i.id === id);
  if (!it) return;
  recent = [id, ...recent.filter(x => x !== id)].slice(0, 8);
  store.set("recent", recent);
  let body = `<div class="empty"><i class="bi bi-file-earmark"></i><p class="mt-2">This sample has no file. Upload a resource to read it here.</p></div>`, foot = "";
  if (it.fileUrl) {
    const src = esc(it.fileUrl);
    body = /\.(mp4|webm)$/i.test(it.fileUrl) ? `<video src="${src}" controls></video>`
      : /\.(jpe?g|png)$/i.test(it.fileUrl) ? `<img src="${src}" alt="${esc(it.title)}">`
      : `<iframe src="${src}" title="${esc(it.title)}"></iframe>`;
    foot = `<a class="btn btn-primary" href="${src}" download="${esc(it.fileName)}"><i class="bi bi-download"></i> Download</a>`;
  }
  if (it.link && /^https?:\/\//i.test(it.link)) {
    if (!it.fileUrl) {
      const src = embedUrl(it.link);
      body = src ? `<iframe src="${esc(src)}" title="${esc(it.title)}" allow="fullscreen" allowfullscreen></iframe>`
        : `<div class="empty"><i class="bi bi-link-45deg"></i><p class="mt-2">This resource opens on another website.</p></div>`;
    }
    foot += `<a class="btn btn-primary" href="${esc(it.link)}" target="_blank" rel="noopener noreferrer">Open in new tab</a>`;
  }
  $("#viewerTitle").textContent = it.title;
  $("#viewerBody").innerHTML = body;
  $("#viewerFoot").innerHTML = `<span class="me-auto text-secondary">${esc(it.subject)}, ${esc(it.author)}</span>${foot}`;
  bootstrap.Modal.getOrCreateInstance($("#viewer")).show();
}
$("#viewer").addEventListener("hidden.bs.modal", () => {
  $("#viewerBody").innerHTML = "";
  $("#viewerFoot").innerHTML = "";
  const list = $("#recentItems");
  if (list) list.innerHTML = recentRows();
});

/* Roles: students enter directly; admin rights come from the server */
const session = {
  role: null,
  set(r) { this.role = r; try { r ? sessionStorage.setItem("role", r) : sessionStorage.removeItem("role"); } catch {} }
};
async function restoreSession() {
  let stored = null, admin = false;
  try { stored = sessionStorage.getItem("role"); } catch {}
  try {
    const me = await API.me();
    admin = me.admin;
    uploadLimits = me.uploadLimits;
  } catch {}
  session.set(admin ? "admin" : stored === "student" ? "student" : null);
}
function fail(err) {
  if (err.status === 401) { session.set(null); route(); }
  toast(err.message);
}
const isAdmin = () => session.role === "admin";
function showStep(admin) {
  $("#roleStep").hidden = admin;
  $("#loginForm").hidden = !admin;
  $("#loginForm").reset();
  $("#loginError").textContent = "";
}
function enter(role) {
  session.set(role);
  if (!location.hash || /^#\/login(?:\?|$)/.test(location.hash)) history.replaceState(null, "", "#/home");
  route();
}

/* Router and events */
function route() {
  const [path, query] = (location.hash.slice(2) || "home").split("?");
  const params = new URLSearchParams(query);
  if (path === "login" && session.role) return location.replace("#/home");
  const adminPage = path === "upload" || path === "manage";
  const locked = !session.role || (adminPage && !isAdmin());
  const gateWasHidden = $("#login").hidden;
  $("#login").hidden = !locked;
  document.querySelectorAll(".shell, #sidebar, .bottom-nav").forEach(el => el.inert = locked);
  if (locked && gateWasHidden) showStep(adminPage);
  document.body.classList.toggle("is-admin", isAdmin());
  $("#avatar").textContent = isAdmin() ? "AD" : "ST";
  $("#avatar").title = isAdmin() ? "Admin" : "Student";
  const pages = { home, subjects, library, saved: savedPage, upload, manage };
  const page = Object.hasOwn(pages, path) && !(locked && adminPage) ? pages[path] : home;
  page(params);
  const active = path === "library" ? params.get("type") || "library" : path;
  document.querySelectorAll("[data-nav]").forEach(a => a.classList.toggle("active", a.dataset.nav === active));
  $("#searchInput").value = path === "library" ? params.get("q") || "" : "";
  bootstrap.Offcanvas.getInstance($("#sidebar"))?.hide();
  bootstrap.Modal.getInstance($("#viewer"))?.hide();
  window.scrollTo(0, 0);
}

document.addEventListener("click", async e => {
  if (e.target.closest("#sidebar [data-nav]")) bootstrap.Offcanvas.getInstance($("#sidebar"))?.hide();
  const jump = e.target.closest("[data-jump]");
  if (jump) { e.preventDefault(); document.getElementById(jump.dataset.jump).scrollIntoView({ behavior: "smooth" }); return; }
  const open = e.target.closest("[data-open]"), save = e.target.closest("[data-save]"), del = e.target.closest("[data-del]");
  if (open) openItem(open.dataset.open);
  if (save) {
    const id = save.dataset.save;
    saved.has(id) ? saved.delete(id) : saved.add(id);
    store.set("saved", [...saved]);
    toast(saved.has(id) ? "Saved" : "Removed from saved");
    const y = scrollY; route(); scrollTo(0, y);
  }
  if (del && isAdmin() && confirm("Delete this resource? This cannot be undone.")) {
    const id = del.dataset.del;
    try {
      await API.remove(id);
      await load(); route(); toast("Resource deleted");
    } catch (err) { fail(err); }
  }
});
$("#searchForm").onsubmit = e => {
  e.preventDefault();
  location.hash = "#/library?q=" + encodeURIComponent($("#searchInput").value.trim());
};
$("#signOut").onclick = async e => {
  const button = e.currentTarget;
  button.disabled = true;
  try {
    if (isAdmin()) await API.logout();
    session.set(null);
    history.replaceState(null, "", "#/login");
    route();
  } catch {
    toast("Sign out failed. You are still signed in. Check your connection and try again.");
  } finally {
    button.disabled = false;
  }
};
$("#asStudent").onclick = () => enter("student");
$("#asAdmin").onclick = () => { showStep(true); $("#email").focus(); };
$("#backBtn").onclick = () => {
  showStep(false);
  if (/^#\/(upload|manage)/.test(location.hash)) location.hash = "#/home";
};
$("#loginForm").onsubmit = async e => {
  e.preventDefault();
  try {
    const me = await API.login($("#email").value, $("#pass").value);
    uploadLimits = me.uploadLimits;
    $("#loginForm").reset();
    enter("admin");
  } catch (err) {
    $("#loginError").textContent = err.status ? err.message : "Cannot reach the server.";
  }
};

function setTheme(t) {
  document.documentElement.dataset.bsTheme = t;
  $("#themeBtn i").className = "bi bi-" + (t === "dark" ? "sun" : "moon");
  store.set("theme", t);
}
$("#themeBtn").onclick = () => setTheme(document.documentElement.dataset.bsTheme === "dark" ? "light" : "dark");

document.querySelectorAll("[data-college]").forEach(el => el.textContent = COLLEGE);
setTheme(store.get("theme", "light"));
function setColor(c) {
  document.documentElement.dataset.theme = c;
  document.querySelectorAll("[data-color]").forEach(b => b.classList.toggle("active", b.dataset.color === c));
  store.set("color", c);
}
document.querySelectorAll("[data-color]").forEach(b => b.onclick = () => setColor(b.dataset.color));
setColor(store.get("color", "sapphire"));
addEventListener("hashchange", route);
Promise.all([load(), restoreSession()]).then(route);
