// Data layer. Saves to storage/library.json for now.
// To add a database later, rewrite all(), find(), add(), update() and remove() here; server.js awaits them.
const fs = require("fs");
const path = require("path");
const { SAMPLES } = require("./public/js/data.js");

const DIR = process.env.MEDLIB_STORAGE_DIR || path.join(__dirname, "storage");
const UPLOADS = path.join(DIR, "uploads");
const FILE = path.join(DIR, "library.json");

fs.mkdirSync(UPLOADS, { recursive: true });

const write = items => {
  fs.writeFileSync(FILE + ".tmp", JSON.stringify(items, null, 2));
  fs.renameSync(FILE + ".tmp", FILE);
};
if (!fs.existsSync(FILE)) write(SAMPLES);
const read = () => JSON.parse(fs.readFileSync(FILE, "utf8"));

module.exports = {
  UPLOADS,
  all: async () => read(),
  find: async id => read().find(i => i.id === id),
  add: async item => { write([item, ...read()]); return item; },
  update: async (id, changes) => {
    const items = read(), item = items.find(i => i.id === id);
    if (!item) return false;
    Object.assign(item, changes);
    write(items);
    return true;
  },
  remove: async id => write(read().filter(i => i.id !== id))
};
