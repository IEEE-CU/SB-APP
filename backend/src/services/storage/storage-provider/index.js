const S3Provider = require("./S3Provider");
const LocalDiskProvider = require("./LocalDiskProvider");
const createProvider = require("./createProvider");
const StorageService = require("../StorageService");

const storageService = new StorageService();

module.exports = storageService;
module.exports.storageService = storageService;
module.exports.S3Provider = S3Provider;
module.exports.LocalDiskProvider = LocalDiskProvider;
module.exports.createProvider = createProvider;
module.exports.StorageService = StorageService;
