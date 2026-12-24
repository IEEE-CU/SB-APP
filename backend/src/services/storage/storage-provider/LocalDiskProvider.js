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

  #file(blobName, { forUpload = false } = {}) {
    assertBlobName(blobName);
    const full = path.resolve(this.root, blobName);
    // Must be a file directly in the root. (The prefix test is also the form CodeQL
    // recognises as a path check.)
    if (
      !full.startsWith(path.join(this.root, path.sep)) ||
      path.dirname(full) !== this.root ||
      // resolve() reads a Windows "C:name" as the file "name": never act on another blob.
      path.basename(full) !== blobName
    )
      throw new Error("Invalid blobName.");
    if (blobName.endsWith(".meta.json") || blobName.startsWith("."))
      throw new Error("Invalid blobName.");
    // New uploads leave room for the ".meta.json" sidecar within a 255-byte filename limit.
    // Existing longer names stay readable, listable and deletable.
    if (forUpload && Buffer.byteLength(blobName) > 240)
      throw new Error(
        "Invalid blobName: too long for local storage (max 240 bytes).",
      );
    return full;
  }

  async uploadBlob({ buffer, stream, blobName, contentType }) {
    const target = this.#file(blobName, { forUpload: true });
    const body = assertUploadBody({ buffer, stream });
    if (!contentType || typeof contentType !== "string") {
      throw new Error("Invalid contentType: a non-empty string is required.");
    }
    // A source stream can fail while the directory is being prepared; without a listener that
    // would be an unhandled 'error' event. Keep the failure and reject before writing anything.
    let sourceError = null;
    const onSourceError = (error) => {
      sourceError = error;
    };
    if (!Buffer.isBuffer(body)) body.on("error", onSourceError);

    const id = randomUUID();
    const tmpFile = path.join(this.tmp, `${id}.part`);
    const tmpMeta = path.join(this.tmp, `${id}.meta.part`);
    const metaTarget = `${target}.meta.json`;
    try {
      await fsp.mkdir(this.tmp, { recursive: true });
      if (sourceError) throw sourceError;
      await pipeline(
        Buffer.isBuffer(body) ? Readable.from([body]) : body,
        fs.createWriteStream(tmpFile, { flags: "wx" }),
      );
      // Give this version a unique mtime and record it (with the size) in the sidecar.
      // rename() keeps the mtime, so a reader can tell whether the bytes it opened and
      // the sidecar it read describe the same version.
      const stamp = new Date();
      await fsp.utimes(tmpFile, stamp, stamp);
      const staged = await fsp.stat(tmpFile);
      // Stage the sidecar too, so nothing is published unless both pieces were written.
      await fsp.writeFile(
        tmpMeta,
        JSON.stringify({
          contentType,
          size: staged.size,
          mtimeMs: staged.mtimeMs,
        }),
        { flag: "wx" },
      );

      let previousMeta = null;
      try {
        previousMeta = await fsp.readFile(metaTarget);
      } catch {
        /* no previous sidecar */
      }
      await fsp.rename(tmpMeta, metaTarget);
      try {
        await fsp.rename(tmpFile, target);
      } catch (error) {
        // The blob was not replaced, so put the previous metadata back.
        if (previousMeta) await fsp.writeFile(metaTarget, previousMeta);
        else await fsp.rm(metaTarget, { force: true });
        throw error;
      }
    } catch (error) {
      await fsp.rm(tmpFile, { force: true });
      await fsp.rm(tmpMeta, { force: true });
      throw new Error(
        `LocalDiskProvider.uploadBlob failed for "${blobName}": ${error.message}`,
      );
    } finally {
      if (!Buffer.isBuffer(body)) body.off("error", onSourceError);
    }
    const st = await fsp.stat(target);
    return { blobName, contentType, size: st.size, lastModified: st.mtime };
  }

  async downloadBlob(blobName, { range } = {}) {
    const target = this.#file(blobName);
    // Open once and take both the size and the bytes from that handle, so an
    // overwrite that publishes a new file mid-download cannot mix versions.
    let fh;
    let st;
    let contentType = "application/octet-stream";
    // The sidecar is a separate file, so check it describes the version we opened
    // (size + mtime recorded at upload); if an overwrite is mid-publish, reopen.
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        fh = await fsp.open(target, "r");
        st = await fh.stat();
      } catch (error) {
        await fh?.close().catch(() => {});
        // Only a genuinely absent file is a 404; EACCES, EMFILE, EIO, ... stay server errors.
        throw error?.code === "ENOENT" ? notFound(blobName) : error;
      }
      let meta = null;
      try {
        meta = JSON.parse(await fsp.readFile(`${target}.meta.json`, "utf8"));
      } catch {
        /* no sidecar */
      }
      const legacy = !meta || meta.mtimeMs === undefined;
      if (legacy || (meta.mtimeMs === st.mtimeMs && meta.size === st.size)) {
        if (meta?.contentType) contentType = meta.contentType;
        break;
      }
      await fh.close().catch(() => {});
      fh = undefined;
      await new Promise((resolve) => setTimeout(resolve, 10 * (attempt + 1)));
    }
    if (!fh) {
      // Still racing after the retries: serve one consistent version, untyped.
      try {
        fh = await fsp.open(target, "r");
        st = await fh.stat();
      } catch (error) {
        await fh?.close().catch(() => {});
        // Only a genuinely absent file is a 404; EACCES, EMFILE, EIO, ... stay server errors.
        throw error?.code === "ENOENT" ? notFound(blobName) : error;
      }
    }
    try {
      let start = 0;
      let end = st.size - 1;
      let contentRange;
      if (range) {
        const m = /^bytes=(\d*)-(\d*)$/.exec(range);
        if (!m || (m[1] === "" && m[2] === ""))
          throw new Error("Invalid range.");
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
        stream: fh.createReadStream(st.size === 0 ? undefined : { start, end }),
        contentType,
        contentLength: st.size === 0 ? 0 : end - start + 1,
        contentRange,
        lastModified: st.mtime,
      };
    } catch (error) {
      await fh.close().catch(() => {}); // the stream was never created
      throw error;
    }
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
    try {
      await fsp.rm(`${target}.meta.json`, { force: true });
    } catch (error) {
      // An existing name of 241-255 bytes has no sidecar, and its sidecar path is too long.
      if (error.code !== "ENAMETOOLONG") throw error;
    }
    return { blobName, deleted: true, deletedAt: new Date().toISOString() };
  }
}

module.exports = LocalDiskProvider;
