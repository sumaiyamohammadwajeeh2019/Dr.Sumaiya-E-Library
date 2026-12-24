// All calls to the Node.js server.
const API = (() => {
  async function call(url, options) {
    const res = await fetch(url, options);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(body.error || "Request failed."), { status: res.status });
    return body;
  }
  // XMLHttpRequest, because fetch cannot report upload progress
  const add = (form, onProgress) => new Promise((ok, fail) => {
    const x = new XMLHttpRequest();
    x.open("POST", "/api/items");
    x.responseType = "json";
    x.upload.onprogress = e => e.lengthComputable && onProgress(Math.round(e.loaded / e.total * 100));
    x.onload = () => x.status < 300 ? ok(x.response)
      : fail(Object.assign(new Error(x.response?.error || "Upload failed."), { status: x.status }));
    x.onerror = () => fail(new Error("Cannot reach the server."));
    x.send(form);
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
