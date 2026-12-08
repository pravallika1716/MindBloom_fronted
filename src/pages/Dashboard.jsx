import { useState, useEffect } from "react";
import { Link, useSearchParams, useLocation } from "react-router-dom";
import Navbar from "../components/Navbar";
import {
  Brain,
  Eye,
  Activity,
  HeartPulse,
  Gamepad2,
  ArrowRight,
  AlertTriangle,
  RefreshCw,
  Play,
  CheckCircle2,
  FileText,
  ShieldCheck,
  Stethoscope,
  Calendar,
  Users,
} from "lucide-react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import {
  getChildProfiles,
  getParticipantAssessments,
  getAssessmentReport,
  getParticipantHistory,
  getUserRole,
} from "../services/api";
import { mindbloomStorage } from "../utils/mindbloomStorage";

export default function Dashboard({ darkMode, setDarkMode }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const accessNotice = location.state?.accessNotice;
  const urlParticipantId = searchParams.get("participantId");
  const urlAssessmentId = searchParams.get("assessmentId");

  const [userRole, setUserRole] = useState(getUserRole());
  const isClinician = userRole === "CLINICIAN";

  // Caregiver state
  const [profiles, setProfiles] = useState([]);
  const [selectedChild, setSelectedChild] = useState(null);
  const [activeAssessmentId, setActiveAssessmentId] = useState(null);
  const [assessmentReport, setAssessmentReport] = useState(null);
  const [screeningHistory, setScreeningHistory] = useState([]);
  const [sessions, setSessions] = useState([]);

  // Clinician state
  const [clinicianSummaries, setClinicianSummaries] = useState([]);

  // Shared state
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;

    async function loadDashboardData() {
      setLoading(true);
      setError("");

      const currentRole = getUserRole();
      if (active) setUserRole(currentRole);

      try {
        if (currentRole === "CLINICIAN") {
          // ========================================================
          // CLINICIAN WORKFLOW: Fetch actively assigned participants
          // ========================================================
          const assignedProfiles = await getChildProfiles();
          if (!active) return;

          if (!assignedProfiles || assignedProfiles.length === 0) {
            setClinicianSummaries([]);
            setLoading(false);
            return;
          }

          // Populate per-participant summaries using existing assessment & history APIs
          const summaries = await Promise.all(
            assignedProfiles.map(async (child) => {
              let latestAssessment = null;
              let latestScreening = null;
              let gameCount = 0;
              let avgGameAccuracy = null;
              let accessError = null;

              try {
                const [asmList, history] = await Promise.all([
                  getParticipantAssessments(child.id).catch((err) => {
                    if (
                      err?.status === 403 ||
                      String(err?.message).toLowerCase().includes("access denied") ||
                      String(err?.message).toLowerCase().includes("forbidden")
                    ) {
                      accessError = "Assignment revoked or access denied";
                    }
                    return [];
                  }),
                  getParticipantHistory(child.id).catch((err) => {
                    if (
                      err?.status === 403 ||
                      String(err?.message).toLowerCase().includes("access denied") ||
                      String(err?.message).toLowerCase().includes("forbidden")
                    ) {
                      accessError = "Assignment revoked or access denied";
                    }
                    return { screenings: [], game_sessions: [] };
                  }),
                ]);

                if (asmList && asmList.length > 0) {
                  latestAssessment =
                    asmList.find(
                      (a) => a.status === "COMPLETED" || a.status === "VIDEO_COMPLETED"
                    ) || asmList[0];
                }

                if (history?.screenings && history.screenings.length > 0) {
                  latestScreening = history.screenings[0];
                }

                if (history?.game_sessions && history.game_sessions.length > 0) {
                  gameCount = history.game_sessions.length;
                  const totalAcc = history.game_sessions.reduce(
                    (acc, curr) => acc + (curr.accuracy_score || 0),
                    0
                  );
                  avgGameAccuracy = Math.round(totalAcc / gameCount);
                }
              } catch (childErr) {
                console.warn(`Error resolving metrics for participant ${child.id}:`, childErr);
              }

              return {
                ...child,
                latestAssessment,
                latestScreening,
                gameCount,
                avgGameAccuracy,
                accessError,
              };
            })
          );

          if (!active) return;
          setClinicianSummaries(summaries);
          setLoading(false);
          return;
        }

        // ========================================================
        // CAREGIVER WORKFLOW: Fetch owned participants & active child
        // ========================================================
        const authorizedProfiles = await getChildProfiles();
        if (!active) return;

        if (!authorizedProfiles || authorizedProfiles.length === 0) {
          setProfiles([]);
          setSelectedChild(null);
          setActiveAssessmentId(null);
          setAssessmentReport(null);
          setScreeningHistory([]);
          setSessions([]);
          setLoading(false);
          return;
        }

        setProfiles(authorizedProfiles);

        // Resolve selected child
        let targetChild = null;
        if (urlParticipantId) {
          targetChild = authorizedProfiles.find(
            (p) => String(p.id) === String(urlParticipantId)
          );
        }
        if (!targetChild) {
          const storedChildId = mindbloomStorage.getActiveChildId();
          targetChild =
            authorizedProfiles.find((p) => String(p.id) === String(storedChildId)) ||
            authorizedProfiles[0];
        }

        setSelectedChild(targetChild);
        mindbloomStorage.setActiveChildId(targetChild.id);

        // Resolve active assessment
        let resolvedAssessmentId = null;
        let resolvedReport = null;

        try {
          const asmList = await getParticipantAssessments(targetChild.id);
          if (asmList && asmList.length > 0) {
            if (urlAssessmentId) {
              const matched = asmList.find((a) => a.assessment_id === urlAssessmentId);
              if (matched) resolvedAssessmentId = matched.assessment_id;
            }
            if (!resolvedAssessmentId) {
              const completed = asmList.find(
                (a) => a.status === "COMPLETED" || a.status === "VIDEO_COMPLETED"
              );
              resolvedAssessmentId = completed ? completed.assessment_id : asmList[0].assessment_id;
            }
          }
        } catch (asmErr) {
          console.warn("Could not query participant assessments:", asmErr.message);
        }

        if (!active) return;

        setActiveAssessmentId(resolvedAssessmentId);

        // Fetch authoritative report
        if (resolvedAssessmentId) {
          try {
            const rep = await getAssessmentReport(resolvedAssessmentId);
            if (rep && String(rep.participant?.id) === String(targetChild.id)) {
              resolvedReport = rep;
            }
          } catch (repErr) {
            console.warn("Could not query assessment report:", repErr.message);
          }
        }

        if (!active) return;
        setAssessmentReport(resolvedReport);

        // Fetch longitudinal screening and cognitive game history
        try {
          const history = await getParticipantHistory(targetChild.id);
          if (active) {
            setScreeningHistory(history.screenings || []);
            setSessions(history.game_sessions || []);
          }
        } catch (histErr) {
          console.warn("Could not query participant history:", histErr.message);
          if (active) {
            setScreeningHistory([]);
            setSessions([]);
          }
        }
      } catch (err) {
        console.error("Dashboard loading error:", err);
        if (active) {
          setError(err.message || "Failed to load dashboard data. Please verify your session.");
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadDashboardData();

    return () => {
      active = false;
    };
  }, [urlParticipantId, urlAssessmentId, refreshKey, isClinician]);

  // Handle retry
  const handleRetry = () => {
    setRefreshKey((k) => k + 1);
  };

  // Handle caregiver participant switching
  const handleSelectParticipant = (newChildId) => {
    mindbloomStorage.setActiveChildId(newChildId);
    mindbloomStorage.setActiveAssessmentId(null);
    setSearchParams({ participantId: String(newChildId) });
  };

  // ========================================================
  // RENDER: CLINICIAN DASHBOARD (ASSIGNED PARTICIPANTS VIEW)
  // ========================================================
  if (isClinician) {
    const totalAssigned = clinicianSummaries.length;
    const completedAssessments = clinicianSummaries.filter(
      (s) =>
        s.latestAssessment?.status === "COMPLETED" ||
        s.latestAssessment?.status === "VIDEO_COMPLETED"
    ).length;
    const totalTherapySessions = clinicianSummaries.reduce(
      (acc, s) => acc + (s.gameCount || 0),
      0
    );

    return (
      <div className="min-h-screen bg-slate-100 dark:bg-gray-950 transition-colors duration-300">
        <Navbar darkMode={darkMode} setDarkMode={setDarkMode} />

        <div className="p-6 md:p-10 max-w-7xl mx-auto">
          {/* Clinician Dashboard Header Banner */}
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <h1 className="text-4xl md:text-5xl font-bold text-gray-900 dark:text-white">
                  Clinician Dashboard
                </h1>
                <span className="px-3.5 py-1 rounded-full text-xs font-bold bg-violet-100 text-violet-800 dark:bg-violet-950/80 dark:text-violet-300 flex items-center gap-1.5 shadow-xs">
                  <Stethoscope size={13} /> Clinician Portal
                </span>
              </div>
              <p className="text-gray-600 dark:text-gray-400 text-lg">
                Longitudinal monitoring, screening review, and cognitive therapy progress for assigned pediatric participants.
              </p>
            </div>

            {totalAssigned > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-gray-700 dark:text-gray-300 shadow-xs flex items-center gap-1.5">
                  <Users size={14} className="text-violet-600" />
                  {totalAssigned} Assigned Patient{totalAssigned === 1 ? "" : "s"}
                </span>
                <span className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-gray-700 dark:text-gray-300 shadow-xs flex items-center gap-1.5">
                  <Calendar size={14} className="text-emerald-500" />
                  {completedAssessments} Completed Evaluation{completedAssessments === 1 ? "" : "s"}
                </span>
                <span className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-gray-700 dark:text-gray-300 shadow-xs flex items-center gap-1.5">
                  <Gamepad2 size={14} className="text-blue-500" />
                  {totalTherapySessions} Therapy Session{totalTherapySessions === 1 ? "" : "s"}
                </span>
              </div>
            )}
          </div>

          {/* Role Access Notice (e.g. redirected from caregiver screening workflow) */}
          {accessNotice && (
            <div className="mb-6 p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-sm flex items-center gap-3 shadow-xs">
              <ShieldCheck className="w-5 h-5 text-amber-600 shrink-0" />
              <span>{accessNotice}</span>
            </div>
          )}

          {/* Loading State */}
          {loading && (
            <div className="bg-white dark:bg-gray-900 p-12 rounded-3xl shadow-sm border border-gray-100 dark:border-gray-800 mb-8 text-center animate-pulse">
              <div className="w-12 h-12 rounded-full border-4 border-violet-600 border-t-transparent animate-spin mx-auto mb-4" />
              <p className="text-gray-600 dark:text-gray-300 font-semibold text-lg">
                Loading assigned participant roster and clinical records...
              </p>
            </div>
          )}

          {/* Error State */}
          {error && !loading && (
            <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-6 rounded-3xl mb-8 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <AlertTriangle className="w-6 h-6 text-rose-600 dark:text-rose-400 shrink-0" />
                <div>
                  <h3 className="font-bold text-rose-900 dark:text-rose-200">
                    Clinical Data Synchronization Notice
                  </h3>
                  <p className="text-sm text-rose-700 dark:text-rose-300">{error}</p>
                </div>
              </div>
              <button
                onClick={handleRetry}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold text-sm transition flex items-center gap-2 cursor-pointer shadow-sm"
              >
                <RefreshCw size={14} /> Retry
              </button>
            </div>
          )}

          {/* Honest Empty State: No assigned participants */}
          {!loading && !error && clinicianSummaries.length === 0 && (
            <div className="bg-white dark:bg-gray-900 rounded-3xl p-12 text-center border border-gray-100 dark:border-gray-800 shadow-sm max-w-2xl mx-auto my-12">
              <ShieldCheck className="w-16 h-16 text-violet-600 dark:text-violet-400 mx-auto mb-4" />
              <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">
                No Assigned Participants Found
              </h2>
              <p className="text-gray-600 dark:text-gray-400 mb-6">
                You do not currently have any participants assigned to your clinical account. Participant assignments must be initiated and authorized by the participant&apos;s caregiver or system administrator.
              </p>
              <div className="text-xs text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800/60 p-4 rounded-2xl max-w-lg mx-auto border border-gray-100 dark:border-gray-800">
                Once an active clinical assignment is established, participant screening assessments, video telemetry, and therapy progress will automatically populate here.
              </div>
            </div>
          )}

          {/* Content: Assigned Participants Roster */}
          {!loading && clinicianSummaries.length > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
              {clinicianSummaries.map((p) => {
                const reportUrl = `/reports?participantId=${p.id}${
                  p.latestAssessment?.assessment_id
                    ? `&assessmentId=${p.latestAssessment.assessment_id}`
                    : ""
                }`;

                const therapyReviewUrl = `/therapy?participantId=${p.id}${
                  p.latestAssessment?.assessment_id
                    ? `&assessmentId=${p.latestAssessment.assessment_id}`
                    : ""
                }`;

                const isMultimodal = Boolean(
                  p.latestScreening &&
                    p.latestScreening.models_evaluated !== "questionnaire_only" &&
                    p.latestScreening.video_score != null
                );

                const qScore =
                  p.latestScreening?.questionnaire_score != null
                    ? Math.round(p.latestScreening.questionnaire_score * 100)
                    : p.latestScreening?.hybrid_risk_score != null
                    ? Math.round(p.latestScreening.hybrid_risk_score * 100)
                    : null;

                const rawTier = p.latestScreening?.risk_tier;
                const riskTierColor =
                  rawTier?.toUpperCase() === "HIGH"
                    ? "bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300"
                    : rawTier?.toUpperCase() === "MODERATE"
                    ? "bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300"
                    : rawTier?.toUpperCase() === "LOW"
                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300"
                    : "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300";

                const assessmentDate =
                  p.latestAssessment?.completed_at ||
                  p.latestAssessment?.created_at ||
                  p.latestScreening?.created_at;

                return (
                  <div
                    key={p.id}
                    className="bg-white dark:bg-gray-900 rounded-3xl p-6 md:p-8 shadow-sm border border-gray-100 dark:border-gray-800 flex flex-col justify-between hover:shadow-md transition duration-200"
                  >
                    <div>
                      {/* Patient Card Header */}
                      <div className="flex items-start justify-between gap-4 mb-6">
                        <div className="flex items-center gap-4">
                          <div className="w-14 h-14 rounded-2xl bg-violet-100 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400 flex items-center justify-center font-bold text-2xl shrink-0">
                            {p.name ? p.name.charAt(0).toUpperCase() : "P"}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <h2 className="text-xl font-bold text-gray-900 dark:text-white">
                                {p.name}
                              </h2>
                              <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300">
                                ID: #{p.id}
                              </span>
                            </div>
                            <span className="text-sm font-medium text-gray-500 dark:text-gray-400 block mt-0.5">
                              Age {Math.floor(p.age_months / 12)} yrs
                              {p.age_months % 12 > 0 ? ` ${p.age_months % 12} mo` : ""} •{" "}
                              {p.sex?.toUpperCase() === "M" ? "Male" : p.sex?.toUpperCase() === "F" ? "Female" : "Pediatric"}
                            </span>
                          </div>
                        </div>

                        <div>
                          {p.accessError ? (
                            <span className="px-3 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300">
                              Access Revoked
                            </span>
                          ) : p.latestAssessment ? (
                            <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300">
                              {p.latestAssessment.status}
                            </span>
                          ) : (
                            <span className="px-3 py-1 rounded-full text-xs font-semibold bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300">
                              Pending Evaluation
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Access Error Banner (if assignment was revoked) */}
                      {p.accessError ? (
                        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-300 font-medium mb-6 flex items-center gap-2">
                          <AlertTriangle size={16} className="shrink-0 text-rose-600" />
                          <span>
                            Assignment Revoked: You no longer have active clinical authorization to access this participant&apos;s records.
                          </span>
                        </div>
                      ) : (
                        /* Telemetry Summary Grid */
                        <div className="grid grid-cols-2 gap-4 mb-6">
                          {/* 1. Assessment Status & Date */}
                          <div className="p-4 rounded-2xl bg-gray-50 dark:bg-gray-800/50 border border-gray-100 dark:border-gray-800">
                            <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 block mb-1">
                              Evaluation Date
                            </span>
                            <p className="text-base font-bold text-gray-900 dark:text-white">
                              {assessmentDate
                                ? new Date(assessmentDate).toLocaleDateString("en-US", {
                                    month: "short",
                                    day: "numeric",
                                    year: "numeric",
                                  })
                                : "Not Conducted"}
                            </p>
                            <span className="text-xs text-gray-400 dark:text-gray-500 block mt-0.5">
                              {p.latestAssessment ? `Status: ${p.latestAssessment.status}` : "Evaluation pending"}
                            </span>
                          </div>

                          {/* 2. Questionnaire Score & Modality */}
                          <div className="p-4 rounded-2xl bg-gray-50 dark:bg-gray-800/50 border border-gray-100 dark:border-gray-800">
                            <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 block mb-1">
                              Questionnaire Score
                            </span>
                            <div className="flex items-center gap-2">
                              <p className="text-base font-bold text-gray-900 dark:text-white">
                                {qScore !== null ? `${qScore}%` : "--"}
                              </p>
                              {rawTier && (
                                <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${riskTierColor}`}>
                                  {rawTier}
                                </span>
                              )}
                            </div>
                            <span className="text-xs text-gray-400 dark:text-gray-500 block mt-0.5">
                              {qScore !== null
                                ? isMultimodal
                                  ? "Multimodal Hybrid"
                                  : "Questionnaire-only"
                                : "Pending submission"}
                            </span>
                          </div>

                          {/* 2b. Video Assessment Score */}
                          <div className="p-4 rounded-2xl bg-gray-50 dark:bg-gray-800/50 border border-gray-100 dark:border-gray-800">
                            <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 block mb-1">
                              Video Assessment Score
                            </span>
                            <p className="text-base font-bold text-gray-900 dark:text-white">
                              {p.latestScreening?.video_score != null
                                ? `${Math.round(p.latestScreening.video_score * 100)}%`
                                : p.latestAssessment?.status === "VIDEO_COMPLETED" || p.latestAssessment?.status === "COMPLETED"
                                ? "Unavailable"
                                : "Pending"}
                            </p>
                            <span className="text-xs text-gray-400 dark:text-gray-500 block mt-0.5">
                              {p.latestScreening?.video_score != null
                                ? "Video classifier output"
                                : "Awaiting video prediction"}
                            </span>
                          </div>

                          {/* 3. Video Assessment Status */}
                          <div className="p-4 rounded-2xl bg-gray-50 dark:bg-gray-800/50 border border-gray-100 dark:border-gray-800">
                            <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 block mb-1">
                              Video Assessment
                            </span>
                            <p className="text-base font-bold text-gray-900 dark:text-white">
                              {p.latestAssessment?.latest_video?.status
                                ? p.latestAssessment.latest_video.status === "success"
                                  ? "Analyzed"
                                  : p.latestAssessment.latest_video.status
                                : p.latestAssessment?.status === "VIDEO_COMPLETED" ||
                                  p.latestAssessment?.status === "COMPLETED"
                                ? "Completed"
                                : "Pending"}
                            </p>
                            <span className="text-xs text-gray-400 dark:text-gray-500 block mt-0.5">
                              {p.latestAssessment?.latest_video?.valid_frame_ratio != null
                                ? `Tracking validity: ${Math.round(p.latestAssessment.latest_video.valid_frame_ratio * 100)}%`
                                : "Video telemetry pending"}
                            </span>
                          </div>

                          {/* 4. Therapy Session Count & Accuracy */}
                          <div className="p-4 rounded-2xl bg-gray-50 dark:bg-gray-800/50 border border-gray-100 dark:border-gray-800">
                            <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 block mb-1">
                              Therapy Telemetry
                            </span>
                            <p className="text-base font-bold text-gray-900 dark:text-white">
                              {p.gameCount} Session{p.gameCount === 1 ? "" : "s"}
                            </p>
                            <span className="text-xs text-gray-400 dark:text-gray-500 block mt-0.5">
                              {p.avgGameAccuracy !== null
                                ? `Avg Accuracy: ${p.avgGameAccuracy}%`
                                : "No sessions logged"}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Action Links (Clinicians can review reports and progress, but cannot submit questionnaires) */}
                    {!p.accessError && (
                      <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-gray-100 dark:border-gray-800">
                        <Link
                          to={reportUrl}
                          className="px-5 py-2.5 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
                        >
                          <FileText size={14} /> Review Clinical Report <ArrowRight size={14} />
                        </Link>
                        <Link
                          to={therapyReviewUrl}
                          className="px-5 py-2.5 bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-200 rounded-xl text-xs font-semibold transition flex items-center gap-1.5"
                        >
                          <Gamepad2 size={14} /> View Therapy Progress
                        </Link>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ========================================================
  // RENDER: CAREGIVER DASHBOARD (PRESERVED PHASE 1 WORKFLOW)
  // ========================================================
  const qReport = assessmentReport?.modalities?.questionnaire;
  const latestScreening = screeningHistory.length > 0 ? screeningHistory[0] : null;

  // Screening risk score (questionnaire or hybrid)
  const isMultimodal = Boolean(
    assessmentReport?.is_multimodal ||
    (latestScreening &&
      latestScreening.models_evaluated !== "questionnaire_only" &&
      latestScreening.video_score != null)
  );

  let displayRiskScore = "--";
  let riskScoreTitle = "Screening Risk Score";
  let riskScoreSubtext = "No completed screening yet";

  if (assessmentReport?.composite_score != null) {
    displayRiskScore = `${Math.round(assessmentReport.composite_score * 100)}%`;
    if (isMultimodal) {
      riskScoreTitle = "Multimodal Risk Score";
      riskScoreSubtext = "Hybrid fusion (Questionnaire + Video CV)";
    } else {
      riskScoreTitle = "Questionnaire Risk Score";
      riskScoreSubtext = "Questionnaire-only • Video assessment pending";
    }
  } else if (qReport?.score != null) {
    displayRiskScore = `${Math.round(qReport.score * 100)}%`;
    riskScoreTitle = "Questionnaire Risk Score";
    riskScoreSubtext = "Questionnaire-only • Video assessment pending";
  } else if (latestScreening) {
    const rawScore =
      latestScreening.hybrid_risk_score ??
      latestScreening.questionnaire_score;
    if (rawScore != null) {
      displayRiskScore = `${Math.round(rawScore * 100)}%`;
      if (isMultimodal) {
        riskScoreTitle = "Multimodal Risk Score";
        riskScoreSubtext = "Hybrid fusion (Questionnaire + Video CV)";
      } else {
        riskScoreTitle = "Questionnaire Risk Score";
        riskScoreSubtext = "Questionnaire-only • Video assessment pending";
      }
    }
  }

  // Risk tier & badge styling
  const rawTier =
    assessmentReport?.risk_tier ||
    latestScreening?.risk_tier ||
    (assessmentReport?.composite_score != null
      ? assessmentReport.composite_score > 0.75
        ? "High"
        : assessmentReport.composite_score > 0.45
        ? "Moderate"
        : "Low"
      : null);

  const riskTierDisplay = rawTier ? `${rawTier.toUpperCase()} RISK` : "PENDING EVALUATION";
  const riskTierColor =
    rawTier?.toUpperCase() === "HIGH"
      ? "bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300"
      : rawTier?.toUpperCase() === "MODERATE"
      ? "bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300"
      : rawTier?.toUpperCase() === "LOW"
      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300"
      : "bg-violet-100 text-violet-800 dark:bg-violet-950/80 dark:text-violet-300";

  // Video CV Valid Frame Tracking Ratio
  const vVideo = assessmentReport?.modalities?.video;
  const rawValidRatio =
    vVideo?.valid_frame_ratio != null
      ? vVideo.valid_frame_ratio
      : vVideo?.gaze_metrics?.eye_contact_consistency != null
      ? vVideo.gaze_metrics.eye_contact_consistency
      : null;

  const validFrameScore =
    rawValidRatio != null
      ? `${Math.round(rawValidRatio * 100)}%`
      : "--";
  const validFrameSubtext =
    rawValidRatio != null
      ? "Valid frame ratio from video telemetry"
      : "Video screening pending";

  // Cognitive Game Average Accuracy
  const avgAccuracy =
    sessions.length > 0
      ? Math.round(
          sessions.reduce((acc, curr) => acc + (curr.accuracy_score || 0), 0) /
            sessions.length
        )
      : null;

  // Observed Facial Expression (Strictly grounded in persisted ViT measurement)
  const vit = vVideo?.vit;
  const hasAffectMeasurement = Boolean(vit && vit.dominant_emotion);
  const affectDisplay = hasAffectMeasurement
    ? vit.dominant_emotion.charAt(0).toUpperCase() + vit.dominant_emotion.slice(1)
    : "--";
  const affectSubtext = hasAffectMeasurement
    ? vit.interpretation || "ViT facial affect telemetry"
    : vVideo && vVideo.status !== "PENDING"
    ? "No affective measurement recorded"
    : "Pending video screening session";

  // Recharts therapy progression dataset (oldest to newest)
  const chartData =
    sessions.length > 0
      ? [...sessions].reverse().map((s, idx) => ({
          session: `Sess ${idx + 1}`,
          accuracy: Math.round(s.accuracy_score || 0),
          attention: Math.round(s.accuracy_score || 0),
          game: s.game_name,
          date: s.session_date
            ? new Date(s.session_date).toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
              })
            : "",
        }))
      : [];

  // Navigation targets preserving selected participant & assessment context
  const therapyUrl = selectedChild
    ? `/therapy?participantId=${selectedChild.id}${
        activeAssessmentId ? `&assessmentId=${activeAssessmentId}` : ""
      }`
    : "/therapy";

  const reportsUrl = selectedChild
    ? `/reports?participantId=${selectedChild.id}${
        activeAssessmentId ? `&assessmentId=${activeAssessmentId}` : ""
      }`
    : "/reports";

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-gray-950 transition-colors duration-300">
      <Navbar darkMode={darkMode} setDarkMode={setDarkMode} />

      <div className="p-6 md:p-10 max-w-7xl mx-auto">
        {/* Dashboard Title & Overview Banner */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8">
          <div>
            <h1 className="text-4xl md:text-5xl font-bold mb-2 text-gray-900 dark:text-white">
              {userRole === "CLINICIAN" ? "Clinician Dashboard" : "Caregiver Dashboard"}
            </h1>
            <p className="text-gray-600 dark:text-gray-400 text-lg">
              AI-powered neurodevelopmental screening and longitudinal therapy progress overview.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <Link
              to={therapyUrl}
              className="px-6 py-3 bg-violet-600 hover:bg-violet-700 text-white rounded-2xl font-bold transition flex items-center gap-2 shadow-md"
            >
              <Gamepad2 size={20} />
              Launch Therapy
            </Link>
            <Link
              to={reportsUrl}
              className="px-6 py-3 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-200 border border-gray-200 dark:border-gray-700 rounded-2xl font-semibold transition"
            >
              View Report
            </Link>
          </div>
        </div>

        {/* Role Access Notice */}
        {accessNotice && (
          <div className="mb-6 p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-sm flex items-center gap-3 shadow-xs">
            <ShieldCheck className="w-5 h-5 text-amber-600 shrink-0" />
            <span>{accessNotice}</span>
          </div>
        )}

        {/* Loading State */}
        {loading && (
          <div className="bg-white dark:bg-gray-900 p-12 rounded-3xl shadow-sm border border-gray-100 dark:border-gray-800 mb-8 text-center animate-pulse">
            <div className="w-12 h-12 rounded-full border-4 border-violet-600 border-t-transparent animate-spin mx-auto mb-4" />
            <p className="text-gray-600 dark:text-gray-300 font-semibold text-lg">
              Loading participant records and clinical metrics...
            </p>
          </div>
        )}

        {/* Error State */}
        {error && !loading && (
          <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-6 rounded-3xl mb-8 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <AlertTriangle className="w-6 h-6 text-rose-600 dark:text-rose-400 shrink-0" />
              <div>
                <h3 className="font-bold text-rose-900 dark:text-rose-200">
                  Data Synchronization Notice
                </h3>
                <p className="text-sm text-rose-700 dark:text-rose-300">{error}</p>
              </div>
            </div>
            <button
              onClick={handleRetry}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold text-sm transition flex items-center gap-2 cursor-pointer shadow-sm"
            >
              <RefreshCw size={14} /> Retry
            </button>
          </div>
        )}

        {/* Empty State: No registered participants */}
        {!loading && !error && profiles.length === 0 && (
          <div className="bg-white dark:bg-gray-900 rounded-3xl p-12 text-center border border-gray-100 dark:border-gray-800 shadow-sm max-w-2xl mx-auto my-12">
            <Brain className="w-16 h-16 text-violet-600 dark:text-violet-400 mx-auto mb-4" />
            <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">
              No Registered Participants Found
            </h2>
            <p className="text-gray-600 dark:text-gray-400 mb-6">
              You do not have any registered participants linked to your account. Complete an initial screening questionnaire or add a participant profile to get started.
            </p>
            <Link
              to="/questionnaire"
              className="inline-flex items-center gap-2 px-6 py-3 bg-violet-600 hover:bg-violet-700 text-white rounded-2xl font-bold transition shadow-md"
            >
              Start Initial Questionnaire <ArrowRight size={18} />
            </Link>
          </div>
        )}

        {/* Content: When authorized participant exists */}
        {!loading && selectedChild && (
          <>
            {/* Subject Information & Switcher Header */}
            <div className="bg-white dark:bg-gray-900 p-6 rounded-3xl shadow-sm border border-gray-100 dark:border-gray-800 mb-8 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-violet-100 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400 flex items-center justify-center font-bold text-2xl">
                  {selectedChild.name ? selectedChild.name.charAt(0).toUpperCase() : "P"}
                </div>
                <div>
                  <div className="flex items-center gap-3">
                    <h2 className="text-xl font-bold text-gray-900 dark:text-white">
                      {selectedChild.name}
                    </h2>
                    <span className="text-sm font-medium text-gray-500 dark:text-gray-400">
                      Age {Math.floor(selectedChild.age_months / 12)} yrs
                      {selectedChild.age_months % 12 > 0 ? ` ${selectedChild.age_months % 12} mo` : ""}
                    </span>
                  </div>
                  <span className="text-xs text-gray-500 dark:text-gray-400 block mt-0.5">
                    Caregiver Monitoring Protocol • Primary Focus: Social Communication & Joint Attention
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {/* Participant Switcher Dropdown (when multiple profiles exist) */}
                {profiles.length > 1 && (
                  <div className="flex items-center gap-2">
                    <label
                      htmlFor="participant-select"
                      className="text-xs font-semibold text-gray-500 dark:text-gray-400"
                    >
                      Participant:
                    </label>
                    <select
                      id="participant-select"
                      value={selectedChild.id}
                      onChange={(e) => handleSelectParticipant(Number(e.target.value))}
                      className="px-3 py-1.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-bold text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-violet-500 cursor-pointer"
                    >
                      {profiles.map((p) => {
                        const isDup = profiles.filter((o) => o.name === p.name && o.age_months === p.age_months).length > 1;
                        return (
                          <option key={p.id} value={p.id}>
                            {p.name} ({Math.floor(p.age_months / 12)}y){isDup ? ` — #${p.id}` : ""}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                )}

                <span className={`px-3.5 py-1.5 rounded-full text-xs font-bold ${riskTierColor}`}>
                  {riskTierDisplay}
                </span>

                <span className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300">
                  {sessions.length} Activities Completed
                </span>
              </div>
            </div>

            {/* Top 4 Metric Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8 mb-8">
              {/* Screening / Multimodal Risk Score */}
              <div className="bg-white dark:bg-gray-900 p-8 rounded-3xl shadow-sm border border-gray-100 dark:border-gray-800">
                <Brain className="w-12 h-12 text-violet-600 dark:text-violet-400 mb-5" />
                <h2 className="text-gray-500 dark:text-gray-400 text-base font-semibold">
                  {riskScoreTitle}
                </h2>
                <p className="text-5xl font-black mt-2 text-violet-600 dark:text-violet-400">
                  {displayRiskScore}
                </p>
                <span className="text-xs text-gray-400 dark:text-gray-500 mt-2 block">
                  {riskScoreSubtext}
                </span>
              </div>

              {/* Video Valid Frame Tracking Validity */}
              <div className="bg-white dark:bg-gray-900 p-8 rounded-3xl shadow-sm border border-gray-100 dark:border-gray-800">
                <Eye className="w-12 h-12 text-blue-500 mb-5" />
                <h2 className="text-gray-500 dark:text-gray-400 text-base font-semibold">
                  Video Tracking Validity
                </h2>
                <p className="text-5xl font-black mt-2 text-blue-500">
                  {validFrameScore}
                </p>
                <span className="text-xs text-gray-400 dark:text-gray-500 mt-2 block">
                  {validFrameSubtext}
                </span>
              </div>

              {/* Cognitive Attention / Average Game Accuracy */}
              <div className="bg-white dark:bg-gray-900 p-8 rounded-3xl shadow-sm border border-gray-100 dark:border-gray-800">
                <Activity className="w-12 h-12 text-emerald-500 mb-5" />
                <h2 className="text-gray-500 dark:text-gray-400 text-base font-semibold">
                  Average Game Accuracy
                </h2>
                <p className="text-5xl font-black mt-2 text-emerald-500">
                  {avgAccuracy !== null ? `${avgAccuracy}%` : "--"}
                </p>
                <span className="text-xs text-gray-400 dark:text-gray-500 mt-2 block">
                  {sessions.length > 0
                    ? `Across ${sessions.length} recorded activity session${
                        sessions.length === 1 ? "" : "s"
                      }`
                    : "No therapy activities completed yet"}
                </span>
              </div>

              {/* Observed Facial Expression */}
              <div className="bg-white dark:bg-gray-900 p-8 rounded-3xl shadow-sm border border-gray-100 dark:border-gray-800">
                <HeartPulse className="w-12 h-12 text-pink-500 mb-5" />
                <h2 className="text-gray-500 dark:text-gray-400 text-base font-semibold">
                  Observed Facial Expression
                </h2>
                <p className="text-4xl font-black mt-3 text-pink-500">
                  {affectDisplay}
                </p>
                <span className="text-xs text-gray-400 dark:text-gray-500 mt-2 block">
                  {affectSubtext}
                </span>
              </div>
            </div>

            {/* Longitudinal Therapy Progress Chart */}
            <div className="bg-white dark:bg-gray-900 rounded-3xl shadow-sm p-8 mb-8 border border-gray-100 dark:border-gray-800">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
                <div>
                  <h2 className="text-2xl font-bold text-gray-900 dark:text-white">
                    Longitudinal Therapy Progression
                  </h2>
                  <p className="text-gray-500 dark:text-gray-400 text-sm mt-1">
                    Visual attention and response accuracy trajectory across completed cognitive activities.
                  </p>
                </div>
                {sessions.length > 0 && (
                  <div className="flex items-center gap-4 text-xs font-bold">
                    <span className="flex items-center gap-1.5 text-blue-500">
                      <span className="w-3 h-3 rounded-full bg-blue-500" />
                      Game Accuracy %
                    </span>
                  </div>
                )}
              </div>

              {chartData.length > 0 ? (
                <div className="h-80 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                      <XAxis dataKey="session" stroke="#94A3B8" />
                      <YAxis domain={[0, 100]} stroke="#94A3B8" />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: darkMode ? "#1F2937" : "#FFFFFF",
                          borderColor: darkMode ? "#374151" : "#E5E7EB",
                          borderRadius: "1rem",
                        }}
                        formatter={(value, name, item) => [
                          `${value}%`,
                          `${item.payload.game || "Game"} Accuracy`,
                        ]}
                        labelFormatter={(label, payload) => {
                          const date = payload?.[0]?.payload?.date;
                          return `${label}${date ? ` • ${date}` : ""}`;
                        }}
                      />
                      <Line
                        type="monotone"
                        dataKey="accuracy"
                        stroke="#3B82F6"
                        strokeWidth={3}
                        dot={{ r: 5 }}
                        activeDot={{ r: 7 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-64 flex flex-col items-center justify-center text-center p-6 bg-slate-50 dark:bg-gray-800/30 rounded-2xl border border-dashed border-gray-200 dark:border-gray-700">
                  <Gamepad2 className="w-12 h-12 text-gray-400 dark:text-gray-500 mb-3" />
                  <h3 className="text-lg font-bold text-gray-700 dark:text-gray-300">
                    No Therapy Sessions Recorded
                  </h3>
                  <p className="text-sm text-gray-500 dark:text-gray-400 max-w-md mt-1 mb-4">
                    Cognitive exercise accuracy and longitudinal engagement trends will appear here once the participant completes a therapy game.
                  </p>
                  <Link
                    to={therapyUrl}
                    className="px-5 py-2.5 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-sm font-bold transition flex items-center gap-2 shadow-sm"
                  >
                    <Play size={16} /> Launch First Activity
                  </Link>
                </div>
              )}
            </div>

            {/* Recent Therapy Sessions Activity Log Table */}
            <div className="bg-white dark:bg-gray-900 rounded-3xl shadow-sm p-8 border border-gray-100 dark:border-gray-800">
              <div className="flex justify-between items-center mb-6">
                <div>
                  <h2 className="text-2xl font-bold text-gray-900 dark:text-white">
                    Recent Therapy Activity Logs
                  </h2>
                  <p className="text-gray-500 dark:text-gray-400 text-sm mt-1">
                    Synchronized session telemetry recorded during cognitive games.
                  </p>
                </div>
                <Link
                  to={therapyUrl}
                  className="text-violet-600 dark:text-violet-400 font-bold text-sm hover:underline flex items-center gap-1"
                >
                  Play Activity <ArrowRight size={16} />
                </Link>
              </div>

              {sessions.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="text-xs uppercase text-gray-400 dark:text-gray-500 border-b border-gray-100 dark:border-gray-800 pb-3">
                      <tr>
                        <th className="pb-3 font-semibold">Activity Name</th>
                        <th className="pb-3 font-semibold">Stage / Mode</th>
                        <th className="pb-3 font-semibold">Accuracy</th>
                        <th className="pb-3 font-semibold">Reaction / Details</th>
                        <th className="pb-3 font-semibold">Duration</th>
                        <th className="pb-3 font-semibold">Date Logged</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                      {sessions.map((sess) => (
                        <tr
                          key={sess.id}
                          className="hover:bg-gray-50 dark:hover:bg-gray-800/40 transition"
                        >
                          <td className="py-4 font-bold text-gray-900 dark:text-white flex items-center gap-2">
                            <Gamepad2 size={16} className="text-violet-600" />
                            {sess.game_name}
                          </td>
                          <td className="py-4 text-gray-600 dark:text-gray-300">
                            {sess.level_or_stage || sess.level || "Standard Mode"}
                          </td>
                          <td className="py-4">
                            <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                              {Math.round(sess.accuracy_score || 0)}%
                            </span>
                          </td>
                          <td className="py-4 text-gray-600 dark:text-gray-300 font-medium">
                            {sess.reaction_time_ms
                              ? `${sess.reaction_time_ms} ms reaction`
                              : "Logged Telemetry"}
                          </td>
                          <td className="py-4 text-gray-600 dark:text-gray-300">
                            {sess.completion_time_sec ? `${sess.completion_time_sec}s` : "--"}
                          </td>
                          <td className="py-4 text-gray-400 text-xs">
                            {sess.session_date
                              ? new Date(sess.session_date).toLocaleDateString("en-US", {
                                  month: "short",
                                  day: "numeric",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })
                              : "--"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="py-12 text-center text-gray-500 dark:text-gray-400">
                  <CheckCircle2 className="w-8 h-8 text-gray-300 dark:text-gray-600 mx-auto mb-2" />
                  No therapy activity logs recorded for this participant yet.
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
