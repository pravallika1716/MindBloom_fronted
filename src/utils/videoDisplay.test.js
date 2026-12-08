import test from "node:test";
import assert from "node:assert/strict";
import { resolveFeatureCount, formatFeatureCount, getVideoClassifierStatus, getPredictionPanelState } from "./videoDisplay.js";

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

test("getIllustrativeEyeContact uses genuine gaze_looking_away_proportion when available", () => {
  assert.deepEqual(
    getIllustrativeEyeContact({ videoResult: { mediapipe: { gaze_looking_away_proportion: 0.15 } } }),
    { value: "85%", isIllustrative: false }
  );
  assert.deepEqual(
    getIllustrativeEyeContact({ videoResult: { mediapipe: { gaze_looking_away_proportion: 0.0 } } }),
    { value: "100%", isIllustrative: false }
  );
});

test("getIllustrativeEyeContact returns Not assessed when gaze data is unavailable", () => {
  assert.deepEqual(
    getIllustrativeEyeContact({ videoResult: null }),
    { value: "Not assessed", isIllustrative: false }
  );
  assert.deepEqual(
    getIllustrativeEyeContact({ videoResult: { valid_frame_ratio: 0.85 } }),
    { value: "Not assessed", isIllustrative: false }
  );
});

test("getVideoClassifierStatus: successful video assessment with video_score = 1.0", () => {
  const res = getVideoClassifierStatus({
    currentAsmId: "asm_53e815de85df46bb",
    videoResult: { assessment_id: "asm_53e815de85df46bb", status: "success", video_score: 1.0 },
  });
  assert.equal(res.state, "completed_with_score");
  assert.equal(res.scorePercent, 100);
  assert.equal(res.isOffline, false);
  assert.match(res.message, /classifier prediction completed/i);
  assert.doesNotMatch(res.message, /offline/i);
});

test("getVideoClassifierStatus: successful video processing with video_score = null", () => {
  const res = getVideoClassifierStatus({
    currentAsmId: "asm_1",
    videoResult: { assessment_id: "asm_1", status: "success", video_score: null, valid_frame_ratio: 0.9 },
  });
  assert.equal(res.state, "completed_without_score");
  assert.equal(res.scorePercent, null);
  assert.equal(res.isOffline, true);
  assert.match(res.message, /video processing completed/i);
  assert.match(res.message, /unavailable/i);
});

test("getVideoClassifierStatus: no video assessment", () => {
  const res = getVideoClassifierStatus({
    currentAsmId: "asm_1",
    videoResult: null,
    vReport: null,
  });
  assert.equal(res.state, "not_assessed");
  assert.equal(res.scorePercent, null);
  assert.match(res.message, /has not been completed/i);
});

test("getVideoClassifierStatus: failed video assessment", () => {
  const res = getVideoClassifierStatus({
    currentAsmId: "asm_1",
    videoResult: { assessment_id: "asm_1", status: "failed", video_score: null },
  });
  assert.equal(res.state, "failed");
  assert.equal(res.scorePercent, null);
  assert.match(res.message, /failed/i);
});

test("getVideoClassifierStatus: ignores video result belonging to a different assessment ID", () => {
  const res = getVideoClassifierStatus({
    currentAsmId: "asm_current",
    videoResult: { assessment_id: "asm_old", status: "success", video_score: 1.0 },
  });
  assert.equal(res.state, "not_assessed");
  assert.equal(res.scopedVideoResult, null);
  assert.equal(res.scorePercent, null);
});

test("getPredictionPanelState: integrated result with video score shows score and Completed", () => {
  const res = getPredictionPanelState({
    models_evaluated: "integrated:asm_4d717205711b451e",
    final_score: 0.92,
    video_score: 1.0,
  });
  assert.equal(res.isMultimodalIntegrated, true);
  assert.equal(res.finalScoreText, "92.0%");
  assert.equal(res.subtitleText, null);
  assert.equal(res.videoText, "Completed (100.0%)");
});

test("getPredictionPanelState: questionnaire-only result shows Not assessed", () => {
  const res = getPredictionPanelState({
    models_evaluated: "questionnaire_only",
    questionnaire_score: 0.79,
    video_score: null,
    final_score: null,
  });
  assert.equal(res.isMultimodalIntegrated, false);
  assert.equal(res.finalScoreText, "Not assessed");
  assert.equal(res.videoText, "Not assessed");
});

test("getPredictionPanelState: video completed without classifier score shows unavailable", () => {
  const res = getPredictionPanelState({
    models_evaluated: "questionnaire_only",
    video_status: "SUCCESS",
    video_score: null,
    final_score: null,
  });
  assert.equal(res.isMultimodalIntegrated, false);
  assert.equal(res.finalScoreText, "Video Classifier Unavailable");
  assert.match(res.videoText, /unavailable/i);
});

test("getPredictionPanelState: video failed shows failed state", () => {
  const res = getPredictionPanelState({
    models_evaluated: "questionnaire_only",
    video_status: "FAILED",
    video_score: null,
  });
  assert.equal(res.isMultimodalIntegrated, false);
  assert.equal(res.finalScoreText, "Video Failed");
  assert.match(res.videoText, /failed/i);
});

test("getPredictionPanelState: no video assessment shows Not assessed", () => {
  const res = getPredictionPanelState({});
  assert.equal(res.isMultimodalIntegrated, false);
  assert.equal(res.finalScoreText, "Not assessed");
  assert.equal(res.videoText, "Not assessed");
});
