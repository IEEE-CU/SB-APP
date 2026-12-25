"use strict";

// Files attached to tasks. They are reached only through the task's own routes, which check
// access first; the general /storage router stays unmounted.

const StorageService = require("../storage/StorageService");

let storage = null;
const store = () => (storage ??= new StorageService());

/** Deletes files whose rows are already gone. A failure leaves an orphan, not an error. */
async function removeBlobs(blobNames) {
  for (const name of blobNames) {
    try {
      await store().deleteFile(name);
    } catch (error) {
      console.error("Could not delete an attachment file:", error.message);
    }
  }
}

module.exports = { store, removeBlobs };
