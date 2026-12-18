const fs = require("fs");
const fsp = require("fs/promises");
const path = require("path");
const { randomUUID } = require("crypto");
const { pipeline } = require("stream/promises");
const { Readable } = require("stream");
const { assertBlobName, assertUploadBody, notFound } = require("./common");

// Plain-folder provider: zero services, easy to back up with rsync/restic.
// Writes go to a temp file then rename, so a crash never leaves a half-written blob visible.
// Content type is kept in a "<name>.meta.json" sidecar.
class LocalDiskProvider {
  constructor(config = {}) {
    this.root = path.resolve(
      config.root ||
        process.env.STORAGE_LOCAL_DIR ||
        path.join(process.cwd(), "storage-data"),
    );
    this.tmp = path.join(this.root, ".tmp");
  }

  #file(blobName) {
    assertBlobName(blobName);
    const full = path.join(this.root, blobName);
    if (path.dirname(full) !== this.root) throw new Error("Invalid blobName.");
    if (blobName.endsWith(".meta.json") || blobName.startsWith("."))
      throw new Error("Invalid blobName.");
    // Leave room for the ".meta.json" sidecar within a 255-byte filename limit.
    if (Buffer.byteLength(blobName) > 240)
      throw new Error(
        "Invalid blobName: too long for local storage (max 240 bytes).",
      );
    return full;
  }

  async uploadBlob({ buffer, stream, blobName, contentType }) {
    const target = this.#file(blobName);
    const body = assertUploadBody({ buffer, stream });
    if (!contentType || typeof contentType !== "string") {
      throw new Error("Invalid contentType: a non-empty string is required.");
    }
    await fsp.mkdir(this.tmp, { recursive: true });
    const tmpFile = path.join(this.tmp, `${randomUUID()}.part`);
    try {
      await pipeline(
        Buffer.isBuffer(body) ? Readable.from([body]) : body,
        fs.createWriteStream(tmpFile, { flags: "wx" }),
      );
      await fsp.rename(tmpFile, target);
    } catch (error) {
      await fsp.rm(tmpFile, { force: true });
      throw new Error(
        `LocalDiskProvider.uploadBlob failed for "${blobName}": ${error.message}`,
      );
    }
    await fsp.writeFile(`${target}.meta.json`, JSON.stringify({ contentType }));
    const st = await fsp.stat(target);
    return { blobName, contentType, size: st.size, lastModified: st.mtime };
  }

  async downloadBlob(blobName, { range } = {}) {
    const target = this.#file(blobName);
    let st;
    try {
      st = await fsp.stat(target);
    } catch {
      throw notFound(blobName);
    }
    let contentType = "application/octet-stream";
    try {
      contentType =
        JSON.parse(await fsp.readFile(`${target}.meta.json`, "utf8"))
          .contentType || contentType;
    } catch {
      /* no sidecar */
    }
    let start = 0;
    let end = st.size - 1;
    let contentRange;
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!m || (m[1] === "" && m[2] === "")) throw new Error("Invalid range.");
      if (m[1] === "") {
        start = Math.max(0, st.size - Number(m[2]));
      } else {
        start = Number(m[1]);
        if (m[2] !== "") end = Math.min(end, Number(m[2]));
      }
      if (start > end || start >= st.size)
        throw new Error("Range not satisfiable.");
      contentRange = `bytes ${start}-${end}/${st.size}`;
    }
    return {
      blobName,
      stream: fs.createReadStream(
        target,
        st.size === 0 ? undefined : { start, end },
      ),
      contentType,
      contentLength: st.size === 0 ? 0 : end - start + 1,
      contentRange,
      lastModified: st.mtime,
    };
  }

  async listBlobs() {
    await fsp.mkdir(this.root, { recursive: true });
    const out = [];
    for (const e of await fsp.readdir(this.root, { withFileTypes: true })) {
      if (
        !e.isFile() ||
        e.name.endsWith(".meta.json") ||
        e.name.startsWith(".")
      )
        continue;
      const full = path.join(this.root, e.name);
      const st = await fsp.stat(full);
      let contentType = "application/octet-stream";
      try {
        contentType =
          JSON.parse(await fsp.readFile(`${full}.meta.json`, "utf8"))
            .contentType || contentType;
      } catch {
        /* no sidecar */
      }
      out.push({
        blobName: e.name,
        size: st.size,
        contentType,
        etag: `"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`,
        lastModified: st.mtime,
      });
    }
    return out;
  }

  async deleteBlob(blobName) {
    const target = this.#file(blobName);
    await fsp.rm(target, { force: true });
    await fsp.rm(`${target}.meta.json`, { force: true });
    return { blobName, deleted: true, deletedAt: new Date().toISOString() };
  }
}

module.exports = LocalDiskProvider;
