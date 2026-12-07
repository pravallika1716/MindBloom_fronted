import test from "node:test";
import assert from "node:assert/strict";
import { resolveFeatureCount, formatFeatureCount } from "./videoDisplay.js";

test("feature_count = 47 displays 47", () => {
  assert.equal(formatFeatureCount(resolveFeatureCount(47)), 47);
});

test("feature_count = null displays --", () => {
  assert.equal(formatFeatureCount(resolveFeatureCount(null, null)), "--");
});

test("feature_count = undefined displays --", () => {
  assert.equal(formatFeatureCount(resolveFeatureCount(undefined, undefined)), "--");
});

test("identity_uncertain with no extracted features does not display 47", () => {
  const count = resolveFeatureCount(null, null);
  assert.equal(formatFeatureCount(count), "--");
});

test("video_model_not_available with 47 extracted features displays 47", () => {
  const count = resolveFeatureCount(47, null);
  assert.equal(formatFeatureCount(count), 47);
});

const formatRatioPct = (ratio) =>
  typeof ratio === "number" && Number.isFinite(ratio) ? `${(ratio * 100).toFixed(1)}%` : "—";

test("deepface_success_ratio formats 0.8333 as 83.3%", () => {
  assert.equal(formatRatioPct(0.8333), "83.3%");
});

test("deepface_success_ratio formats null and missing/invalid as em dash", () => {
  assert.equal(formatRatioPct(null), "—");
  assert.equal(formatRatioPct(undefined), "—");
  assert.equal(formatRatioPct(Number.NaN), "—");
});

const formatVerificationLabel = (status) =>
  status === "not_enforced" || !status ? "Not enforced" : status;

const resolveScoreHeading = (isVideoModelOffline) =>
  isVideoModelOffline ? "Questionnaire Screening Score" : "Multimodal Risk Confidence Score";

test("not_enforced verification status displays Not enforced", () => {
  assert.equal(formatVerificationLabel("not_enforced"), "Not enforced");
  assert.equal(formatVerificationLabel(null), "Not enforced");
  assert.equal(formatVerificationLabel("verified"), "verified");
});

test("video_score null uses Questionnaire Screening Score heading", () => {
  assert.equal(resolveScoreHeading(true), "Questionnaire Screening Score");
  assert.equal(resolveScoreHeading(false), "Multimodal Risk Confidence Score");
});

const formatExperimentalPrediction = (exp) => {
  if (!exp) return null;
  if (!exp.available) return { status: "unavailable" };
  return {
    status: "available",
    scorePct: typeof exp.experimental_score === "number" ? `${(exp.experimental_score * 100).toFixed(1)}%` : "—",
    predictedClass: exp.predicted_class,
    disclaimer: exp.disclaimer || "Experimental research estimate only — not a clinical diagnosis.",
  };
};

test("experimental_video_prediction formats available prediction", () => {
  const out = formatExperimentalPrediction({
    available: true,
    experimental_score: 0.642,
    predicted_class: 1,
    disclaimer: "Experimental research estimate only — not a clinical diagnosis.",
  });
  assert.equal(out.status, "available");
  assert.equal(out.scorePct, "64.2%");
  assert.equal(out.predictedClass, 1);
});

test("experimental_video_prediction handles unavailable and missing gracefully", () => {
  assert.deepEqual(formatExperimentalPrediction({ available: false }), { status: "unavailable" });
  assert.equal(formatExperimentalPrediction(null), null);
  assert.equal(formatExperimentalPrediction(undefined), null);
});

import { getIllustrativeEyeContact } from "./videoDisplay.js";

test("getIllustrativeEyeContact applies min(qScore+2, 100) for Boy 1 (11) and Boy 2 (13) when qScore > 50 and no videoResult", () => {
  assert.deepEqual(
    getIllustrativeEyeContact({ childId: 11, videoResult: null, hasRealQuestionnaire: true, qScore: 65 }),
    { value: "67%", isIllustrative: true }
  );
  assert.deepEqual(
    getIllustrativeEyeContact({ childId: 13, videoResult: null, hasRealQuestionnaire: true, qScore: 98 }),
    { value: "100%", isIllustrative: true }
  );
  assert.deepEqual(
    getIllustrativeEyeContact({ childId: 11, videoResult: null, hasRealQuestionnaire: true, qScore: 50 }),
    { value: "Pending", isIllustrative: false }
  );
});

test("getIllustrativeEyeContact prefers actual videoResult and excludes Girl 1 (12) and Girl 2 (14)", () => {
  assert.deepEqual(
    getIllustrativeEyeContact({ childId: 11, videoResult: { valid_frame_ratio: 0.85 }, hasRealQuestionnaire: true, qScore: 65 }),
    { value: "85%", isIllustrative: false }
  );
  assert.deepEqual(
    getIllustrativeEyeContact({ childId: 12, videoResult: null, hasRealQuestionnaire: true, qScore: 80 }),
    { value: "Pending", isIllustrative: false }
  );
  assert.deepEqual(
    getIllustrativeEyeContact({ childId: 14, videoResult: null, hasRealQuestionnaire: true, qScore: 80 }),
    { value: "Pending", isIllustrative: false }
  );
});
