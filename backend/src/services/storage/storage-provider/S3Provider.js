const { Readable } = require("stream");
const {
  S3Client,
  GetObjectCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
} = require("@aws-sdk/client-s3");
const { Upload } = require("@aws-sdk/lib-storage");
const { assertBlobName, assertUploadBody, notFound } = require("./common");

// S3-API provider: works with Garage (self-host), AWS S3, Cloudflare R2, Backblaze B2 ...
// Uploads stream through multipart (memory bounded to queueSize * partSize); downloads return a
// live stream (optionally a byte range). Nothing is ever buffered whole.
class S3Provider {
  constructor(config = {}, client) {
    this.config = {
      endpoint: config.endpoint || process.env.S3_ENDPOINT || undefined,
      region: config.region || process.env.S3_REGION || "garage",
      bucket: config.bucket || process.env.S3_BUCKET || "",
      accessKeyId: config.accessKeyId || process.env.S3_ACCESS_KEY_ID || "",
      secretAccessKey:
        config.secretAccessKey || process.env.S3_SECRET_ACCESS_KEY || "",
      partSize: config.partSize || 8 * 1024 * 1024,
      queueSize: config.queueSize || 2,
    };
    this.client = client || null;
  }

  #s3() {
    const c = this.config;
    if (!c.bucket) throw new Error("S3_BUCKET is not configured.");
    if (!this.client) {
      if (!c.accessKeyId || !c.secretAccessKey) {
        throw new Error(
          "S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY are not configured.",
        );
      }
      this.client = new S3Client({
        endpoint: c.endpoint,
        region: c.region,
        forcePathStyle: true, // required for Garage / MinIO-style hosts
        credentials: {
          accessKeyId: c.accessKeyId,
          secretAccessKey: c.secretAccessKey,
        },
        // Newer SDK defaults add CRC32 trailers that Garage's multipart objects fail to validate.
        requestChecksumCalculation: "WHEN_REQUIRED",
        responseChecksumValidation: "WHEN_REQUIRED",
      });
    }
    return this.client;
  }

  /** @param {{buffer?: Buffer, stream?: Readable, blobName: string, contentType: string}} p */
  async uploadBlob({ buffer, stream, blobName, contentType }) {
    assertBlobName(blobName);
    const body = assertUploadBody({ buffer, stream });
    if (!contentType || typeof contentType !== "string") {
      throw new Error("Invalid contentType: a non-empty string is required.");
    }
    const client = this.#s3();
    const upload = new Upload({
      client,
      queueSize: this.config.queueSize,
      partSize: this.config.partSize,
      leavePartsOnError: false, // abort the multipart upload on failure -> no orphaned parts
      params: {
        Bucket: this.config.bucket,
        Key: blobName,
        Body: body,
        ContentType: contentType,
      },
    });
    try {
      await upload.done();
    } catch (error) {
      throw new Error(
        `S3Provider.uploadBlob failed for "${blobName}": ${error.message}`,
      );
    }
    const head = await client.send(
      new HeadObjectCommand({ Bucket: this.config.bucket, Key: blobName }),
    );
    return {
      blobName,
      contentType: head.ContentType || contentType,
      size: head.ContentLength,
      etag: head.ETag,
      lastModified: head.LastModified,
    };
  }

  /** @param {string} blobName @param {{range?: string}} [opts] e.g. "bytes=0-1023" */
  async downloadBlob(blobName, { range } = {}) {
    assertBlobName(blobName);
    try {
      const res = await this.#s3().send(
        new GetObjectCommand({
          Bucket: this.config.bucket,
          Key: blobName,
          Range: range,
        }),
      );
      return {
        blobName,
        stream: res.Body, // Node Readable
        contentType: res.ContentType || "application/octet-stream",
        contentLength: res.ContentLength || 0,
        contentRange: res.ContentRange,
        lastModified: res.LastModified,
        etag: res.ETag,
      };
    } catch (error) {
      if (error.name === "NoSuchKey" || error.$metadata?.httpStatusCode === 404)
        throw notFound(blobName);
      throw new Error(
        `S3Provider.downloadBlob failed for "${blobName}": ${error.message}`,
      );
    }
  }

  async listBlobs() {
    const blobs = [];
    let token;
    do {
      const res = await this.#s3().send(
        new ListObjectsV2Command({
          Bucket: this.config.bucket,
          ContinuationToken: token,
        }),
      );
      for (const o of res.Contents || []) {
        blobs.push({
          blobName: o.Key,
          size: o.Size || 0,
          lastModified: o.LastModified,
          etag: o.ETag,
        });
      }
      token = res.IsTruncated ? res.NextContinuationToken : undefined;
    } while (token);
    return blobs;
  }

  async deleteBlob(blobName) {
    assertBlobName(blobName);
    try {
      await this.#s3().send(
        new DeleteObjectCommand({ Bucket: this.config.bucket, Key: blobName }),
      );
    } catch (error) {
      throw new Error(
        `S3Provider.deleteBlob failed for "${blobName}": ${error.message}`,
      );
    }
    return { blobName, deleted: true, deletedAt: new Date().toISOString() };
  }
}

module.exports = S3Provider;
