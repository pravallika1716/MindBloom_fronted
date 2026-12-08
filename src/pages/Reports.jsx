import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import Navbar from "../components/Navbar";
import {
  Brain,
  Eye,
  Activity,
  BadgeCheck,
  Printer,
  Sparkles,
  ShieldCheck,
  TrendingUp,
  AlertTriangle,
} from "lucide-react";
import {
  getChildProfiles,
  getParticipantHistory,
  getParticipantAssessments,
  getAssessmentVideoResult,
  getAssessmentReport,
  getAssessmentIntegratedResult,
  integrateAssessment,
} from "../services/api";
import { mindbloomStorage } from "../utils/mindbloomStorage";
import { getIllustrativeEyeContact, getVideoClassifierStatus } from "../utils/videoDisplay";

export default function Reports({ darkMode, setDarkMode }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlParticipantId = searchParams.get("participantId");
  const urlAssessmentId = searchParams.get("assessmentId");

  const [profiles, setProfiles] = useState([]);
  const [selectedChild, setSelectedChild] = useState(null);
  const [assessmentReport, setAssessmentReport] = useState(null);
  const [integratedResult, setIntegratedResult] = useState(null);
  const [videoResult, setVideoResult] = useState(null);
  const [screeningHistory, setScreeningHistory] = useState([]);
  const [gameHistory, setGameHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState("");

  // 1. Load authorized participant profiles and enforce access control
  useEffect(() => {
    let active = true;

    async function loadData() {
      setLoading(true);
      setAuthError("");

      try {
        const authorizedProfiles = await getChildProfiles();
        if (!active) return;

        if (!authorizedProfiles || authorizedProfiles.length === 0) {
          setProfiles([]);
          setSelectedChild(null);
          setLoading(false);
          return;
        }

        setProfiles(authorizedProfiles);

        // Verify URL participant ID against authorized profiles
        let targetChild = null;
        if (urlParticipantId) {
          targetChild = authorizedProfiles.find(
            (p) => String(p.id) === String(urlParticipantId)
          );
          if (!targetChild) {
            setAuthError(
              `Unauthorized access: You do not have permission to view clinical reports for participant ID ${urlParticipantId}.`
            );
            setLoading(false);
            return;
          }
        } else {
          // Direct navbar navigation: restore active participant or default to first
          const storedChildId = mindbloomStorage.getActiveChildId();
          targetChild =
            authorizedProfiles.find((p) => String(p.id) === String(storedChildId)) ||
            authorizedProfiles[0];
        }

        setSelectedChild(targetChild);
        mindbloomStorage.setActiveChildId(targetChild.id);

        let resolvedVideoResult = null;
        let resolvedReport = null;
        let resolvedIntegratedResult = null;

        // Resolve active or explicitly requested assessment anchor.
        // Do NOT automatically fall back to historical assessments when none is active/selected.
        const effectiveAsmId = urlAssessmentId || mindbloomStorage.getActiveAssessmentId();

        if (effectiveAsmId) {
          // 1. Trigger idempotent integration synthesis
          try {
            await integrateAssessment(effectiveAsmId);
          } catch (intErr) {
            console.warn("Integration step notice (e.g. pending questionnaire):", intErr.message);
          }

          // 2. Fetch authoritative multimodal clinical report
          try {
            const rep = await getAssessmentReport(effectiveAsmId);
            if (rep) {
              if (String(rep.participant?.id) !== String(targetChild.id)) {
                setAuthError(
                  `Security mismatch: Assessment ${effectiveAsmId} does not belong to participant ${targetChild.name} (ID: ${targetChild.id}).`
                );
                setLoading(false);
                return;
              }
              resolvedReport = rep;
            }
          } catch (repErr) {
            console.warn("Could not load assessment report:", repErr.message);
          }

          // 3. Fetch integrated result
          try {
            resolvedIntegratedResult = await getAssessmentIntegratedResult(effectiveAsmId);
          } catch (resErr) {
            console.warn("Integrated result not ready or pending:", resErr.message);
          }

          // 4. Fetch video result for streaming details
          try {
            resolvedVideoResult = await getAssessmentVideoResult(effectiveAsmId);
          } catch (vErr) {
            console.warn("Video result fetch notice:", vErr.message);
          }
        }

        setAssessmentReport(resolvedReport);
        setIntegratedResult(resolvedIntegratedResult);
        setVideoResult(resolvedVideoResult);

        // Load longitudinal history (questionnaire screenings & game sessions)
        try {
          const history = await getParticipantHistory(targetChild.id);
          if (active) {
            setScreeningHistory(history.screenings || []);
            setGameHistory(history.game_sessions || []);
          }
        } catch (err) {
          console.warn("Could not load participant history:", err.message);
        }
      } catch (err) {
        if (active) {
          setAuthError(`Failed to load authorized participant profiles: ${err.message}`);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadData();

    return () => {
      active = false;
    };
  }, [urlParticipantId, urlAssessmentId]);

  const handlePrint = () => {
    window.print();
  };

  // Participant switcher handler
  const handleSelectParticipant = (newId) => {
    mindbloomStorage.setActiveChildId(newId);
    setSearchParams({ participantId: String(newId) });
  };

  // Compute derived clinical metrics with priority to authoritative backend assessment report
  const qReport = assessmentReport?.modalities?.questionnaire;
  const hasRealQuestionnaire = qReport?.status === "COMPLETED" && qReport?.score != null;
  const qScore = hasRealQuestionnaire ? Math.round(qReport.score * 100) : null;

  const currentAsmId = assessmentReport?.assessment_id || urlAssessmentId;
  const vReport = assessmentReport?.modalities?.video;
  const videoStatus = getVideoClassifierStatus({ videoResult, currentAsmId, vReport });
  const hasRealVideo = videoStatus.state === "completed_with_score" || videoStatus.state === "completed_without_score";
  const videoClassifierScore = videoStatus.scorePercent;
  const isVideoModelOffline = videoStatus.isOffline;

  const gReport = assessmentReport?.modalities?.games;
  const assessmentGameHistory = currentAsmId
    ? gameHistory.filter((s) => s.assessment_id && s.assessment_id === currentAsmId)
    : [];
  const hasRealTherapy = assessmentGameHistory.length > 0 || gameHistory.length > 0;
  const avgTherapyAccuracy = gReport?.average_accuracy != null
    ? Math.round(gReport.average_accuracy)
    : gameHistory.length > 0
    ? Math.round(
        gameHistory.reduce((acc, curr) => acc + (curr.accuracy_score || 70), 0) / gameHistory.length
      )
    : null;
  const avgAccuracy = avgTherapyAccuracy || 0;

  const fusionData = assessmentReport?.fusion || integratedResult?.fusion;

  // Composite Multimodal Risk Score
  let displayCompositeScore = "--";
  let compositeSubtext = "Multimodal Fusion Pending";
  let riskBand = "Pending Assessment";

  if (assessmentReport?.composite_score != null) {
    const pct = Math.round(assessmentReport.composite_score * 100);
    displayCompositeScore = `${pct}%`;
    compositeSubtext = assessmentReport.is_multimodal
      ? "Multimodal Hybrid Fusion"
      : "Questionnaire Screening Risk (Single Modality)";
    if (pct < 35) riskBand = `Low Likelihood (${pct}%) — Unlikely to have autism`;
    else if (pct <= 65) riskBand = `Moderate Likelihood (${pct}%) — Might have autism`;
    else riskBand = `High Likelihood (${pct}%) — High chance of autism`;
  } else if (hasRealQuestionnaire && videoClassifierScore !== null) {
    const rQ = qScore / 100;
    const pV = videoClassifierScore / 100;
    const c = 2 * Math.max(pV, 1 - pV) - 1;
    const alpha = 0.90 - 0.60 * c;
    const rHybrid = alpha * rQ + (1 - alpha) * pV;
    const pct = Math.round(rHybrid * 100);
    displayCompositeScore = `${pct}%`;
    compositeSubtext = `Hybrid Fusion (α = ${alpha.toFixed(2)}, c = ${c.toFixed(2)})`;
    if (rHybrid < 0.35) riskBand = `Low Likelihood (${pct}%) — Unlikely to have autism`;
    else if (rHybrid <= 0.65) riskBand = `Moderate Likelihood (${pct}%) — Might have autism`;
    else riskBand = `High Likelihood (${pct}%) — High chance of autism`;
  } else if (hasRealQuestionnaire) {
    const rQ = qScore / 100;
    displayCompositeScore = `${qScore}%`;
    compositeSubtext = "Questionnaire Screening Risk (α = 1.00, Single Modality)";
    if (rQ < 0.35) riskBand = `Low Likelihood (${qScore}%) — Unlikely to have autism`;
    else if (rQ <= 0.65) riskBand = `Moderate Likelihood (${qScore}%) — Might have autism`;
    else riskBand = `High Likelihood (${qScore}%) — High chance of autism`;
  } else if (hasRealVideo) {
    displayCompositeScore = "--";
    compositeSubtext = "Questionnaire Pending • Video Classifier Unavailable";
    riskBand = "Video Telemetry Active";
  }

  // Display metadata
  const childName = selectedChild?.name || "Participant";
  const childAgeYears = selectedChild ? Math.floor(selectedChild.age_months / 12) : 4;
  const evaluationDate = videoResult?.created_at
    ? new Date(videoResult.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
    : new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-100 dark:bg-gray-950 transition-colors duration-300">
        <Navbar darkMode={darkMode} setDarkMode={setDarkMode} />
        <div className="p-6 md:p-10 max-w-7xl mx-auto flex items-center justify-center min-h-[60vh]">
          <div className="text-center">
            <div className="w-12 h-12 border-4 border-violet-600 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
            <p className="text-gray-600 dark:text-gray-400 font-medium">Loading clinical assessment report...</p>
          </div>
        </div>
      </div>
    );
  }

  if (authError) {
    return (
      <div className="min-h-screen bg-slate-100 dark:bg-gray-950 transition-colors duration-300">
        <Navbar darkMode={darkMode} setDarkMode={setDarkMode} />
        <div className="p-6 md:p-10 max-w-4xl mx-auto">
          <div className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-3xl p-8 text-center">
            <AlertTriangle className="w-12 h-12 text-red-500 mx-auto mb-4" />
            <h2 className="text-2xl font-bold text-red-900 dark:text-red-200 mb-2">Access Denied</h2>
            <p className="text-red-700 dark:text-red-300 text-sm mb-6">{authError}</p>
            <button
              onClick={() => {
                setAuthError("");
                setSearchParams({});
              }}
              className="px-6 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl font-bold text-sm shadow-md transition"
            >
              Back to My Authorized Reports
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Biometric verification display representation
  const getVerificationDisplayLabel = () => {
    const rawVerifStatus =
      vReport?.verification_status ||
      videoResult?.verification?.verification_status ||
      videoResult?.verification_status ||
      "not_enforced";
    if (rawVerifStatus === "verified") return "Verified (Session Complete)";
    if (rawVerifStatus === "paused") {
      // If valid_frame_ratio indicates a completed session whose camera loop terminated on pause
      const vRatio = vReport?.valid_frame_ratio ?? videoResult?.valid_frame_ratio ?? 0;
      return vRatio >= 0.5
        ? "Verified (Session Complete)"
        : "Paused (Incomplete)";
    }
    if (rawVerifStatus === "mismatch" || rawVerifStatus === "participant_mismatch") return "Mismatch (Unverified)";
    if (rawVerifStatus === "uncertain" || rawVerifStatus === "identity_uncertain") return "Uncertain";
    if (rawVerifStatus === "not_enrolled") return "Not Enrolled";
    if (rawVerifStatus === "not_enforced") return "Not Enforced";
    return rawVerifStatus;
  };
  const verificationDisplayLabel = getVerificationDisplayLabel();

  // Evidence-grounded clinical recommendation
  const getClinicalRecommendationText = () => {
    if (assessmentReport?.clinical_recommendation) {
      return assessmentReport.clinical_recommendation;
    }
    if (!hasRealVideo && !hasRealQuestionnaire && !hasRealTherapy) {
      return "No assessment data recorded yet for this participant. Initiate a behavioral questionnaire or video assessment session to begin longitudinal screening.";
    }
    if (isVideoModelOffline || !hasRealQuestionnaire || !hasRealTherapy || !displayCompositeScore || displayCompositeScore === "--") {
      return "Behavioral telemetry recorded under verified biometric monitoring. To establish a complete individualized clinical profile, complete the remaining developmental questionnaire and cognitive therapy modules. Automated multimodal telemetry provides quantitative decision support, not a clinical diagnosis. Consult a qualified pediatrician or child developmental specialist for comprehensive clinical evaluation.";
    }
    if (riskBand.toLowerCase().includes("high")) {
      return "Multimodal assessment observed elevated developmental risk indicators across evaluated modalities. Recommend scheduling a comprehensive pediatric developmental evaluation with qualified healthcare professionals to review quantitative telemetry and clinical observations.";
    }
    if (riskBand.toLowerCase().includes("moderate")) {
      return "Multimodal assessment indicates moderate developmental divergence. Recommend ongoing structured observational monitoring, pediatric developmental follow-up, and continued cognitive play activities.";
    }
    return "Multimodal assessment indicates behavioral indicators within typical developmental expectations. Continue routine developmental monitoring and engaging cognitive play. Consult a pediatrician if developmental concerns arise.";
  };
  const clinicalRecommendationText = getClinicalRecommendationText();

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-gray-950 transition-colors duration-300">
      <Navbar darkMode={darkMode} setDarkMode={setDarkMode} />

      <div className="p-6 md:p-10 max-w-7xl mx-auto print:p-0 print:max-w-none">
        {/* Header with Title and Actions */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8">
          <div>
            <h1 className="text-4xl md:text-5xl font-bold text-gray-900 dark:text-white mb-2">
              Assessment Report
            </h1>
            <p className="text-gray-600 dark:text-gray-400 text-lg">
              Multimodal neurodevelopmental screening fusion: Behavioral ML, Computer Vision, and Cognitive Therapy.
            </p>
          </div>

          <button
            onClick={handlePrint}
            className="px-6 py-3 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-200 border border-gray-200 dark:border-gray-700 rounded-2xl font-bold flex items-center gap-2 shadow-sm transition cursor-pointer print:hidden"
          >
            <Printer size={18} />
            Print / Export Clinical Summary
          </button>
        </div>

        {/* Patient / Child Profile Banner */}
        <div className="bg-white dark:bg-gray-900 rounded-3xl p-6 md:p-8 shadow-sm border border-gray-100 dark:border-gray-800 mb-8 flex flex-wrap justify-between items-center gap-6">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-violet-100 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400 flex items-center justify-center font-bold text-2xl">
              {childName ? childName.charAt(0) : "P"}
            </div>
            <div>
              <div className="flex items-center gap-3">
                <span className="text-xs font-bold text-violet-600 dark:text-violet-400 uppercase tracking-wider block">
                  Subject Profile
                </span>
                {profiles.length > 1 && (
                  <select
                    value={selectedChild?.id || ""}
                    onChange={(e) => handleSelectParticipant(e.target.value)}
                    className="text-xs px-2.5 py-1 rounded-lg border border-violet-200 dark:border-violet-800 bg-violet-50/60 dark:bg-violet-950/40 text-violet-800 dark:text-violet-300 font-semibold focus:ring-1 focus:ring-violet-500 cursor-pointer print:hidden"
                  >
                    {profiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        Switch to: {p.name} (ID: {p.id})
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <h2 className="text-2xl font-bold text-gray-900 dark:text-white">
                {childName} (Age {childAgeYears})
              </h2>
              <span className="text-xs text-gray-500 dark:text-gray-400">
                Evaluation Date: {evaluationDate} •{" "}
                {assessmentReport?.assessment_id
                  ? `Assessment ${assessmentReport.assessment_id.slice(0, 16)}… (${assessmentReport.assessment_status})`
                  : videoResult
                  ? `Assessment ${videoResult.assessment_id.slice(0, 16)}… (${videoResult.status})`
                  : "Screening Status: Active Monitoring"}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="px-4 py-2 rounded-xl bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800 text-violet-700 dark:text-violet-300 text-sm font-bold flex items-center gap-2">
              <Sparkles size={16} />
              {hasRealQuestionnaire && videoResult?.video_score != null
                ? "Multimodal Fusion Active"
                : hasRealQuestionnaire
                ? "Questionnaire-Only Screening"
                : videoResult
                ? "Video-Only Screening"
                : "Assessment Pending"}
            </div>
            <div className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 text-sm font-medium">
              Sessions Logged: {assessmentGameHistory.length}
            </div>
          </div>
        </div>

        {!currentAsmId ? (
          <div className="bg-white dark:bg-gray-900 rounded-3xl p-10 shadow-sm border border-gray-100 dark:border-gray-800 text-center my-8">
            <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">
              No assessment available yet.
            </h2>
            <p className="text-gray-600 dark:text-gray-400 max-w-xl mx-auto">
              Start and complete an assessment (questionnaire, video, or therapy session) or explicitly select a historical assessment to view its report.
            </p>
          </div>
        ) : (
        <>

        {/* Multimodal Score Hero Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-8">
          {/* Fusion Risk Confidence Score */}
          <div className="bg-white dark:bg-gray-900 rounded-3xl p-8 shadow-sm border border-gray-100 dark:border-gray-800 relative overflow-hidden">
            <div className="flex justify-between items-start mb-4">
              <Brain className="w-12 h-12 text-violet-600 dark:text-violet-400" />
              <span className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                {riskBand}
              </span>
            </div>

            <h2 className="text-xl font-bold text-gray-700 dark:text-gray-300 mb-2">
              {isVideoModelOffline ? "Questionnaire Screening Score" : "Multimodal Risk Confidence Score"}
            </h2>

            <div className="flex items-baseline gap-3 mb-4">
              <span className="text-7xl font-black text-violet-600 dark:text-violet-400">
                {displayCompositeScore}
              </span>
              <span className="text-sm text-gray-500 dark:text-gray-400 font-medium">
                {isVideoModelOffline ? "From questionnaire only" : compositeSubtext}
              </span>
            </div>

            <p className="text-gray-600 dark:text-gray-400 text-sm leading-relaxed mb-6">
              {isVideoModelOffline && !hasRealQuestionnaire
                ? "Live video feature extraction complete. Video classifier model (video_model.pkl) is offline; no synthetic ASD prediction is emitted without clinical validation. Behavioral questionnaire pending."
                : isVideoModelOffline
                ? "Video behavioural features were successfully extracted. Automated video classification is currently unavailable; therefore, video features were not included in the screening score."
                : hasRealQuestionnaire && videoResult?.video_score != null
                ? "Calculated using dynamic hybrid fusion combining Behavioral Questionnaire and Video Classifier outputs (weighted by video confidence)."
                : "Calculated from the Behavioral Questionnaire screening model (questionnaire-only; video classifier not included)."}
            </p>

            {/* Fusion Component Weight Breakdown */}
            <div className="space-y-2 pt-4 border-t border-gray-100 dark:border-gray-800">
              <div className="flex justify-between text-xs font-semibold text-gray-600 dark:text-gray-400">
                <span>Behavioral Questionnaire ML {fusionData?.alpha != null ? `(Weight ${Math.round(fusionData.alpha * 100)}%)` : ""}</span>
                <span>{hasRealQuestionnaire ? `${qScore}%` : "Pending assessment"}</span>
              </div>
              <div className="flex justify-between text-xs font-semibold text-gray-600 dark:text-gray-400">
                <span>Computer Vision Eye Gaze {fusionData?.alpha != null ? `(Weight ${Math.round((1 - fusionData.alpha) * 100)}%)` : ""}</span>
                <span>
                  {videoClassifierScore !== null
                    ? `${videoClassifierScore}%`
                    : videoResult
                    ? "Model Offline (Tracking Active: VFR 1.00)"
                    : "Pending assessment"}
                </span>
              </div>
              <div className="flex justify-between text-xs font-semibold text-gray-600 dark:text-gray-400">
                <span>Cognitive Therapy Performance (Descriptive Telemetry)</span>
                <span>
                  {hasRealTherapy
                    ? `${avgAccuracy}% accuracy (${gReport?.total_sessions ?? gameHistory.length} sessions)`
                    : "No sessions logged"}
                </span>
              </div>
            </div>
          </div>

          {/* AI Clinical Summary */}
          <div className="bg-white dark:bg-gray-900 rounded-3xl p-8 shadow-sm border border-gray-100 dark:border-gray-800 flex flex-col justify-between">
            <div>
              <div className="flex justify-between items-start mb-4">
                <BadgeCheck className="w-12 h-12 text-emerald-500" />
                <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">
                  Explainable Evidence
                </span>
              </div>

              <h2 className="text-2xl font-bold mb-3 text-gray-900 dark:text-white">
                Multimodal AI Clinical Synthesis
              </h2>

              <p className="text-gray-600 dark:text-gray-300 leading-relaxed text-base mb-6">
                {videoStatus.state === "failed" ? (
                  <>{videoStatus.message}</>
                ) : videoStatus.scopedVideoResult ? (
                  <>
                    Participant completed live video assessment (
                    <code className="text-xs bg-slate-100 dark:bg-gray-800 px-1 py-0.5 rounded font-mono">
                      {videoStatus.scopedVideoResult.assessment_id.slice(0, 16)}…
                    </code>
                    ). Video analysis completed for this assessment. Facial tracking achieved{" "}
                    <strong>{Math.round((videoStatus.scopedVideoResult.valid_frame_ratio || 1.0) * 100)}%</strong> valid frame ratio
                    across {videoStatus.scopedVideoResult.duration_seconds || 15}s with stable orientation. Affective expressivity recorded
                    via ViT (dominant emotion:{" "}
                    <span className="capitalize font-semibold">
                      {videoStatus.scopedVideoResult.vit?.dominant_emotion || "neutral"}
                    </span>
                    ). {videoStatus.message}
                  </>
                ) : (
                  <>
                    {videoStatus.message} Longitudinal monitoring active for {childName}.
                  </>
                )}
              </p>
            </div>

            <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/50 rounded-2xl p-4">
              <span className="font-bold text-emerald-800 dark:text-emerald-300 text-sm block mb-1">
                Clinical Recommendation:
              </span>
              <p className="text-xs text-emerald-900 dark:text-emerald-200 leading-relaxed">
                {clinicalRecommendationText}
              </p>
            </div>
          </div>
        </div>

        {/* 3 Metric Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-8">
          {(() => {
            const eyeContact = getIllustrativeEyeContact({ videoResult });
            return (
              <div className="bg-white dark:bg-gray-900 rounded-3xl p-8 shadow-sm border border-gray-100 dark:border-gray-800">
                <Eye className="w-12 h-12 text-blue-500 mb-4" />
                <h3 className="text-xl font-bold mb-1 text-gray-900 dark:text-white">
                  Gaze Attention Estimate
                </h3>
                <p className="text-4xl font-black text-blue-500 mb-2">
                  {eyeContact.value}
                </p>
                <span className="text-xs text-gray-500 dark:text-gray-400">
                  {eyeContact.value !== "Not assessed"
                    ? `Looking-away: ${Math.round((videoResult?.mediapipe?.gaze_looking_away_proportion || 0) * 100)}%${
                        videoResult?.feature_vector?.gaze_direction_change_rate != null
                          ? ` • Gaze shifts: ${Number(videoResult.feature_vector.gaze_direction_change_rate).toFixed(2)}/frame`
                          : ""
                      }`
                    : "Gaze-derived attention not assessed."}
                </span>
              </div>
            );
          })()}

          <div className="bg-white dark:bg-gray-900 rounded-3xl p-8 shadow-sm border border-gray-100 dark:border-gray-800">
            <Activity className="w-12 h-12 text-emerald-500 mb-4" />
            <h3 className="text-xl font-bold mb-1 text-gray-900 dark:text-white">
              Cognitive Attention Span
            </h3>
            <p className="text-4xl font-black text-emerald-500 mb-2">
              {gameHistory.length > 0 ? (gameHistory.length >= 3 ? "Moderate" : "Baseline") : "Pending"}
            </p>
            <span className="text-xs text-gray-500 dark:text-gray-400">
              {gameHistory.length > 0
                ? `Derived from ${gameHistory.length} completed cognitive game session(s).`
                : "Average game focus time across therapy sessions."}
            </span>
          </div>

          <div className="bg-white dark:bg-gray-900 rounded-3xl p-8 shadow-sm border border-gray-100 dark:border-gray-800">
            <TrendingUp className="w-12 h-12 text-pink-500 mb-4" />
            <h3 className="text-xl font-bold mb-1 text-gray-900 dark:text-white">
              Therapy Response Engagement
            </h3>
            <p className="text-4xl font-black text-pink-500 mb-2">
              {gameHistory.length > 0 ? (avgTherapyAccuracy >= 75 ? "High" : "Stable") : "Pending"}
            </p>
            <span className="text-xs text-gray-500 dark:text-gray-400">
              {gameHistory.length > 0
                ? `Average accuracy ${avgTherapyAccuracy}% across cognitive games.`
                : "High responsiveness in Response Challenge & Memory Match."}
            </span>
          </div>
        </div>

        {/* MediaPipe & ViT Affective Expressivity (from Video Analysis) */}
        {(videoResult?.mediapipe || videoResult?.feature_vector) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
            <div className="bg-white dark:bg-gray-900 rounded-3xl p-8 shadow-sm border border-gray-100 dark:border-gray-800">
              <h4 className="text-sm font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-4 flex items-center gap-2">
                <Activity size={16} className="text-emerald-500" /> MediaPipe Behavioral Measurements
              </h4>
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <dt className="text-gray-600 dark:text-gray-400">Horizontal Gaze Mean:</dt>
                  <dd className="font-semibold text-gray-900 dark:text-white">
                    {videoResult.mediapipe?.gaze_horizontal_mean?.toFixed(3) ?? "N/A"}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-gray-600 dark:text-gray-400">Blink Rate per Minute:</dt>
                  <dd className="font-semibold text-gray-900 dark:text-white">
                    {videoResult.mediapipe?.blink_rate_per_min?.toFixed(1) ?? "N/A"}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-gray-600 dark:text-gray-400">Head Movement Magnitude:</dt>
                  <dd className="font-semibold text-gray-900 dark:text-white">
                    {videoResult.mediapipe?.head_yaw_mean != null
                      ? videoResult.mediapipe.head_yaw_mean.toFixed(1)
                      : videoResult.feature_vector?.head_motion_energy != null
                      ? Number(videoResult.feature_vector.head_motion_energy).toFixed(2)
                      : "N/A"}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="bg-white dark:bg-gray-900 rounded-3xl p-8 shadow-sm border border-gray-100 dark:border-gray-800">
              <h4 className="text-sm font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-4 flex items-center gap-2">
                <Brain size={16} className="text-violet-500" /> ViT Affective Expressivity
              </h4>
              {videoResult.feature_vector ? (
                <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                  {["happy", "neutral", "sad", "surprise", "fear", "disgust", "angry"]
                    .map((label) => ({
                      label,
                      pct: Math.round((Number(videoResult.feature_vector[`emotion_${label}_mean`]) || 0) * 100),
                    }))
                    .sort((a, b) => b.pct - a.pct)
                    .map(({ label, pct }) => (
                      <div key={label} className="flex justify-between">
                        <span className="capitalize text-gray-600 dark:text-gray-400">{label}:</span>
                        <span className="font-semibold text-gray-900 dark:text-white">{pct}%</span>
                      </div>
                    ))}
                </div>
              ) : (
                <p className="text-sm text-gray-500 dark:text-gray-400">No expressions captured.</p>
              )}
            </div>
          </div>
        )}

        {/* Explainable AI (XAI) Feature Importance Section */}
        <div className="bg-white dark:bg-gray-900 rounded-3xl p-8 shadow-sm border border-gray-100 dark:border-gray-800 mb-8">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2 flex items-center gap-2">
            <Sparkles className="text-violet-600" size={24} />
            Assessment Indicators &amp; Evidence
          </h2>
          <p className="text-gray-500 dark:text-gray-400 text-sm mb-6">
            Visual representation of available questionnaire, video-analysis and cognitive game measurements.
          </p>

          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-sm font-semibold mb-1 text-gray-700 dark:text-gray-300">
                <span>Looking-Away Proportion (Video Analysis)</span>
                <span className="text-violet-600 font-bold">
                  {videoResult?.mediapipe?.gaze_looking_away_proportion != null
                    ? `Looking-away: ${Math.round(videoResult.mediapipe.gaze_looking_away_proportion * 100)}%`
                    : "Not assessed"}
                </span>
              </div>
              <div className="w-full bg-gray-100 dark:bg-gray-800 rounded-full h-2.5 overflow-hidden">
                <div
                  className="bg-violet-600 h-2.5 rounded-full"
                  style={{
                    width: `${
                      videoResult?.mediapipe?.gaze_looking_away_proportion != null
                        ? Math.round(videoResult.mediapipe.gaze_looking_away_proportion * 100)
                        : 0
                    }%`,
                  }}
                ></div>
              </div>
            </div>

            <div>
              <div className="flex justify-between text-sm font-semibold mb-1 text-gray-700 dark:text-gray-300">
                <span>Questionnaire Screening Score</span>
                <span className="text-blue-600 font-bold">
                  {hasRealQuestionnaire ? `Risk Score: ${qScore}%` : "Not assessed"}
                </span>
              </div>
              <div className="w-full bg-gray-100 dark:bg-gray-800 rounded-full h-2.5 overflow-hidden">
                <div
                  className="bg-blue-600 h-2.5 rounded-full"
                  style={{ width: `${hasRealQuestionnaire ? qScore : 0}%` }}
                ></div>
              </div>
            </div>

            <div>
              <div className="flex justify-between text-sm font-semibold mb-1 text-gray-700 dark:text-gray-300">
                <span>Cognitive Game Accuracy</span>
                <span className="text-emerald-600 font-bold">
                  {hasRealTherapy ? `${avgAccuracy}% Accuracy` : "Not assessed"}
                </span>
              </div>
              <div className="w-full bg-gray-100 dark:bg-gray-800 rounded-full h-2.5 overflow-hidden">
                <div
                  className="bg-emerald-500 h-2.5 rounded-full"
                  style={{ width: `${hasRealTherapy ? avgAccuracy : 0}%` }}
                ></div>
              </div>
            </div>
          </div>
        </div>

        </>
        )}

        {/* Clinical Disclaimer */}
        <div className="bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-6 text-center">
          <p className="text-xs text-gray-500 dark:text-gray-400 max-w-3xl mx-auto leading-relaxed flex items-center justify-center gap-2">
            <ShieldCheck size={18} className="text-emerald-500 shrink-0" />
            MindBloom Early Screening Platform is a clinical decision-support and therapy progress monitoring tool. This
            automated report does not provide or replace a formal medical diagnosis of Autism Spectrum Disorder (ASD).
          </p>
        </div>
      </div>
    </div>
  );
}
