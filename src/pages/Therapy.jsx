import { useState, useEffect, useCallback } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import Navbar from "../components/Navbar";
import MemoryMatch from "../components/MemoryMatch";
import ResponseChallenge from "../components/ResponseChallenge";
import FocusTraining from "../components/FocusTraining";
import EmotionRecognition from "../components/EmotionRecognition";

import {
  Brain,
  Puzzle,
  Timer,
  Sparkles,
  User,
  Users,
  ShieldCheck,
  Clock,
  Target,
  Gamepad2,
  AlertCircle,
  Activity,
  Award,
  FileText,
  ArrowRight,
} from "lucide-react";
import {
  getChildProfiles,
  getParticipantGameProgress,
  getParticipantGameHistory,
  getUserRole,
} from "../services/api";
import { mindbloomStorage } from "../utils/mindbloomStorage";

export default function Therapy({ darkMode, setDarkMode }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const urlParticipantId = searchParams.get("participantId");
  const urlAssessmentId = searchParams.get("assessmentId");

  const [activeActivity, setActiveActivity] = useState(null);
  const [profiles, setProfiles] = useState([]);
  const [selectedChildId, setSelectedChildId] = useState(() => {
    return urlParticipantId || sessionStorage.getItem("mindbloom_selected_child_id") || mindbloomStorage.getActiveChildId() || "";
  });
  const activeAssessmentId =
    urlAssessmentId || mindbloomStorage.getActiveAssessmentId() || null;
  const [loadingProfiles, setLoadingProfiles] = useState(true);
  const [progressData, setProgressData] = useState(null);
  const [historySessions, setHistorySessions] = useState([]);
  const [loadingProgress, setLoadingProgress] = useState(false);
  const [error, setError] = useState("");
  const userRole = getUserRole();

  // Load authorized participants
  useEffect(() => {
    if (urlAssessmentId) {
      mindbloomStorage.setActiveAssessmentId(urlAssessmentId);
    }
    let active = true;
    getChildProfiles()
      .then((items) => {
        if (!active) return;
        const list = items || [];
        setProfiles(list);
        if (list.length > 0) {
          setSelectedChildId((prev) => {
            const targetPref = urlParticipantId || prev;
            const match = list.find((p) => String(p.id) === String(targetPref));
            const targetId = match ? String(match.id) : String(list[0].id);
            sessionStorage.setItem("mindbloom_selected_child_id", targetId);
            mindbloomStorage.setActiveChildId(targetId);
            return targetId;
          });
        }
      })
      .catch((err) => {
        if (active) setError(err.message || "Failed to load participants");
      })
      .finally(() => {
        if (active) setLoadingProfiles(false);
      });

    return () => {
      active = false;
    };
  }, [urlParticipantId, urlAssessmentId]);

  // Selected participant object
  const selectedParticipant = profiles.find((p) => String(p.id) === String(selectedChildId)) || profiles[0] || null;

  // Load progress & history for chosen participant
  const loadParticipantMetrics = useCallback(async (pId) => {
    if (!pId) return;
    setError("");
    try {
      const [prog, hist] = await Promise.all([
        getParticipantGameProgress(pId).catch((err) => {
          console.warn("Could not load participant progress:", err);
          return null;
        }),
        getParticipantGameHistory(pId).catch((err) => {
          console.warn("Could not load participant history:", err);
          return [];
        }),
      ]);
      setProgressData(prog);
      setHistorySessions(hist || []);
    } catch (err) {
      console.warn("Failed loading participant metrics:", err);
    } finally {
      setLoadingProgress(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    if (selectedParticipant?.id) {
      Promise.resolve().then(() => {
        if (!active) return;
        setLoadingProgress(true);
        loadParticipantMetrics(selectedParticipant.id);
      });
    } else {
      Promise.resolve().then(() => {
        if (!active) return;
        setProgressData(null);
        setHistorySessions([]);
      });
    }
    return () => {
      active = false;
    };
  }, [selectedParticipant?.id, loadParticipantMetrics]);

  const handleParticipantChange = (e) => {
    const newId = e.target.value;
    setSelectedChildId(newId);
    sessionStorage.setItem("mindbloom_selected_child_id", newId);
  };

  const handleSessionComplete = () => {
    if (selectedParticipant?.id) {
      loadParticipantMetrics(selectedParticipant.id);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-gray-950 transition-colors duration-300">
      <Navbar darkMode={darkMode} setDarkMode={setDarkMode} />

      <div className="p-6 md:p-10 max-w-7xl mx-auto">
        {activeActivity === "memory-match" ? (
          <MemoryMatch 
            onClose={() => { setActiveActivity(null); handleSessionComplete(); }} 
            participant={selectedParticipant}
            participantId={selectedParticipant?.id}
            assessmentId={activeAssessmentId}
            onSessionCompleted={handleSessionComplete}
          />
        ) : activeActivity === "response-challenge" ? (
          <ResponseChallenge 
            onClose={() => { setActiveActivity(null); handleSessionComplete(); }}
            participant={selectedParticipant}
            participantId={selectedParticipant?.id}
            assessmentId={activeAssessmentId}
            onSessionCompleted={handleSessionComplete}
          />
        ) : activeActivity === "focus-training" ? (
          <FocusTraining 
            onClose={() => { setActiveActivity(null); handleSessionComplete(); }}
            participant={selectedParticipant}
            participantId={selectedParticipant?.id}
            assessmentId={activeAssessmentId}
            onSessionCompleted={handleSessionComplete}
          />
        ) : activeActivity === "emotion-recognition" ? (
          <EmotionRecognition 
            onClose={() => { setActiveActivity(null); handleSessionComplete(); }}
            participant={selectedParticipant}
            participantId={selectedParticipant?.id}
            assessmentId={activeAssessmentId}
            onSessionCompleted={handleSessionComplete}
          />
        ) : (
          <>
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
              <div>
                <h1 className="text-4xl md:text-5xl font-bold text-gray-900 dark:text-white mb-2">
                  Therapy Activities
                </h1>
                <p className="text-gray-600 dark:text-gray-400 text-lg">
                  Cognitive, visual attention, and social engagement exercises with backend clinical telemetry tracking.
                </p>
              </div>

              {/* Action & Role Badges */}
              <div className="flex flex-wrap items-center gap-3 self-start md:self-auto">
                <button
                  onClick={() => {
                    const params = new URLSearchParams();
                    if (selectedChildId) params.set("participantId", selectedChildId);
                    if (activeAssessmentId) params.set("assessmentId", activeAssessmentId);
                    navigate(`/reports?${params.toString()}`);
                  }}
                  className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded-xl font-bold transition flex items-center gap-2 text-sm shadow-sm cursor-pointer"
                >
                  <FileText size={16} />
                  <span>View Clinical Report</span>
                  <ArrowRight size={16} />
                </button>

                <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-violet-100 dark:bg-violet-950/60 border border-violet-200 dark:border-violet-800 text-violet-800 dark:text-violet-300 text-xs font-semibold">
                  <ShieldCheck size={14} />
                  <span>{userRole === "CLINICIAN" ? "Clinician Portal" : userRole === "ADMIN" ? "Admin Portal" : "Caregiver Portal"}</span>
                </div>
              </div>
            </div>

            {/* Error Notification */}
            {error && (
              <div className="mb-6 p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 flex items-center gap-3">
                <AlertCircle size={20} className="shrink-0 text-amber-600" />
                <span className="text-sm">{error}</span>
              </div>
            )}

            {/* Participant Selection Card */}
            <div className="bg-white dark:bg-gray-900 rounded-3xl p-6 shadow-sm border border-gray-100 dark:border-gray-800 mb-8">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-violet-100 dark:bg-violet-900/40 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
                    <User size={24} />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-gray-900 dark:text-white">
                      Active Participant
                    </h2>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      All therapy sessions and telemetry are linked to this participant's clinical profile.
                    </p>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                  {loadingProfiles ? (
                    <span className="text-sm text-gray-500">Loading participants…</span>
                  ) : profiles.length > 0 ? (
                    <select
                      value={selectedChildId}
                      onChange={handleParticipantChange}
                      className="px-4 py-2.5 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white font-medium text-sm focus:ring-2 focus:ring-violet-500 focus:outline-none"
                    >
                      {profiles.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({(p.age_months / 12).toFixed(1).replace(/\.0$/, "")} yrs, {p.sex ? p.sex.toUpperCase() : "N/A"})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <Link
                      to="/questionnaire"
                      className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-semibold text-sm transition"
                    >
                      Register First Participant
                    </Link>
                  )}

                  <Link
                    to="/questionnaire"
                    className="text-xs text-violet-600 dark:text-violet-400 hover:underline font-semibold flex items-center gap-1 self-center"
                  >
                    <Users size={14} />
                    <span>Manage Participants</span>
                  </Link>
                </div>
              </div>

              {/* No Profiles Warning */}
              {!loadingProfiles && profiles.length === 0 && (
                <div className="mt-4 p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 text-amber-800 dark:text-amber-300 text-sm flex items-center justify-between">
                  <span>No participant profiles found. Create a participant profile to associate therapy game metrics.</span>
                  <Link to="/questionnaire" className="font-bold underline ml-2">Add Participant</Link>
                </div>
              )}
            </div>

            {/* Longitudinal Progress Stats Bar (when participant selected) */}
            {selectedParticipant && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
                <div className="bg-white dark:bg-gray-900 rounded-2xl p-5 border border-gray-100 dark:border-gray-800 shadow-sm">
                  <div className="flex items-center gap-2 text-violet-600 dark:text-violet-400 mb-1">
                    <Target size={18} />
                    <span className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Overall Accuracy</span>
                  </div>
                  <div className="text-2xl font-black text-gray-900 dark:text-white">
                    {loadingProgress ? "…" : `${progressData?.overall_average_accuracy ?? 0}%`}
                  </div>
                </div>

                <div className="bg-white dark:bg-gray-900 rounded-2xl p-5 border border-gray-100 dark:border-gray-800 shadow-sm">
                  <div className="flex items-center gap-2 text-blue-500 mb-1">
                    <Gamepad2 size={18} />
                    <span className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Total Sessions</span>
                  </div>
                  <div className="text-2xl font-black text-gray-900 dark:text-white">
                    {loadingProgress ? "…" : (progressData?.total_sessions ?? 0)}
                  </div>
                </div>

                <div className="bg-white dark:bg-gray-900 rounded-2xl p-5 border border-gray-100 dark:border-gray-800 shadow-sm">
                  <div className="flex items-center gap-2 text-emerald-500 mb-1">
                    <Clock size={18} />
                    <span className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Last Active</span>
                  </div>
                  <div className="text-sm font-bold text-gray-900 dark:text-white truncate">
                    {loadingProgress ? "…" : progressData?.last_played_at ? new Date(progressData.last_played_at).toLocaleDateString() : "No sessions yet"}
                  </div>
                </div>

                <div className="bg-white dark:bg-gray-900 rounded-2xl p-5 border border-gray-100 dark:border-gray-800 shadow-sm">
                  <div className="flex items-center gap-2 text-pink-500 mb-1">
                    <Activity size={18} />
                    <span className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Participant</span>
                  </div>
                  <div className="text-sm font-bold text-gray-900 dark:text-white truncate">
                    {selectedParticipant.name}
                  </div>
                </div>
              </div>
            )}

            {/* Four Cognitive Therapy Games */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8 mb-12">
              {/* Activity 1: Memory Match */}
              {(() => {
                const gameStats = progressData?.games?.["memory-match"];
                return (
                  <div className="bg-white dark:bg-gray-900 rounded-3xl p-8 shadow-sm hover:shadow-xl transition duration-300 border border-gray-100 dark:border-gray-800 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between mb-4">
                        <Puzzle className="w-12 h-12 text-violet-600" />
                        {gameStats && gameStats.total_sessions > 0 && (
                          <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800">
                            {gameStats.total_sessions} completed
                          </span>
                        )}
                      </div>
                      <h2 className="text-2xl font-bold mb-2 text-gray-900 dark:text-white">
                        Memory Match
                      </h2>
                      <p className="text-gray-600 dark:text-gray-400 mb-4 text-sm leading-relaxed">
                        Improve visual working memory and attention through gentle paired object matching.
                      </p>

                      {gameStats && gameStats.total_sessions > 0 && (
                        <div className="mb-4 p-3 rounded-xl bg-slate-50 dark:bg-gray-800/50 border border-gray-100 dark:border-gray-800 text-xs space-y-1">
                          <div className="flex justify-between text-gray-600 dark:text-gray-400">
                            <span>Best Accuracy:</span>
                            <span className="font-bold text-gray-900 dark:text-white">{gameStats.best_accuracy}%</span>
                          </div>
                          <div className="flex justify-between text-gray-600 dark:text-gray-400">
                            <span>Latest Accuracy:</span>
                            <span className="font-bold text-gray-900 dark:text-white">{gameStats.latest_accuracy}%</span>
                          </div>
                          {gameStats.accuracy_delta !== 0 && (
                            <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-semibold">
                              <span>Trend:</span>
                              <span>{gameStats.accuracy_delta > 0 ? `+${gameStats.accuracy_delta}%` : `${gameStats.accuracy_delta}%`}</span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                    <button 
                      onClick={() => setActiveActivity("memory-match")}
                      disabled={!selectedParticipant}
                      className="bg-violet-600 hover:bg-violet-700 disabled:opacity-50 disabled:cursor-not-allowed transition text-white px-6 py-3 rounded-2xl font-semibold cursor-pointer w-full text-center"
                    >
                      Start Activity
                    </button>
                  </div>
                );
              })()}

              {/* Activity 2: Focus Training */}
              {(() => {
                const gameStats = progressData?.games?.["focus-training"];
                return (
                  <div className="bg-white dark:bg-gray-900 rounded-3xl p-8 shadow-sm hover:shadow-xl transition duration-300 border border-gray-100 dark:border-gray-800 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between mb-4">
                        <Brain className="w-12 h-12 text-blue-500" />
                        {gameStats && gameStats.total_sessions > 0 && (
                          <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                            {gameStats.total_sessions} completed
                          </span>
                        )}
                      </div>
                      <h2 className="text-2xl font-bold mb-2 text-gray-900 dark:text-white">
                        Focus Training
                      </h2>
                      <p className="text-gray-600 dark:text-gray-400 mb-4 text-sm leading-relaxed">
                        Calm visual star tracking to practice sustained attention and impulse control.
                      </p>

                      {gameStats && gameStats.total_sessions > 0 && (
                        <div className="mb-4 p-3 rounded-xl bg-slate-50 dark:bg-gray-800/50 border border-gray-100 dark:border-gray-800 text-xs space-y-1">
                          <div className="flex justify-between text-gray-600 dark:text-gray-400">
                            <span>Best Accuracy:</span>
                            <span className="font-bold text-gray-900 dark:text-white">{gameStats.best_accuracy}%</span>
                          </div>
                          <div className="flex justify-between text-gray-600 dark:text-gray-400">
                            <span>Latest Accuracy:</span>
                            <span className="font-bold text-gray-900 dark:text-white">{gameStats.latest_accuracy}%</span>
                          </div>
                          {gameStats.accuracy_delta !== 0 && (
                            <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-semibold">
                              <span>Trend:</span>
                              <span>{gameStats.accuracy_delta > 0 ? `+${gameStats.accuracy_delta}%` : `${gameStats.accuracy_delta}%`}</span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                    <button 
                      onClick={() => setActiveActivity("focus-training")}
                      disabled={!selectedParticipant}
                      className="bg-blue-500 hover:bg-blue-600 disabled:opacity-50 disabled:cursor-not-allowed transition text-white px-6 py-3 rounded-2xl font-semibold cursor-pointer w-full text-center"
                    >
                      Start Activity
                    </button>
                  </div>
                );
              })()}

              {/* Activity 3: Response Challenge */}
              {(() => {
                const gameStats = progressData?.games?.["response-challenge"];
                return (
                  <div className="bg-white dark:bg-gray-900 rounded-3xl p-8 shadow-sm hover:shadow-xl transition duration-300 border border-gray-100 dark:border-gray-800 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between mb-4">
                        <Timer className="w-12 h-12 text-pink-500" />
                        {gameStats && gameStats.total_sessions > 0 && (
                          <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-pink-50 dark:bg-pink-950/50 text-pink-700 dark:text-pink-300 border border-pink-200 dark:border-pink-800">
                            {gameStats.total_sessions} completed
                          </span>
                        )}
                      </div>
                      <h2 className="text-2xl font-bold mb-2 text-gray-900 dark:text-white">
                        Response Challenge
                      </h2>
                      <p className="text-gray-600 dark:text-gray-400 mb-4 text-sm leading-relaxed">
                        Practice speech-prompted object, shape, and color matching with reaction observation.
                      </p>

                      {gameStats && gameStats.total_sessions > 0 && (
                        <div className="mb-4 p-3 rounded-xl bg-slate-50 dark:bg-gray-800/50 border border-gray-100 dark:border-gray-800 text-xs space-y-1">
                          <div className="flex justify-between text-gray-600 dark:text-gray-400">
                            <span>Best Accuracy:</span>
                            <span className="font-bold text-gray-900 dark:text-white">{gameStats.best_accuracy}%</span>
                          </div>
                          <div className="flex justify-between text-gray-600 dark:text-gray-400">
                            <span>Latest Accuracy:</span>
                            <span className="font-bold text-gray-900 dark:text-white">{gameStats.latest_accuracy}%</span>
                          </div>
                          {gameStats.accuracy_delta !== 0 && (
                            <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-semibold">
                              <span>Trend:</span>
                              <span>{gameStats.accuracy_delta > 0 ? `+${gameStats.accuracy_delta}%` : `${gameStats.accuracy_delta}%`}</span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                    <button 
                      onClick={() => setActiveActivity("response-challenge")}
                      disabled={!selectedParticipant}
                      className="bg-pink-500 hover:bg-pink-600 disabled:opacity-50 disabled:cursor-not-allowed transition text-white px-6 py-3 rounded-2xl font-semibold cursor-pointer w-full text-center"
                    >
                      Start Activity
                    </button>
                  </div>
                );
              })()}

              {/* Activity 4: Emotion Recognition */}
              {(() => {
                const gameStats = progressData?.games?.["emotion-recognition"];
                return (
                  <div className="bg-white dark:bg-gray-900 rounded-3xl p-8 shadow-sm hover:shadow-xl transition duration-300 border border-gray-100 dark:border-gray-800 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between mb-4">
                        <Sparkles className="w-12 h-12 text-emerald-500" />
                        {gameStats && gameStats.total_sessions > 0 && (
                          <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                            {gameStats.total_sessions} completed
                          </span>
                        )}
                      </div>
                      <h2 className="text-2xl font-bold mb-2 text-gray-900 dark:text-white">
                        Emotion Recognition
                      </h2>
                      <p className="text-gray-600 dark:text-gray-400 mb-4 text-sm leading-relaxed">
                        Activities focused on identifying friendly facial expressions and social feelings.
                      </p>

                      {gameStats && gameStats.total_sessions > 0 && (
                        <div className="mb-4 p-3 rounded-xl bg-slate-50 dark:bg-gray-800/50 border border-gray-100 dark:border-gray-800 text-xs space-y-1">
                          <div className="flex justify-between text-gray-600 dark:text-gray-400">
                            <span>Best Accuracy:</span>
                            <span className="font-bold text-gray-900 dark:text-white">{gameStats.best_accuracy}%</span>
                          </div>
                          <div className="flex justify-between text-gray-600 dark:text-gray-400">
                            <span>Latest Accuracy:</span>
                            <span className="font-bold text-gray-900 dark:text-white">{gameStats.latest_accuracy}%</span>
                          </div>
                          {gameStats.accuracy_delta !== 0 && (
                            <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-semibold">
                              <span>Trend:</span>
                              <span>{gameStats.accuracy_delta > 0 ? `+${gameStats.accuracy_delta}%` : `${gameStats.accuracy_delta}%`}</span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                    <button 
                      onClick={() => setActiveActivity("emotion-recognition")}
                      disabled={!selectedParticipant}
                      className="bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 disabled:cursor-not-allowed transition text-white px-6 py-3 rounded-2xl font-semibold cursor-pointer w-full text-center"
                    >
                      Start Activity
                    </button>
                  </div>
                );
              })()}
            </div>

            {/* Recent Participant Game Sessions (Backend Synchronized) */}
            {selectedParticipant && historySessions.length > 0 && (
              <div className="bg-white dark:bg-gray-900 rounded-3xl p-6 md:p-8 shadow-sm border border-gray-100 dark:border-gray-800">
                <div className="flex items-center justify-between mb-6">
                  <div className="flex items-center gap-2">
                    <Award size={20} className="text-violet-600 dark:text-violet-400" />
                    <h2 className="text-xl font-bold text-gray-900 dark:text-white">
                      Clinical Session History for {selectedParticipant.name}
                    </h2>
                  </div>
                  <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
                    Backend Verified
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-gray-200 dark:border-gray-800 text-xs font-semibold uppercase text-gray-500 dark:text-gray-400">
                        <th className="py-3 px-4">Game</th>
                        <th className="py-3 px-4">Accuracy</th>
                        <th className="py-3 px-4">Completion Time</th>
                        <th className="py-3 px-4">Reaction Time</th>
                        <th className="py-3 px-4">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-gray-800 text-gray-700 dark:text-gray-300">
                      {historySessions.slice(0, 10).map((s) => (
                        <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-gray-850/50 transition">
                          <td className="py-3 px-4 font-bold text-gray-900 dark:text-white">{s.game_name}</td>
                          <td className="py-3 px-4 font-semibold text-emerald-600 dark:text-emerald-400">{s.accuracy_score}%</td>
                          <td className="py-3 px-4">{s.completion_time_sec}s</td>
                          <td className="py-3 px-4">{s.reaction_time_ms ? `${Math.round(s.reaction_time_ms)}ms` : "—"}</td>
                          <td className="py-3 px-4 text-xs text-gray-500 dark:text-gray-400">
                            {s.session_date ? new Date(s.session_date).toLocaleString() : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}