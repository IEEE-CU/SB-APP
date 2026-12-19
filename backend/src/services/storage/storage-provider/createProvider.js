// Picks the storage backend from STORAGE_PROVIDER: "local" (default) | "s3".
// Required modules are loaded lazily so unused SDKs are never initialised.
function createProvider(env = process.env) {
  const name = (env.STORAGE_PROVIDER || "local").toLowerCase();
  switch (name) {
    case "local":
      return new (require("./LocalDiskProvider"))();
    case "s3":
      return new (require("./S3Provider"))();
    default:
      throw new Error(
        `Unknown STORAGE_PROVIDER "${name}" (expected local or s3).`,
      );
  }
}

module.exports = createProvider;
