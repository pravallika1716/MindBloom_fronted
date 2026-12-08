export async function submitGameCompletion({
  sessionId,
  payload,
  completeFn,
  isSubmitting = false,
}) {
  if (isSubmitting) {
    return { ok: false, skipped: true, error: "Submission already in progress." };
  }
  if (!sessionId) {
    return { ok: false, skipped: true, error: "No active backend session ID." };
  }
  try {
    const res = await completeFn(sessionId, payload);
    return { ok: true, res };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || "Failed to submit final metrics to backend",
    };
  }
}
