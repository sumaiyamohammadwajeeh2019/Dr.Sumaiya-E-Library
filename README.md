# Medical College E-Library

## Run
1. Install Node.js 20.9 or newer.
2. Open a terminal in this folder.
3. `npm ci`
4. `npm start`
5. Open http://localhost:3000 (do not open index.html directly).

After setup, the library serves Bootstrap, icons and fonts locally. External resources such as YouTube and Drive still need internet access.

## Admin access
Students can browse immediately. Admin sign-in stays disabled until you set both `ADMIN_EMAIL` and `ADMIN_PASSWORD`. Set them as environment variables or create a private `config.js` next to `server.js`. Fill in both values and restart the server.

```js
module.exports = {
  ADMIN_EMAIL: "",
  ADMIN_PASSWORD: ""
};
```

Git ignores `config.js`. Environment variables take precedence over the local credentials and port.

## Run checks
`npm test` starts a local server with a temporary library and test credentials. It checks page assets, permissions, uploads, links, downloads, compression and deletion. It leaves the real library untouched.

## Automatic compression
Files over 50 MB are processed in the background after upload. Check the result in Manage files.
- `npm install` includes the tools for video and image compression.
- PDF compression requires Ghostscript. On Windows the server detects the local copy at `.tools/ghostscript/bin/gswin64c.exe`. This folder is excluded from Git. On another computer, use the [Windows installer](https://ghostscript.com/releases/) or run `sudo apt install ghostscript` on Ubuntu. Set `GS_PATH` to override the executable and restart the server. Without Ghostscript the library keeps the original PDF.
- Compression can reduce quality. The compressed file replaces the original only if it saves at least 5%. Set `KEEP_ORIGINAL: true` in `config.js` to keep both copies on disk. Deleting a resource removes both copies.
- Set `MAX_FILE_MB` and `COMPRESS_OVER_MB` in `config.js` and restart the server. The upload page reads both limits from the server.

## Folders
- `server.js` handles login, uploads, deletion and file serving.
- `settings.js` provides defaults. Use a private `config.js` to override credentials, port and size limits.
- `compress.js` runs background compression.
- `store.js` manages library records. Change this file to add a database.
- `storage/` holds uploaded files and `library.json`. The server creates it on first run. Back it up. Set `MEDLIB_STORAGE_DIR` to use a different data folder.
- `public/` contains the website. Edit the college name and subjects in `public/js/data.js`.

## Before going online
- Use HTTPS. Behind a reverse proxy, set the environment variable `TRUST_PROXY=1`.
- Use a host with a persistent disk, or uploads are lost on redeploy.
- Change the admin password and keep `config.js` private.
