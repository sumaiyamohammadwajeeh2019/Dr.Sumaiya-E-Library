// Publish the same assets that Express serves from dependencies on a local machine.
const fs = require("node:fs");
const path = require("node:path");
const dest = path.resolve(__dirname, "../public");
function asset(src, relative) {
  const target = path.join(dest, relative);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(src, target);
}

asset(require.resolve("bootstrap/dist/css/bootstrap.min.css"), "vendor/bootstrap/css/bootstrap.min.css");
asset(require.resolve("bootstrap/dist/js/bootstrap.bundle.min.js"), "vendor/bootstrap/js/bootstrap.bundle.min.js");
asset(require.resolve("bootstrap-icons/icons/heart-pulse-fill.svg"), "favicon.svg");
for (const [dir, entry] of [
  ["icons", "bootstrap-icons/font/bootstrap-icons.min.css"],
  ["bricolage", "@fontsource-variable/bricolage-grotesque/standard.css"],
  ["figtree", "@fontsource-variable/figtree"]
]) {
  const css = require.resolve(entry);
  asset(css, `vendor/${dir}/${path.basename(css)}`);
  for (const [, font] of fs.readFileSync(css, "utf8").matchAll(/url\(["']?(?:\.\/)?([^"'?)]+\.woff2?)/g)) {
    asset(path.join(path.dirname(css), font), `vendor/${dir}/${font}`);
  }
}
