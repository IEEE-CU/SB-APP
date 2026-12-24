"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");

// lookups are answered by hand, so a slow one can be made to finish last
const pending = [];
const path = require.resolve("../../src/services/resolvePermissions");
require.cache[path] = {
  id: path,
  filename: path,
  loaded: true,
  exports: {
    resolvePermissions: () =>
      new Promise((resolve) =>
        pending.push((societyId) => resolve({ scope: { societyId } })),
      ),
  },
};
const { syncSocietyRoom } = require("../../src/services/presence/liveSockets");

test("a slower, older check cannot rejoin a room a newer one left", async () => {
  const rooms = new Set();
  const socket = {
    data: {},
    join: (r) => rooms.add(r),
    leave: (r) => rooms.delete(r),
  };
  const older = syncSocietyRoom(socket, "u1");
  const newer = syncSocietyRoom(socket, "u1");
  pending[1](null); // revoked
  await newer;
  pending[0]("a"); // what it was before
  await older;
  assert.deepEqual([...rooms], []);
});

test("a check still applies while newer ones are waiting", async () => {
  pending.length = 0;
  const rooms = new Set(["society:a"]);
  const socket = {
    data: { societyRoom: "society:a" },
    join: (r) => rooms.add(r),
    leave: (r) => rooms.delete(r),
  };
  const revocation = syncSocietyRoom(socket, "u1");
  syncSocietyRoom(socket, "u1"); // never answered
  pending[0](null);
  await revocation;
  assert.deepEqual([...rooms], []);
});
