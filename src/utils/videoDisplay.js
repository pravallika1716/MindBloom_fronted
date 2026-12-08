export function resolveFeatureCount(primaryCount, secondaryCount = null) {
  return primaryCount ?? secondaryCount ?? null;
}

export function formatFeatureCount(featureCount) {
  return featureCount ?? "--";
}

export function getIllustrativeEyeContact({ videoResult }) {
  const away = videoResult?.mediapipe?.gaze_looking_away_proportion;
  if (typeof away === "number" && Number.isFinite(away)) {
    return {
      value: `${Math.round((1 - away) * 100)}%`,
      isIllustrative: false,
    };
  }
  return {
    value: "Not assessed",
    isIllustrative: false,
  };
}

export function getVideoClassifierStatus({ videoResult = null, currentAsmId = null, vReport = null } = {}) {
  const scopedVideoResult =
    videoResult && (!currentAsmId || !videoResult.assessment_id || videoResult.assessment_id === currentAsmId)
      ? videoResult
      : null;

  const isFailed =
    scopedVideoResult?.status?.toLowerCase() === "failed" ||
    vReport?.status?.toUpperCase() === "FAILED";

  if (isFailed) {
    return {
      state: "failed",
      scopedVideoResult,
      scorePercent: null,
      isOffline: false,
      message: "Video processing failed for this assessment.",
    };
  }

  const hasVideo = Boolean(scopedVideoResult) || Boolean(vReport && vReport.status !== "PENDING");
  if (!hasVideo) {
    return {
      state: "not_assessed",
      scopedVideoResult: null,
      scorePercent: null,
      isOffline: false,
      message: "Video assessment has not been completed.",
    };
  }

  const rawScore = vReport?.video_score ?? scopedVideoResult?.video_score ?? null;
  if (typeof rawScore === "number" && Number.isFinite(rawScore)) {
    const scorePercent = Math.round(rawScore * 100);
    return {
      state: "completed_with_score",
      scopedVideoResult,
      scorePercent,
      isOffline: false,
      message: `Video analysis and classifier prediction completed (score: ${scorePercent}%).`,
    };
  }

  return {
    state: "completed_without_score",
    scopedVideoResult,
    scorePercent: null,
    isOffline: true,
    message: "Video processing completed, but the video classifier score is unavailable.",
  };
}

export function getPredictionPanelState(apiPrediction = {}) {
  const hasVideoScore =
    apiPrediction?.video_score != null &&
    Number.isFinite(Number(apiPrediction.video_score));
  const hasFinalScore =
    apiPrediction?.final_score != null &&
    Number.isFinite(Number(apiPrediction.final_score));
  const isIntegrated =
    typeof apiPrediction?.models_evaluated === "string" &&
    apiPrediction.models_evaluated.startsWith("integrated:");

  if ((hasVideoScore || isIntegrated) && hasFinalScore) {
    return {
      isMultimodalIntegrated: true,
      finalScoreText: `${(Number(apiPrediction.final_score) * 100).toFixed(1)}%`,
      subtitleText: null,
      videoText: hasVideoScore
        ? `Completed (${(Number(apiPrediction.video_score) * 100).toFixed(1)}%)`
        : "Completed",
    };
  }

  const vStatus = apiPrediction?.video_status?.toUpperCase?.() || "";
  if (vStatus === "FAILED") {
    return {
      isMultimodalIntegrated: false,
      finalScoreText: "Video Failed",
      subtitleText: "Video processing failed",
      videoText: "Video processing failed",
    };
  }

  if (!hasVideoScore && vStatus && vStatus !== "PENDING") {
    return {
      isMultimodalIntegrated: false,
      finalScoreText: "Video Classifier Unavailable",
      subtitleText: "Video processing completed; classifier score unavailable",
      videoText: "Video processing completed (classifier score unavailable)",
    };
  }

  return {
    isMultimodalIntegrated: false,
    finalScoreText: "Not assessed",
    subtitleText: "Awaiting video assessment",
    videoText: "Not assessed",
  };
}
