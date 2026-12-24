// All calls to the Node.js server.
const API = (() => {
  async function call(url, options) {
    const res = await fetch(url, options);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(body.error || "Request failed."), { status: res.status });
    return body;
  }
  // Upload directly to private storage when hosted, keeping large files out of the API request.
  async function add(form, onProgress, directUpload) {
    if (!directUpload) return send("POST", "/api/items", form, onProgress);
    const { file, ...data } = Object.fromEntries(form);
    const post = (url, body) => call(url, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
    });
    if (file) {
      const upload = await post("/api/upload-url", { name: file.name, size: file.size });
      await send("PUT", upload.url, file, onProgress, upload.contentType);
      data.filename = upload.filename;
      data.fileName = file.name;
    }
    return post("/api/items", data);
  }
  // XMLHttpRequest reports upload progress for both local and direct uploads.
  const send = (method, url, body, onProgress, contentType) => new Promise((ok, fail) => {
    const x = new XMLHttpRequest();
    x.open(method, url);
    if (contentType) x.setRequestHeader("Content-Type", contentType);
    x.responseType = "json";
    x.upload.onprogress = e => e.lengthComputable && onProgress(Math.round(e.loaded / e.total * 100));
    x.onload = () => x.status < 300 ? ok(x.response)
      : fail(Object.assign(new Error(x.response?.error || "Upload failed."), { status: x.status }));
    x.onerror = () => fail(new Error("Cannot reach the server."));
    x.send(body);
  });
  return {
    add,
    all:    () => call("/api/items"),
    me:     () => call("/api/me"),
    login:  (email, password) => call("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) }),
    logout: () => call("/api/logout", { method: "POST" }),
    remove: id => call("/api/items/" + encodeURIComponent(id), { method: "DELETE" })
  };
})();
