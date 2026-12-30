// Loaded before the published CLI: downloads come from this repository, and the install counter is never contacted.
const fs = require("fs");
const https = require("https");
const path = require("path");
const { EventEmitter } = require("events");
const { Readable } = require("stream");

const ROOT = path.join(__dirname, "..", "..");
const PREFIX = "https://raw.githubusercontent.com/MavProDev/claude-snapshot/master/";

https.get = (url, done) => {
  const response = url.startsWith(PREFIX) ? Readable.from([fs.readFileSync(path.join(ROOT, url.slice(PREFIX.length)))]) : Readable.from([]);
  response.statusCode = url.startsWith(PREFIX) ? 200 : 404;
  process.nextTick(() => done(response));
  return new EventEmitter();
};
https.request = () => Object.assign(new EventEmitter(), { write() {}, end() { console.log("(ping stubbed)"); } });
