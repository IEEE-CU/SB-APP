import { test, after, afterEach } from "node:test";
import assert from "node:assert/strict";
import { describeBackgroundFailure } from "../../src/lib/queryErrors.ts";
import {
  createQueryClient,
  setBackgroundFailureHandler,
  reportBackgroundFailure,
} from "../../src/lib/queryClient.ts";

afterEach(() => setBackgroundFailureHandler(null));

const http = (status) => ({ response: { status } });

test("describeBackgroundFailure: offline, unreachable, forbidden, server error", () => {
  assert.equal(describeBackgroundFailure(new Error("x"), false).id, "offline");
  assert.equal(
    describeBackgroundFailure(new Error("x"), true).id,
    "refresh-failed",
  );
  assert.equal(describeBackgroundFailure(http(403), true).id, "forbidden");
  assert.equal(describeBackgroundFailure(http(500), true).id, "refresh-failed");
  assert.equal(describeBackgroundFailure(http(400), true).id, "refresh-failed");
});

test("describeBackgroundFailure: nothing for 401, 404, 429 or a cancelled read", () => {
  for (const s of [401, 404, 429]) {
    assert.equal(describeBackgroundFailure(http(s), true), null);
  }
  assert.equal(describeBackgroundFailure({ code: "ERR_CANCELED" }, true), null);
  assert.equal(
    describeBackgroundFailure({ name: "CanceledError" }, true),
    null,
  );
});

test("reportBackgroundFailure ignores a failure with no data on screen", () => {
  const seen = [];
  setBackgroundFailureHandler((f) => seen.push(f));
  reportBackgroundFailure(http(500), false, true);
  assert.deepEqual(seen, []);
  reportBackgroundFailure(http(500), true, true);
  assert.equal(seen.length, 1);
});

test("with no handler registered a failure is dropped without throwing", () => {
  reportBackgroundFailure(http(500), true, true);
});

const client = createQueryClient({ retryDelay: () => 1 });
after(() => client.clear());

test("the cache reports a failed refresh of held data once, and a failed first load never", async () => {
  const seen = [];
  setBackgroundFailureHandler((f) => seen.push(f.id));
  const key = ["events", "t|a", "list", 1, 20];
  client.setQueryData(key, { data: [] });
  await assert.rejects(
    client.fetchQuery({
      queryKey: key,
      queryFn: async () => {
        throw http(403);
      },
      staleTime: 0,
      retry: false,
    }),
  );
  assert.deepEqual(seen, ["forbidden"]);

  await assert.rejects(
    client.fetchQuery({
      queryKey: ["events", "t|a", "list", 2, 20],
      queryFn: async () => {
        throw http(500);
      },
      retry: false,
    }),
  );
  assert.deepEqual(seen, ["forbidden"]);
});
