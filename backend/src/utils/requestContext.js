const { AsyncLocalStorage } = require("node:async_hooks");

// Carries the appointment the current request acts under, so every permission
// check in that request answers for the same unit.
const storage = new AsyncLocalStorage();

module.exports = {
  run: (value, callback) => storage.run(value, callback),
  current: () => storage.getStore(),
};
