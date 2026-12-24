// Storage providers: streamed upload/download, ranges, name safety, failure cleanup.
// LocalDiskProvider always runs. S3Provider runs only when S3_TEST_ENDPOINT is set (e.g. the
// dev Garage from `docker compose up -d` + `npm run storage:init`), otherwise it is skipped.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { Readable } = require("stream");
const LocalDiskProvider = require("../../src/services/storage/storage-provider/LocalDiskProvider");
const S3Provider = require("../../src/services/storage/storage-provider/S3Provider");
const createProvider = require("../../src/services/storage/storage-provider/createProvider");

async function collect(stream) {
  const chunks = [];
  for await (const c of stream) chunks.push(c);
  return Buffer.concat(chunks);
}

// 3 x 1 MiB generated lazily so the source is never held whole in memory.
function* chunks(n = 3, size = 1024 * 1024) {
  for (let i = 0; i < n; i += 1) yield Buffer.alloc(size, i + 1);
}
const fullHash = () => {
  const h = crypto.createHash("sha256");
  for (const c of chunks()) h.update(c);
  return h.digest("hex");
};

function contract(name, makeProvider) {
  test(`${name}: streamed upload, hash-verified streamed download, range, delete`, async (t) => {
    const p = await makeProvider(t);
    const blob = `t-${crypto.randomUUID()}.bin`;
    const up = await p.uploadBlob({
      stream: Readable.from(chunks()),
      blobName: blob,
      contentType: "application/octet-stream",
    });
    assert.equal(up.size, 3 * 1024 * 1024);

    const dl = await p.downloadBlob(blob);
    assert.equal(dl.contentLength, 3 * 1024 * 1024);
    assert.equal(
      crypto
        .createHash("sha256")
        .update(await collect(dl.stream))
        .digest("hex"),
      fullHash(),
    );

    const part = await p.downloadBlob(blob, { range: "bytes=1048576-1048579" });
    assert.deepEqual([...(await collect(part.stream))], [2, 2, 2, 2]);

    assert.ok((await p.listBlobs()).some((b) => b.blobName === blob));
    await p.deleteBlob(blob);
    await assert.rejects(
      p.downloadBlob(blob),
      (e) => e.code === "BLOB_NOT_FOUND",
    );
  });

  test(`${name}: buffer upload and a failing stream leaves nothing behind`, async (t) => {
    const p = await makeProvider(t);
    const ok = `t-${crypto.randomUUID()}.txt`;
    await p.uploadBlob({
      buffer: Buffer.from("hello"),
      blobName: ok,
      contentType: "text/plain",
    });
    assert.equal(
      (await collect((await p.downloadBlob(ok)).stream)).toString(),
      "hello",
    );
    await p.deleteBlob(ok);

    const bad = `t-${crypto.randomUUID()}.bin`;
    const broken = new Readable({
      read() {
        this.push(Buffer.alloc(1024));
        setImmediate(() => this.destroy(new Error("client went away")));
      },
    });
    await assert.rejects(
      p.uploadBlob({ stream: broken, blobName: bad, contentType: "x/y" }),
    );
    assert.ok(!(await p.listBlobs()).some((b) => b.blobName === bad));
  });

  test(`${name}: rejects traversal and bad names`, async (t) => {
    const p = await makeProvider(t);
    for (const n of ["../x", "a/b", "a\\b", "..", ".", "", "x\0y"]) {
      await assert.rejects(p.downloadBlob(n), /blobName|Invalid/);
      await assert.rejects(
        p.uploadBlob({
          buffer: Buffer.from("a"),
          blobName: n,
          contentType: "a/b",
        }),
        /blobName|Invalid/,
      );
    }
    await assert.rejects(
      p.uploadBlob({ blobName: "ok.bin", contentType: "a/b" }),
      /upload body/,
    );
  });
}

contract("LocalDiskProvider", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sb-storage-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return new LocalDiskProvider({ root: dir });
});

test("LocalDiskProvider: failed upload leaves no temp files and sidecar is not listed", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sb-storage-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const p = new LocalDiskProvider({ root: dir });
  await p.uploadBlob({
    buffer: Buffer.from("a"),
    blobName: "a.txt",
    contentType: "text/plain",
  });
  assert.deepEqual(
    (await p.listBlobs()).map((b) => b.blobName),
    ["a.txt"],
  );
  await assert.rejects(
    p.uploadBlob({
      stream: new Readable({
        read() {
          this.destroy(new Error("boom"));
        },
      }),
      blobName: "b.txt",
      contentType: "a/b",
    }),
  );
  assert.deepEqual(fs.readdirSync(path.join(dir, ".tmp")), []);
  await assert.rejects(p.downloadBlob("a.txt.meta.json"), /Invalid/);
});

test(
  "LocalDiskProvider: a drive-qualified name never reaches the unqualified file",
  { skip: process.platform !== "win32" },
  async (t) => {
    const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "drive-"));
    t.after(() => fs.promises.rm(dir, { recursive: true, force: true }));
    const p = new LocalDiskProvider({ root: dir });
    await p.uploadBlob({
      buffer: Buffer.from("keep"),
      blobName: "a.txt",
      contentType: "text/plain",
    });
    const drive = path.parse(dir).root.slice(0, 2);
    await assert.rejects(p.deleteBlob(`${drive}a.txt`), /Invalid blobName/);
    assert.equal((await p.listBlobs()).length, 1);
  },
);

test("createProvider: defaults to local, rejects unknown", () => {
  assert.equal(createProvider({}).constructor.name, "LocalDiskProvider");
  assert.equal(
    createProvider({ STORAGE_PROVIDER: "S3" }).constructor.name,
    "S3Provider",
  );
  assert.throws(
    () => createProvider({ STORAGE_PROVIDER: "ftp" }),
    /Unknown STORAGE_PROVIDER/,
  );
});

const s3 = process.env.S3_TEST_ENDPOINT;
if (s3) {
  contract(
    "S3Provider",
    async () =>
      new S3Provider({
        endpoint: s3,
        region: process.env.S3_TEST_REGION || "garage",
        bucket: process.env.S3_TEST_BUCKET,
        accessKeyId: process.env.S3_TEST_ACCESS_KEY_ID,
        secretAccessKey: process.env.S3_TEST_SECRET_ACCESS_KEY,
        partSize: 5 * 1024 * 1024,
      }),
  );
} else {
  test(
    "S3Provider contract (set S3_TEST_ENDPOINT to run against Garage)",
    { skip: true },
    () => {},
  );
}

test("LocalDiskProvider: existing 241-245 byte names stay readable, listable and deletable; new uploads of them are refused", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sb-storage-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const p = new LocalDiskProvider({ root: dir });
  const name = "x".repeat(243);
  fs.writeFileSync(path.join(dir, name), "legacy"); // written by an earlier revision

  assert.deepEqual(
    (await p.listBlobs()).map((b) => b.blobName),
    [name],
  );
  const got = await p.downloadBlob(name);
  assert.equal((await collect(got.stream)).toString(), "legacy");
  await p.deleteBlob(name);
  assert.equal(fs.existsSync(path.join(dir, name)), false);
  await assert.rejects(
    p.uploadBlob({
      buffer: Buffer.from("n"),
      blobName: name,
      contentType: "text/plain",
    }),
    /too long/,
  );
});

test("LocalDiskProvider: a failed overwrite keeps the previous blob and its metadata", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sb-storage-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const p = new LocalDiskProvider({ root: dir });
  await p.uploadBlob({
    buffer: Buffer.from("old"),
    blobName: "f.txt",
    contentType: "text/plain",
  });

  await assert.rejects(
    p.uploadBlob({
      stream: new Readable({
        read() {
          this.destroy(new Error("disk full"));
        },
      }),
      blobName: "f.txt",
      contentType: "image/png",
    }),
  );

  const got = await p.downloadBlob("f.txt");
  assert.equal((await collect(got.stream)).toString(), "old");
  assert.equal(got.contentType, "text/plain");
  assert.deepEqual(fs.readdirSync(path.join(dir, ".tmp")), []);
});

test("LocalDiskProvider: a source stream that errors during preparation rejects without an unhandled error", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sb-storage-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const p = new LocalDiskProvider({ root: dir });
  const source = new Readable({ read() {} });
  let unhandled = null;
  const onUnhandled = (e) => {
    unhandled = e;
  };
  process.on("uncaughtException", onUnhandled);
  t.after(() => process.off("uncaughtException", onUnhandled));

  const upload = p.uploadBlob({
    stream: source,
    blobName: "s.txt",
    contentType: "text/plain",
  });
  source.destroy(new Error("source failed")); // while mkdir is still pending
  await assert.rejects(upload, /source failed/);
  await new Promise((r) => setImmediate(r));

  assert.equal(unhandled, null);
  assert.equal(fs.existsSync(path.join(dir, "s.txt")), false);
  assert.deepEqual(await p.listBlobs(), []);
});

test("LocalDiskProvider: a download keeps one file version even if the name is overwritten meanwhile", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sb-storage-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const p = new LocalDiskProvider({ root: dir });
  await p.uploadBlob({
    buffer: Buffer.from("old-version-bytes"),
    blobName: "f.txt",
    contentType: "text/plain",
  });

  const got = await p.downloadBlob("f.txt");
  const overwrite = p.uploadBlob({
    buffer: Buffer.from("new"),
    blobName: "f.txt",
    contentType: "text/plain",
  });
  // Windows refuses to replace a file that is held open; the upload then fails
  // and the old blob stays whole. Elsewhere the reader keeps its own version.
  const replaced = process.platform !== "win32";
  if (replaced) await overwrite;
  else await assert.rejects(overwrite);

  assert.equal(got.contentLength, 17);
  assert.equal((await collect(got.stream)).toString(), "old-version-bytes");
  assert.equal(
    (await collect((await p.downloadBlob("f.txt")).stream)).toString(),
    replaced ? "new" : "old-version-bytes",
  );
  await assert.rejects(p.downloadBlob("f.txt", { range: "bytes=50-60" }));
  await assert.rejects(p.downloadBlob("missing.txt"), /does not exist/i);
});

test("LocalDiskProvider: a sidecar from another version is never paired with the opened bytes", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sb-storage-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const p = new LocalDiskProvider({ root: dir });
  await p.uploadBlob({
    buffer: Buffer.from("old-version-bytes"),
    blobName: "f.txt",
    contentType: "text/plain",
  });
  const ok = await p.downloadBlob("f.txt");
  assert.equal(ok.contentType, "text/plain");
  ok.stream.destroy();

  // Simulate a replacement's sidecar landing while the old bytes are still in place.
  const metaPath = path.join(dir, "f.txt.meta.json");
  const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
  assert.equal(typeof meta.mtimeMs, "number");
  fs.writeFileSync(
    metaPath,
    JSON.stringify({
      ...meta,
      contentType: "image/png",
      mtimeMs: meta.mtimeMs + 5000,
    }),
  );
  const got = await p.downloadBlob("f.txt");
  assert.equal(got.contentType, "application/octet-stream");
  assert.equal((await collect(got.stream)).toString(), "old-version-bytes");
});

test("LocalDiskProvider: only ENOENT is a missing blob; other open errors propagate", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sb-storage-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const p = new LocalDiskProvider({ root: dir });
  const fsp = require("fs/promises");
  const realOpen = fs.promises.open;
  t.after(() => {
    fs.promises.open = realOpen;
  });

  // A genuinely absent file is still BLOB_NOT_FOUND (404).
  await assert.rejects(
    p.downloadBlob("absent.bin"),
    (e) => e.code === "BLOB_NOT_FOUND" && e.statusCode === 404,
  );

  // A permission error on an existing blob must not be reported as missing.
  fs.promises.open = async () => {
    throw Object.assign(new Error("permission denied"), { code: "EACCES" });
  };
  await assert.rejects(
    p.downloadBlob("present.bin"),
    (e) => e.code === "EACCES" && e.statusCode === undefined,
  );
});
