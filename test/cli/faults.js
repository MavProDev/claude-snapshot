// Loaded before the installer: makes one step fail, or changes the settings at the worst moment. FAULT says which.
const fs = require("fs");
const [fault, settings] = (process.env.FAULT || "").split("|");
const { renameSync, writeFileSync, chmodSync } = fs;
const full = () => { throw Object.assign(new Error("no space left on device"), { code: "ENOSPC" }); };

fs.renameSync = (from, to) => {
  if (fault === "rename" && to === settings) full();
  if (fault === "backup-rename" && /\.bak$/.test(to)) full();
  return renameSync(from, to);
};
fs.writeFileSync = (file, content, options) => {
  if (fault === "backup" && /snapshot-backup/.test(file)) { writeFileSync(file, String(content).slice(0, 10), options); full(); }
  if (fault === "no-write-in-place" && file === settings) throw new Error("settings.json was opened for writing");
  return writeFileSync(file, content, options);
};
fs.chmodSync = (file, mode) => {
  chmodSync(file, mode);
  if (fault === "edit" && file.startsWith(settings)) writeFileSync(settings, '{"userEdit":true}');
};
