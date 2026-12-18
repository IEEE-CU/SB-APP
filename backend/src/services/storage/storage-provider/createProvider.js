// Picks the storage backend from STORAGE_PROVIDER: "local" (default) | "s3" | "azure".
// Required modules are loaded lazily so unused SDKs are never initialised.
function createProvider(env = process.env) {
  const name = (env.STORAGE_PROVIDER || "local").toLowerCase();
  switch (name) {
    case "local":
      return new (require("./LocalDiskProvider"))();
    case "s3":
      return new (require("./S3Provider"))();
    case "azure":
      return new (require("./AzureBlobProvider"))();
    default:
      throw new Error(
        `Unknown STORAGE_PROVIDER "${name}" (expected local, s3 or azure).`,
      );
  }
}

module.exports = createProvider;
