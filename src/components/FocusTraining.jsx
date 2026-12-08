import { useState, useEffect, useRef } from "react";
import { 
  ArrowLeft, 
  RotateCcw, 
  Eye, 
  Terminal,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  TrendingUp,
  Zap
} from "lucide-react";
import { mindbloomStorage } from "../utils/mindbloomStorage";
import { startGameSession, recordGameEvent, completeGameSession } from "../services/api";
import { submitGameCompletion } from "../utils/gameCompletion";
import GameSyncStatus from "./GameSyncStatus";

// 9 calm celestial positions for the star
const GRID_CELLS = [
  { id: 0, label: "Top Left", symbol: "🌸" },
  { id: 1, label: "Top Center", symbol: "🌿" },
  { id: 2, label: "Top Right", symbol: "🌸" },
  { id: 3, label: "Middle Left", symbol: "🌿" },
  { id: 4, label: "Center Garden", symbol: "🌼" },
  { id: 5, label: "Middle Right", symbol: "🌿" },
  { id: 6, label: "Bottom Left", symbol: "🌸" },
  { id: 7, label: "Bottom Center", symbol: "🌿" },
  { id: 8, label: "Bottom Right", symbol: "🌸" }
];

const GENTLE_PROMPTS = [
  "Great focus! 🌟",
  "You caught the star! ✨",
  "Wonderful attention! 🌼",
  "Nice catch! Keep watching! 🎈",
  "Super calm and focused! ☀️"
];

// Gentle Web Audio API synthesizer for positive reinforcement (non-startling soft chime)
const playSoftChime = () => {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(523.25, ctx.currentTime); // C5
    osc.frequency.exponentialRampToValueAtTime(659.25, ctx.currentTime + 0.15); // E5
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.5);
  } catch {
    // Audio context not allowed or unsupported
  }
};

const getNow = () => Date.now();
const getRandomCell = (exclude) => {
  let cell;
  do {
    cell = Math.floor(Math.random() * 9);
  } while (cell === exclude);
  return cell;
};
const getRandomGlowDelay = () => 1200 + Math.random() * 1300;

export default function FocusTraining({ onClose, participant, participantId, onSessionCompleted, assessmentId }) {
  const activeParticipantId = participantId || participant?.id || participant?.child_id;
  const participantName = participant?.name || "Participant";

  const [gameState, setGameState] = useState("START"); // START, PLAY, COMPLETE
  const [roundNumber, setRoundNumber] = useState(1);
  const totalRounds = 8;

  // Active target cell (0-8)
  const [activeCell, setActiveCell] = useState(4);
  const [isGlowing, setIsGlowing] = useState(false);
  const [roundStartTimestamp, setRoundStartTimestamp] = useState(0);

  // Scoring metrics
  const [hits, setHits] = useState(0);
  const [earlyTaps, setEarlyTaps] = useState(0);
  const [latencies, setLatencies] = useState([]);
  const [feedback, setFeedback] = useState({ text: "Watch the garden and tap the star when it glows!", type: "info" });
  const [sessionStartTime, setSessionStartTime] = useState(0);
  const [showTelemetry, setShowTelemetry] = useState(false);

  // Backend Integration state
  const [backendSessionId, setBackendSessionId] = useState(null);
  const [backendAnalysis, setBackendAnalysis] = useState(null);
  const [backendError, setBackendError] = useState("");
  const [isSyncing, setIsSyncing] = useState(false);
  const [pendingCompletion, setPendingCompletion] = useState(null);
  const [completionConfirmed, setCompletionConfirmed] = useState(false);
  const sessionCompletedRef = useRef(false);
  const idempotencyKeyRef = useRef(null);

  const moveTimeoutRef = useRef(null);
  const glowTimeoutRef = useRef(null);

  const clearTimers = () => {
    if (moveTimeoutRef.current) clearTimeout(moveTimeoutRef.current);
    if (glowTimeoutRef.current) clearTimeout(glowTimeoutRef.current);
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => clearTimers();
  }, []);

  const sendEvent = async (eventType, eventData, latencyMs) => {
    if (!backendSessionId) return;
    try {
      await recordGameEvent(backendSessionId, {
        event_type: eventType,
        event_data: eventData,
        latency_ms: latencyMs,
      });
    } catch (err) {
      console.warn(`[FocusTraining] Failed to record event ${eventType}:`, err);
    }
  };

  // Initiate a round
  const startNextRound = (currentRnd) => {
    setIsGlowing(false);
    setFeedback({ text: "Watch carefully... where will it glow? 👀", type: "info" });

    // Pick a new random cell different from current
    const nextCell = getRandomCell(activeCell);

    setActiveCell(nextCell);
    sendEvent("TARGET_SPAWN", { round: currentRnd, cell_index: nextCell, label: GRID_CELLS[nextCell].label });

    // Random calm delay between 1.2s and 2.5s before the star glows
    const delay = getRandomGlowDelay();
    moveTimeoutRef.current = setTimeout(() => {
      setIsGlowing(true);
      setRoundStartTimestamp(getNow());
      setFeedback({ text: "Now! Tap the glowing star! ⭐", type: "highlight" });
    }, delay);
  };

  const handleStartGame = async () => {
    sessionCompletedRef.current = false;
    setBackendAnalysis(null);
    setBackendError("");

    setHits(0);
    setEarlyTaps(0);
    setLatencies([]);
    setRoundNumber(1);
    const startMs = getNow();
    setSessionStartTime(startMs);
    setGameState("PLAY");
    startNextRound(1);

    if (activeParticipantId) {
      const idempKey = `ft_${activeParticipantId}_${startMs}`;
      idempotencyKeyRef.current = idempKey;
      try {
        const started = await startGameSession(activeParticipantId, "focus-training", {
          idempotency_key: idempKey,
          assessment_id: assessmentId || mindbloomStorage.getActiveAssessmentId() || undefined,
        });
        if (started?.session_id) {
          setBackendSessionId(started.session_id);
        }
      } catch (err) {
        console.warn("[FocusTraining] Backend session start warning:", err);
        setBackendError(err.message || "Working in local mode");
      }
    }
  };

  const handleCellClick = (cellIndex) => {
    if (gameState !== "PLAY") return;

    if (cellIndex === activeCell && isGlowing) {
      // Successful catch!
      const latencySec = (getNow() - roundStartTimestamp) / 1000;
      const latencyMs = Math.round(latencySec * 1000);
      setLatencies(prev => [...prev, latencySec]);
      setHits(prev => prev + 1);
      setIsGlowing(false);
      playSoftChime();
      sendEvent("TARGET_HIT", { round: roundNumber, cell_index: cellIndex }, latencyMs);

      const cheer = GENTLE_PROMPTS[roundNumber % GENTLE_PROMPTS.length];
      setFeedback({ text: cheer, type: "success" });

      setTimeout(() => {
        if (roundNumber >= totalRounds) {
          finishGame(hits + 1, earlyTaps, [...latencies, latencySec]);
        } else {
          const next = roundNumber + 1;
          setRoundNumber(next);
          startNextRound(next);
        }
      }, 1200);
    } else {
      // Tapped too early or wrong cell
      setEarlyTaps(prev => prev + 1);
      sendEvent("EARLY_TAP", { tapped_cell: cellIndex, active_cell: activeCell, glowing: isGlowing });
      setFeedback({ text: "Wait for the star to glow, then tap! 😊", type: "warning" });
    }
  };

  const finishGame = async (finalHits, finalEarly, finalLatencies) => {
    if (sessionCompletedRef.current) return;
    sessionCompletedRef.current = true;
    setGameState("COMPLETE");

    const duration = Math.round((getNow() - sessionStartTime) / 1000);
    const totalAttempts = finalHits + finalEarly;
    const accuracy = totalAttempts > 0 ? (finalHits / totalAttempts) * 100 : 100;
    const avgReactionMs = finalLatencies.length > 0 
      ? Math.round((finalLatencies.reduce((a, b) => a + b, 0) / finalLatencies.length) * 1000)
      : 1200;

    // 1. Local fallback storage
    mindbloomStorage.saveTherapySession({
      game_name: "Focus Training",
      level: "Garden Star Path (8 Rounds)",
      child_id: activeParticipantId || "child_dev_123",
      correct_matches: finalHits,
      wrong_attempts: finalEarly,
      total_attempts: totalAttempts,
      accuracy: parseFloat(accuracy.toFixed(1)),
      completion_time: duration,
      is_synced: !!backendSessionId,
    });

    // 2. Authoritative backend completion
    if (backendSessionId && !isSyncing) {
      const completionPayload = {
        accuracy: parseFloat(accuracy.toFixed(1)),
        completion_time_sec: duration,
        reaction_time_ms: avgReactionMs,
        completion_rate: 1.0,
        total_attempts: totalAttempts,
        correct_matches: finalHits,
        wrong_attempts: finalEarly,
      };
      setPendingCompletion({ sessionId: backendSessionId, payload: completionPayload });
      setBackendError("");
      setIsSyncing(true);
      const outcome = await submitGameCompletion({
        sessionId: backendSessionId,
        payload: completionPayload,
        completeFn: completeGameSession,
        isSubmitting: false,
      });
      setIsSyncing(false);
      if (outcome.ok) {
        setPendingCompletion(null);
        setCompletionConfirmed(true);
        if (outcome.res?.analysis) {
          setBackendAnalysis(outcome.res.analysis);
        }
        if (onSessionCompleted) {
          onSessionCompleted(outcome.res);
        }
      } else {
        setBackendError(outcome.error);
      }
    }
  };

  const handleRetryCompletion = async () => {
    if (!pendingCompletion || isSyncing) return;
    setBackendError("");
    setIsSyncing(true);
    const outcome = await submitGameCompletion({
      sessionId: pendingCompletion.sessionId,
      payload: pendingCompletion.payload,
      completeFn: completeGameSession,
      isSubmitting: false,
    });
    setIsSyncing(false);
    if (outcome.ok) {
      setPendingCompletion(null);
      setCompletionConfirmed(true);
      if (outcome.res?.analysis) {
        setBackendAnalysis(outcome.res.analysis);
      }
      if (onSessionCompleted) {
        onSessionCompleted(outcome.res);
      }
    } else {
      setBackendError(outcome.error);
    }
  };

  const avgLatency = latencies.length > 0 
    ? (latencies.reduce((a, b) => a + b, 0) / latencies.length).toFixed(2)
    : "1.25";

  const totalActions = hits + earlyTaps;
  const accuracyPercent = totalActions > 0 ? ((hits / totalActions) * 100).toFixed(1) : "100";

  return (
    <div className="w-full max-w-4xl mx-auto transition-colors duration-300">
      
      {/* Header Actions */}
      <div className="flex justify-between items-center mb-6">
        <button 
          onClick={onClose} 
          className="flex items-center gap-2 px-4 py-2 bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-xl transition duration-200 font-medium"
        >
          <ArrowLeft size={16} />
          Back to Therapy List
        </button>
      </div>

      <div className="text-center mb-8">
        <h1 className="text-4xl font-extrabold text-blue-600 dark:text-blue-400 mb-2">
          Focus Training
        </h1>
        <p className="text-gray-600 dark:text-gray-300 text-lg">
          Practice visual tracking, patient focus, and gentle motor timing!
        </p>
      </div>

      <div className="bg-white dark:bg-gray-850 rounded-3xl p-6 sm:p-10 shadow-lg border border-gray-100 dark:border-gray-800 transition duration-300">

        {/* ================= SCREEN 1: START SCREEN ================= */}
        {gameState === "START" && (
          <div className="flex flex-col items-center text-center py-6">
            <div className="w-24 h-24 rounded-full bg-blue-100 dark:bg-blue-950/60 flex items-center justify-center text-5xl mb-6 shadow-inner animate-pulse">
              ⭐
            </div>
            <h2 className="text-2xl font-bold text-gray-800 dark:text-white mb-3">
              Ready for Garden Star Focus?
            </h2>
            <p className="text-gray-500 dark:text-gray-400 max-w-md mb-8 text-base leading-relaxed">
              A calm little star will travel through the garden flowers. 
              Watch patiently, and tap the star when it begins to <strong>gently glow</strong>!
            </p>
            <button 
              onClick={handleStartGame}
              className="px-10 py-4 bg-blue-600 hover:bg-blue-700 text-white rounded-full font-bold text-lg shadow-md hover:shadow-lg transition transform hover:-translate-y-0.5"
            >
              Start Focus Activity
            </button>
          </div>
        )}

        {/* ================= SCREEN 2: GAMEPLAY BOARD ================= */}
        {gameState === "PLAY" && (
          <div className="flex flex-col items-center">
            
            {/* HUD Header */}
            <div className="w-full flex justify-between items-center mb-6 pb-4 border-b border-gray-100 dark:border-gray-800">
              <span className="text-sm font-semibold text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
                <Eye size={16} className="text-blue-500" />
                Visual Attention Tracking
              </span>
              <span className="text-lg font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 px-4 py-1.5 rounded-full">
                Round {roundNumber} of {totalRounds}
              </span>
            </div>

            {/* Instruction/Feedback Banner */}
            <div className={`w-full max-w-md py-3 px-6 rounded-2xl text-center font-bold text-lg mb-8 transition-all duration-300 ${
              feedback.type === "success" 
                ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 scale-105 border-2 border-emerald-200 dark:border-emerald-800" 
                : feedback.type === "highlight"
                ? "bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border-2 border-amber-300 animate-pulse"
                : feedback.type === "warning"
                ? "bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border-2 border-amber-200"
                : "bg-slate-50 dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700"
            }`}>
              {feedback.text}
            </div>

            {/* 3x3 Garden Grid */}
            <div className="grid grid-cols-3 gap-4 sm:gap-6 w-full max-w-md mb-8">
              {GRID_CELLS.map((cell, idx) => {
                const isTargetHere = activeCell === idx;
                return (
                  <button
                    key={cell.id}
                    onClick={() => handleCellClick(idx)}
                    type="button"
                    className={`aspect-square rounded-3xl border-3 flex flex-col items-center justify-center p-3 transition-all duration-300 relative cursor-pointer outline-none ${
                      isTargetHere && isGlowing
                        ? "border-amber-400 bg-amber-50 dark:bg-amber-950/50 shadow-xl shadow-amber-200/50 scale-105"
                        : isTargetHere
                        ? "border-blue-400 bg-blue-50/70 dark:bg-blue-950/30 scale-100"
                        : "border-gray-200 dark:border-gray-700 bg-slate-50/70 dark:bg-gray-800/60 hover:border-gray-300"
                    }`}
                  >
                    {isTargetHere ? (
                      <div className="flex flex-col items-center">
                        <span className={`text-4xl sm:text-5xl transition-all duration-300 ${isGlowing ? "scale-125 filter drop-shadow-[0_0_12px_rgba(251,191,36,0.9)]" : "opacity-90"}`}>
                          ⭐
                        </span>
                        {isGlowing && (
                          <span className="text-xs font-bold text-amber-600 dark:text-amber-400 mt-1 uppercase tracking-wider">
                            TAP!
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-2xl sm:text-3xl opacity-40 hover:opacity-60 transition">
                        {cell.symbol}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex justify-center w-full border-t border-gray-100 dark:border-gray-800 pt-4">
              <button 
                onClick={handleStartGame}
                className="flex items-center gap-2 px-6 py-2.5 bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-xl transition font-medium"
              >
                <RotateCcw size={16} />
                Restart Activity
              </button>
            </div>

          </div>
        )}

        {/* ================= SCREEN 3: COMPLETION SCREEN ================= */}
        {gameState === "COMPLETE" && (
          <div className="flex flex-col items-center text-center py-4">
            <div className="text-6xl mb-4 animate-bounce">🌟</div>
            <h2 className="text-3xl font-extrabold text-blue-600 dark:text-blue-400 mb-2">
              Focus Training Complete!
            </h2>
            <p className="text-gray-500 dark:text-gray-400 mb-8 max-w-md text-base">
              {participantName ? `Completed for ${participantName} with calm attention!` : "You tracked the star with great calmness and attention throughout the garden!"}
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 w-full max-w-2xl mb-8">
              <div className="bg-slate-50 dark:bg-gray-800/40 p-5 rounded-2xl border border-gray-100 dark:border-gray-800">
                <span className="text-gray-500 dark:text-gray-400 text-xs font-semibold uppercase tracking-wider block mb-1">Target Hits</span>
                <span className="text-2xl font-bold text-blue-600 dark:text-blue-400">{hits} / {totalRounds}</span>
              </div>
              <div className="bg-slate-50 dark:bg-gray-800/40 p-5 rounded-2xl border border-gray-100 dark:border-gray-800">
                <span className="text-gray-500 dark:text-gray-400 text-xs font-semibold uppercase tracking-wider block mb-1">Focus Accuracy</span>
                <span className="text-2xl font-bold text-emerald-500">{accuracyPercent}%</span>
              </div>
              <div className="bg-slate-50 dark:bg-gray-800/40 p-5 rounded-2xl border border-gray-100 dark:border-gray-800">
                <span className="text-gray-500 dark:text-gray-400 text-xs font-semibold uppercase tracking-wider block mb-1">Avg Reaction</span>
                <span className="text-2xl font-bold text-amber-500">{avgLatency}s</span>
              </div>
              <div className="bg-slate-50 dark:bg-gray-800/40 p-5 rounded-2xl border border-gray-100 dark:border-gray-800">
                <span className="text-gray-500 dark:text-gray-400 text-xs font-semibold uppercase tracking-wider block mb-1">Impulse Control</span>
                <span className="text-2xl font-bold text-violet-600 dark:text-violet-400">
                  {earlyTaps === 0 ? "Excellent" : `${earlyTaps} re-cues`}
                </span>
              </div>
            </div>

            {/* Backend Clinical Verification Analysis Card */}
            {backendAnalysis ? (
              <div className="w-full max-w-2xl my-4 p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-left">
                <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-semibold mb-2">
                  <ShieldCheck size={20} className="text-emerald-600 dark:text-emerald-400" />
                  <span>Clinical Record Synchronized</span>
                </div>
                <p className="text-sm text-emerald-700 dark:text-emerald-300 font-medium mb-3">
                  Status: <span className="font-bold">{backendAnalysis.status}</span>
                </p>
                <div className="grid grid-cols-2 gap-3 text-xs text-gray-700 dark:text-gray-300">
                  <div className="bg-white/80 dark:bg-gray-900/60 p-2.5 rounded-xl border border-emerald-100 dark:border-emerald-900/50 flex items-center gap-2">
                    <TrendingUp size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <div>
                      <div className="text-gray-500 dark:text-gray-400">Accuracy Trend</div>
                      <div className="font-bold text-sm text-gray-900 dark:text-white">
                        {backendAnalysis.accuracy_delta > 0 ? `+${backendAnalysis.accuracy_delta}%` : `${backendAnalysis.accuracy_delta}%`}
                      </div>
                    </div>
                  </div>
                  <div className="bg-white/80 dark:bg-gray-900/60 p-2.5 rounded-xl border border-emerald-100 dark:border-emerald-900/50 flex items-center gap-2">
                    <Zap size={16} className="text-blue-600 dark:text-blue-400 shrink-0" />
                    <div>
                      <div className="text-gray-500 dark:text-gray-400">Speed Delta</div>
                      <div className="font-bold text-sm text-gray-900 dark:text-white">
                        {backendAnalysis.speed_delta_seconds > 0 ? `+${backendAnalysis.speed_delta_seconds}s faster` : `${backendAnalysis.speed_delta_seconds}s`}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="w-full max-w-2xl my-4">
                <GameSyncStatus
                  isSyncing={isSyncing}
                  backendError={backendError}
                  completionConfirmed={completionConfirmed}
                  onRetry={handleRetryCompletion}
                />
              </div>
            )}

            {/* Developer Telemetry Drawer */}
            <details className="w-full max-w-2xl bg-gray-50 dark:bg-gray-800/30 border border-gray-200 dark:border-gray-800 rounded-2xl text-left overflow-hidden mb-8">
              <summary 
                onClick={() => setShowTelemetry(!showTelemetry)}
                className="px-5 py-3.5 bg-gray-100 dark:bg-gray-800/80 font-bold text-sm text-gray-600 dark:text-gray-300 flex justify-between items-center cursor-pointer select-none"
              >
                <span className="flex items-center gap-2">
                  <Terminal size={14} />
                  Devynex / MindBloom Session Telemetry Log
                </span>
                {showTelemetry ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </summary>
              <div className="p-5 border-t border-gray-200 dark:border-gray-800">
                <pre className="bg-gray-900 text-gray-100 p-4 rounded-xl text-xs font-mono overflow-x-auto">
                  <code>{JSON.stringify({
                    game: "focus-training",
                    participant_id: activeParticipantId || "child_dev_123",
                    participant_name: participantName,
                    rounds_completed: totalRounds,
                    target_hits: hits,
                    early_attempts: earlyTaps,
                    accuracy: parseFloat(accuracyPercent),
                    average_latency_sec: parseFloat(avgLatency),
                    backend_synced: !!backendAnalysis,
                    timestamp: new Date().toISOString()
                  }, null, 2)}</code>
                </pre>
              </div>
            </details>

            <button 
              onClick={handleStartGame}
              className="px-8 py-3.5 bg-blue-600 hover:bg-blue-700 text-white rounded-full font-bold shadow-md hover:shadow-lg transition flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw size={18} />
              Play Again
            </button>
          </div>
        )}

      </div>
    </div>
  );
}
