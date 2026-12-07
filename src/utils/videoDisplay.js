export function resolveFeatureCount(primaryCount, secondaryCount = null) {
  return primaryCount ?? secondaryCount ?? null;
}

export function formatFeatureCount(featureCount) {
  return featureCount ?? "--";
}

export function getIllustrativeEyeContact({ childId, videoResult, hasRealQuestionnaire, qScore }) {
  if (videoResult) {
    return {
      value: `${Math.round((videoResult.valid_frame_ratio || 1.0) * 100)}%`,
      isIllustrative: false,
    };
  }
  if ((childId === 11 || childId === 13) && hasRealQuestionnaire && typeof qScore === "number" && qScore > 50) {
    return {
      value: `${Math.min(qScore + 2, 100)}%`,
      isIllustrative: true,
    };
  }
  return {
    value: "Pending",
    isIllustrative: false,
  };
}
