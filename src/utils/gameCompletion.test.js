import test from "node:test";
import assert from "node:assert/strict";
import { submitGameCompletion } from "./gameCompletion.js";

test("submitGameCompletion: successful completion returns ok and res", async () => {
  const calls = [];
  const payload = { accuracy: 88.5, completion_time_sec: 24, completion_rate: 1.0 };
  const result = await submitGameCompletion({
    sessionId: "gs_123",
    payload,
    completeFn: async (sid, body) => {
      calls.push({ sid, body });
      return { status: "Success", session: { session_id: sid, ...body } };
    },
  });
  assert.equal(result.ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].sid, "gs_123");
  assert.deepEqual(calls[0].body, payload);
});

test("submitGameCompletion: API failure returns ok=false and error message", async () => {
  const result = await submitGameCompletion({
    sessionId: "gs_123",
    payload: { accuracy: 75.0 },
    completeFn: async () => {
      throw new Error("Network timeout");
    },
  });
  assert.equal(result.ok, false);
  assert.equal(result.error, "Network timeout");
});

test("submitGameCompletion: retry after failure submits same sessionId and payload", async () => {
  let attempt = 0;
  const calls = [];
  const payload = { accuracy: 92.0, completion_time_sec: 19 };
  const completeFn = async (sid, body) => {
    attempt += 1;
    calls.push({ sid, body });
    if (attempt === 1) throw new Error("Temporary 500");
    return { status: "Success", session: { session_id: sid, ...body } };
  };

  const first = await submitGameCompletion({ sessionId: "gs_retry", payload, completeFn });
  assert.equal(first.ok, false);

  const second = await submitGameCompletion({ sessionId: "gs_retry", payload, completeFn });
  assert.equal(second.ok, true);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].sid, "gs_retry");
  assert.equal(calls[1].sid, "gs_retry");
  assert.deepEqual(calls[1].body, payload);
});

test("submitGameCompletion: prevents duplicate submissions while in progress", async () => {
  let called = 0;
  const result = await submitGameCompletion({
    sessionId: "gs_123",
    payload: { accuracy: 100 },
    isSubmitting: true,
    completeFn: async () => {
      called += 1;
      return {};
    },
  });
  assert.equal(result.ok, false);
  assert.equal(result.skipped, true);
  assert.equal(called, 0);
});
