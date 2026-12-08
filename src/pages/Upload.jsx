import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import Navbar from "../components/Navbar";
import FaceMeshCanvas from "../components/FaceMeshCanvas";
import {
  Video, Brain, Eye, CheckCircle2, ArrowRight,
  RotateCcw, Activity, Layers, FileCheck, ShieldCheck, AlertCircle, Loader2,
  Play, RefreshCw, Stethoscope, Clock, Gamepad2
} from "lucide-react";
import {
  getChildProfiles,
  getBiometricStatus,
  enrollChildFace,
  createVideoChallenge,
  analyzeUploadedVideo,
  getUserRole,
  createAssessment,
  startAssessmentVideo,
  getAssessmentVideoStatus,
  getAssessmentVideoResult,
  getParticipantAssessments,
} from "../services/api";
import { mindbloomStorage } from "../utils/mindbloomStorage";

const CHALLENGE_INSTRUCTIONS = {
  blink: "Blink naturally when the recording begins.",
  turn_left: "Slowly turn your head to your LEFT, then face the camera again.",
  turn_right: "Slowly turn your head to your RIGHT, then face the camera again.",
  nod: "Slowly nod your head DOWN, then return to a forward-facing position.",
};

const STATUS_LABELS = {
  success: "Video processing completed",
  VIDEO_COMPLETED: "Video assessment completed",
  VIDEO_PROCESSING: "Video session in progress",
  FAILED: "Video assessment halted / failed",
  video_model_not_available: "Video features extracted — classifier unavailable",
  insufficient_video_data: "Not enough usable video frames",
  participant_mismatch: "Participant verification failed",
  identity_uncertain: "Participant identity could not be confirmed",
  no_face_detected: "No face detected during verification",
  multiple_faces_detected: "More than one face detected",
  missing_reference_template: "Participant enrollment required",
  liveness_failed: "Liveness challenge was not completed",
  dependency_unavailable: "A video-processing dependency is unavailable",
  processing_error: "Video processing failed",
  error: "Video analysis could not be completed",
};

export default function Upload({ darkMode, setDarkMode }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const urlParticipantId = searchParams.get("participantId");
  const urlAssessmentId = searchParams.get("assessmentId");

  const [profiles, setProfiles] = useState([]);
  const [childId, setChildId] = useState(urlParticipantId || "");
  const [biometricStatus, setBiometricStatus] = useState(null);
  const [assessmentsList, setAssessmentsList] = useState([]);
  const [activeAssessmentId, setActiveAssessmentId] = useState(
    urlAssessmentId || mindbloomStorage.getActiveAssessmentId() || null
  );
  const [caregiverName, setCaregiverName] = useState("");
  const [caregiverConsent, setCaregiverConsent] = useState(false);
  const [referencePhoto, setReferencePhoto] = useState(null);
  const [videoFile, setVideoFile] = useState(null);
  const [challenge, setChallenge] = useState(null);
  const [results, setResults] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loadingProfiles, setLoadingProfiles] = useState(true);
  const [loadingAssessments, setLoadingAssessments] = useState(false);
  const [error, setError] = useState("");
  const [mode, setMode] = useState("camera"); // "camera" | "upload"
  const [previewActive, setPreviewActive] = useState(false);
  const [previewNotice, setPreviewNotice] = useState("");
  const [meshEnabled, setMeshEnabled] = useState(true);
  const [uploadedVideoUrl, setUploadedVideoUrl] = useState(null);
  const videoRef = useRef(null);
  const uploadedVideoRef = useRef(null);
  const previewStreamRef = useRef(null);

  useEffect(() => {
    if (!videoFile) {
      setUploadedVideoUrl(null);
      return;
    }
    const url = URL.createObjectURL(videoFile);
    setUploadedVideoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [videoFile]);

  const userRole = getUserRole();
  const isCaregiver = userRole === "CAREGIVER";
  const isClinician = userRole === "CLINICIAN";

  // 1. Fetch authorized child profiles
  useEffect(() => {
    if (urlAssessmentId) {
      mindbloomStorage.setActiveAssessmentId(urlAssessmentId);
    }
    let active = true;
    getChildProfiles()
      .then((items) => {
        if (!active) return;
        setProfiles(items || []);
        if (items?.length) {
          const stored = urlParticipantId || mindbloomStorage.getActiveChildId();
          const match = items.find((i) => String(i.id) === String(stored));
          const initialId = match ? String(match.id) : String(items[0].id);
          setChildId(initialId);
          mindbloomStorage.setActiveChildId(initialId);
        }
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoadingProfiles(false);
      });
    return () => {
      active = false;
    };
  }, [urlParticipantId, urlAssessmentId]);

  // 2. Fetch biometric status and assessments for selected child
  useEffect(() => {
    if (!childId) return;

    let active = true;
    getBiometricStatus(childId)
      .then((status) => {
        if (active) setBiometricStatus(status);
      })
      .catch((err) => {
        if (active) {
          setBiometricStatus(null);
          console.warn("Biometrics fetch notice:", err.message);
        }
      });

    Promise.resolve().then(() => {
      if (active) setLoadingAssessments(true);
    });
    getParticipantAssessments(childId)
      .then((list) => {
        if (active) setAssessmentsList(list || []);
      })
      .catch((err) => {
        if (active) {
          setAssessmentsList([]);
          console.warn("Assessments list notice:", err.message);
        }
      })
      .finally(() => {
        if (active) setLoadingAssessments(false);
      });

    return () => {
      active = false;
    };
  }, [childId]);

  // Helper to refresh assessment list
  const refreshAssessments = async (cid) => {
    const targetId = cid || childId;
    if (!targetId) return;
    try {
      const list = await getParticipantAssessments(targetId);
      setAssessmentsList(list || []);
    } catch (err) {
      console.warn("Failed refreshing assessments:", err);
    }
  };

  // Caregiver: Enroll reference photo
  const handleEnrollment = async () => {
    setError("");
    if (!childId || !referencePhoto || caregiverName.trim().length < 2 || !caregiverConsent) {
      setError("Select a child, provide a reference photo and caregiver name, and confirm consent.");
      return;
    }
    setBusy(true);
    try {
      await enrollChildFace(childId, referencePhoto, caregiverName.trim());
      setBiometricStatus(await getBiometricStatus(childId));
      setReferencePhoto(null);
      setCaregiverConsent(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
      if (mode === "camera") {
        startCameraPreview();
      } else {
        stopCameraPreview();
      }
    }
  };

  const stopCameraPreview = () => {
    if (previewStreamRef.current) {
      previewStreamRef.current.getTracks().forEach((track) => track.stop());
      previewStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setPreviewActive(false);
  };

  const startCameraPreview = async () => {
    setPreviewNotice("");
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setPreviewNotice("Live browser preview is unavailable; backend camera capture will still run.");
      return;
    }
    try {
      stopCameraPreview();
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      previewStreamRef.current = stream;
      setPreviewActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play().catch(() => {});
      }
    } catch {
      setPreviewNotice("Browser camera preview permission denied or unavailable; backend camera capture will still run.");
    }
  };

  useEffect(() => {
    if (previewActive && videoRef.current && previewStreamRef.current) {
      if (videoRef.current.srcObject !== previewStreamRef.current) {
        videoRef.current.srcObject = previewStreamRef.current;
        videoRef.current.play().catch(() => {});
      }
    }
  }, [previewActive, childId, mode]);

  useEffect(() => {
    if (mode === "camera") {
      startCameraPreview();
    } else {
      stopCameraPreview();
    }
  }, [mode]);

  useEffect(() => {
    return () => {
      stopCameraPreview();
    };
  }, []);

  // P6: Start Live Webcam Video Assessment (Caregiver Only)
  const handleStartLiveAssessment = async (existingAsmId = null) => {
    if (busy) return;
    setError("");
    setResults(null);
    setBusy(true);

    try {
      let asmId = existingAsmId || activeAssessmentId;

      // 1. Create Assessment anchor if starting a fresh session
      if (!asmId) {
        const created = await createAssessment(childId);
        asmId = created.assessment_id || created.id;
        setActiveAssessmentId(asmId);
      }
      mindbloomStorage.setActiveAssessmentId(asmId);
      mindbloomStorage.setActiveChildId(childId);

      // 2. Initiate video session
      const enforceBio = Boolean(biometricStatus?.is_enrolled && biometricStatus?.consent_obtained);
      const startRes = await startAssessmentVideo(asmId, {
        source: 0,
        duration_seconds: 15,
        enforce_verification: enforceBio,
      });

      // 3. Inspect final status & result
      const statusRes = await getAssessmentVideoStatus(asmId);

      let finalResult = null;
      try {
        finalResult = await getAssessmentVideoResult(asmId);
      } catch {
        finalResult = startRes.video_assessment || null;
      }

      setResults({
        assessment_id: asmId,
        status: statusRes.status || startRes.status,
        attempt_number: startRes.attempt_number || statusRes.video?.attempt_number || 1,
        video_score: finalResult?.video_score ?? null,
        video_confidence: finalResult?.video_confidence ?? null,
        feature_count: finalResult?.feature_count ?? statusRes.video?.feature_count ?? null,
        valid_frame_ratio: finalResult?.valid_frame_ratio ?? statusRes.video?.valid_frame_ratio ?? null,
        deepface_success_ratio: finalResult?.feature_vector?.deepface_success_ratio ?? null,
        feature_vector: finalResult?.feature_vector ?? null,
        experimental_video_prediction: finalResult?.experimental_video_prediction ?? null,
        experimental_synthetic_47_prediction: finalResult?.experimental_synthetic_47_prediction ?? null,
        verification_status: finalResult?.verification?.verification_status || statusRes.video?.verification_status || "not_enforced",
        mediapipe: finalResult?.mediapipe || finalResult?.mediapipe_summary || {},
        vit: finalResult?.vit || {},
        detail: finalResult?.detail || (statusRes.status === "FAILED" ? "Assessment session halted." : "Session completed."),
        recovery_guidance: finalResult?.recovery_guidance || null,
        videoName: "Live Webcam Session (Camera 0)",
      });

      await refreshAssessments(childId);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
      if (mode === "camera") {
        startCameraPreview();
      } else {
        stopCameraPreview();
      }
    }
  };

  // Clinician & Caregiver: View existing assessment result
  const handleViewAssessmentResult = async (asmId) => {
    setError("");
    setBusy(true);
    try {
      const res = await getAssessmentVideoResult(asmId);
      setActiveAssessmentId(asmId);
      setResults({
        assessment_id: asmId,
        status: res.status,
        attempt_number: res.attempt_number,
        total_attempts: res.total_attempts,
        video_score: res.video_score ?? null,
        video_confidence: res.video_confidence ?? null,
        feature_count: res.feature_count ?? null,
        valid_frame_ratio: res.valid_frame_ratio ?? null,
        deepface_success_ratio: res.feature_vector?.deepface_success_ratio ?? null,
        feature_vector: res.feature_vector ?? null,
        experimental_video_prediction: res.experimental_video_prediction ?? null,
        experimental_synthetic_47_prediction: res.experimental_synthetic_47_prediction ?? null,
        verification_status: res.verification?.verification_status || res.verification_status || "not_enforced",
        mediapipe: res.mediapipe || {},
        vit: res.vit || {},
        detail: res.detail || "Saved clinical video assessment record.",
        recovery_guidance: res.recovery_guidance || null,
        videoName: `Assessment Session (${asmId.slice(0, 12)}…)`,
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
      if (mode === "camera") {
        startCameraPreview();
      } else {
        stopCameraPreview();
      }
    }
  };

  // Legacy Liveness & File Upload flow
  const handleChallenge = async () => {
    setError("");
    setResults(null);
    setVideoFile(null);
    setBusy(true);
    try {
      setChallenge(await createVideoChallenge());
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
      if (mode === "camera") {
        startCameraPreview();
      } else {
        stopCameraPreview();
      }
    }
  };

  const handleAnalysis = async () => {
    setError("");
    if (!videoFile || !challenge?.challenge || !childId) {
      setError("Choose a video recorded after receiving the liveness instruction.");
      return;
    }
    if (videoFile.size > 100 * 1024 * 1024) {
      setError("The selected video exceeds the 100 MB upload limit.");
      return;
    }
    setBusy(true);
    setResults(null);
    try {
      let asmId = activeAssessmentId;
      if (!asmId) {
        const created = await createAssessment(childId);
        asmId = created.assessment_id || created.id;
        if (!asmId) {
          throw new Error("Unable to create an active assessment ID for this upload.");
        }
        setActiveAssessmentId(asmId);
        mindbloomStorage.setActiveAssessmentId(asmId);
      }
      if (uploadedVideoRef.current) {
        uploadedVideoRef.current.play().catch(() => {});
      }
      const response = await analyzeUploadedVideo({
        childId, videoFile, challengeToken: challenge.challenge, durationSeconds: 30, assessmentId: asmId,
      });
      setResults({ ...response, videoName: videoFile.name });
      setChallenge(null);
      await refreshAssessments(childId);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
      if (mode === "camera") {
        startCameraPreview();
      } else {
        stopCameraPreview();
      }
    }
  };

  const resetAssessment = () => {
    setResults(null);
    setVideoFile(null);
    setChallenge(null);
    setActiveAssessmentId(null);
    setError("");
  };

  const selectedChild = profiles.find((profile) => String(profile.id) === childId);

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-gray-950 transition-colors duration-300">
      <Navbar darkMode={darkMode} setDarkMode={setDarkMode} />
      <div className="p-6 md:p-10 max-w-7xl mx-auto">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-3">
          <div>
            <h1 className="text-4xl md:text-5xl font-bold text-gray-900 dark:text-white">
              Computer Vision Video Screening
            </h1>
            <p className="text-gray-600 dark:text-gray-400 text-lg mt-2">
              MediaPipe Face Mesh geometry and ViT affective facial analysis. Section 11 verified clinical workflow.
            </p>
          </div>
          {isClinician && (
            <span className="px-4 py-2 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 rounded-xl text-sm font-bold flex items-center gap-2">
              <Stethoscope size={16} /> Clinician Review Mode
            </span>
          )}
        </div>

        {error && (
          <div role="alert" className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300 flex gap-2">
            <AlertCircle size={18} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* MAIN PANEL */}
        {!results && (
          <div className="bg-white dark:bg-gray-900 rounded-3xl p-8 md:p-12 shadow-sm border border-gray-100 dark:border-gray-800">
            <div className="flex items-center gap-3 mb-6">
              <ShieldCheck className="text-violet-600" size={28} />
              <div>
                <h2 className="text-2xl font-bold text-gray-900 dark:text-white">
                  {isCaregiver ? "Protected Video Assessment" : "Participant Assessment Review"}
                </h2>
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  {isCaregiver
                    ? "Caregiver-authorized MediaPipe + ViT video analysis with biometric identity gating."
                    : "Clinician oversight for assigned participant assessment history and extracted features."}
                </p>
              </div>
            </div>

            {loadingProfiles ? (
              <p className="text-gray-600 dark:text-gray-300">Loading authorized participant profiles…</p>
            ) : profiles.length === 0 ? (
              <p className="rounded-xl bg-amber-50 dark:bg-amber-950/30 p-4 text-amber-900 dark:text-amber-200">
                {isCaregiver
                  ? "Create a child profile in the questionnaire section before starting video assessment."
                  : "No participants are currently assigned to your clinician account."}
              </p>
            ) : (
              <div className="space-y-6">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">
                    Select Participant
                  </label>
                  <select
                    value={childId}
                    onChange={(e) => {
                      const newId = e.target.value;
                      setChildId(newId);
                      mindbloomStorage.setActiveChildId(newId);
                      setBiometricStatus(null);
                      setChallenge(null);
                      setResults(null);
                      setActiveAssessmentId(null);
                      setError("");
                    }}
                    className="w-full max-w-xl rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 p-3 text-gray-900 dark:text-white"
                  >
                    {profiles.map((profile) => (
                      <option key={profile.id} value={profile.id}>
                        {profile.name} — {Math.floor(profile.age_months / 12)} years ({profile.sex === "m" ? "Male" : "Female"})
                      </option>
                    ))}
                  </select>
                </div>

                {/* CLINICIAN NOTICE: View-only access */}
                {!isCaregiver && (
                  <div className="rounded-2xl border border-blue-200 dark:border-blue-900 bg-blue-50/50 dark:bg-blue-950/20 p-5 space-y-3">
                    <h3 className="font-bold text-blue-900 dark:text-blue-100 flex items-center gap-2">
                      <Stethoscope size={18} /> Clinician Oversight Mode
                    </h3>
                    <p className="text-sm text-blue-800 dark:text-blue-200">
                      In accordance with Section 11 security requirements, only the owning caregiver may initiate or record video assessments. Clinicians can review completed video assessments and extracted features for actively assigned participants below.
                    </p>
                  </div>
                )}

                {/* CAREGIVER WORKFLOW */}
                {isCaregiver && (
                  <>
                    {/* Single Video Processing Consent Checkbox */}
                    <div className="rounded-2xl border border-violet-200 dark:border-violet-900 bg-violet-50/50 dark:bg-violet-950/20 p-4">
                      <label className="flex items-start gap-3 text-sm text-gray-700 dark:text-gray-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={caregiverConsent}
                          onChange={(e) => setCaregiverConsent(e.target.checked)}
                          className="mt-1"
                        />
                        <span>
                          I confirm that I am the caregiver or authorized guardian and consent to the processing of this video for MindBloom&apos;s experimental behavioral screening assessment.
                        </span>
                      </label>
                    </div>

                    {/* Mode Toggle: Live Camera Assessment vs Upload */}
                    <div className="flex gap-2 border-b border-gray-200 dark:border-gray-800 pb-3">
                      <button
                        onClick={() => setMode("camera")}
                        className={`px-4 py-2 rounded-xl text-sm font-semibold transition flex items-center gap-2 ${
                          mode === "camera"
                            ? "bg-violet-600 text-white"
                            : "bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300"
                        }`}
                      >
                        <Video size={16} /> Live Webcam Assessment
                      </button>
                      <button
                        onClick={() => setMode("upload")}
                        className={`px-4 py-2 rounded-xl text-sm font-semibold transition flex items-center gap-2 ${
                          mode === "upload"
                            ? "bg-violet-600 text-white"
                            : "bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300"
                        }`}
                      >
                        <Layers size={16} /> Upload Recorded Video
                      </button>
                    </div>

                    {/* Mode A: Live Webcam (P6 CombinedVideoAssessmentService) */}
                    {mode === "camera" && (
                      <div className="border border-violet-100 dark:border-violet-900/40 bg-violet-50/40 dark:bg-violet-950/20 rounded-2xl p-6 space-y-4">
                        <div className="flex items-center justify-between gap-3 flex-wrap">
                          <h3 className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
                            <Play size={18} className="text-violet-600" /> Start 15-Second Video Screening
                          </h3>
                          <button
                            type="button"
                            onClick={() => setMeshEnabled((prev) => !prev)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                              meshEnabled
                                ? "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-300 dark:border-sky-700"
                                : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 border-gray-200 dark:border-gray-700"
                            }`}
                          >
                            Face Mesh Overlay: {meshEnabled ? "ON" : "OFF"}
                          </button>
                        </div>
                        <p className="text-sm text-gray-600 dark:text-gray-400">
                          Initiates the full Section 11 pipeline using camera 0: participant face pre-verification, MediaPipe 47-dimensional landmark analysis, and ViT affective expressivity measurement.
                        </p>
                        {!previewActive && (
                          <button
                            type="button"
                            onClick={startCameraPreview}
                            className="rounded-lg border border-violet-300 dark:border-violet-700 bg-white dark:bg-gray-900 px-3 py-1.5 text-xs font-semibold text-violet-700 dark:text-violet-300 hover:bg-violet-50 dark:hover:bg-violet-950/40 transition"
                          >
                            Enable Camera Preview
                          </button>
                        )}
                        <div className={previewActive || busy ? "space-y-1.5" : "hidden"}>
                          <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                            {busy ? "Recording Live Assessment (Camera 0 Active)" : "Live Camera Preview (with Face Mesh)"}
                          </p>
                          <div className="relative rounded-xl overflow-hidden bg-black border border-violet-200 dark:border-violet-800 w-72 max-w-full">
                            <video
                              ref={videoRef}
                              autoPlay
                              playsInline
                              muted
                              className="w-full aspect-video object-cover"
                            />
                            <FaceMeshCanvas videoRef={videoRef} enabled={meshEnabled} active={previewActive || busy} />
                          </div>
                        </div>
                        {previewNotice && (
                          <p className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2">
                            {previewNotice}
                          </p>
                        )}
                        <button
                          disabled={busy}
                          onClick={() => handleStartLiveAssessment(null)}
                          className="rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 px-6 py-3 text-white font-bold flex items-center gap-2 shadow-sm text-base transition"
                        >
                          {busy ? (
                            <>
                              <Loader2 size={18} className="animate-spin" />
                              Recording & Processing Video (15s)…
                            </>
                          ) : (
                            <>
                              <Video size={18} />
                              Initiate Video Assessment
                            </>
                          )}
                        </button>
                      </div>
                    )}

                    {/* Mode B: Legacy Upload with Liveness Challenge */}
                    {mode === "upload" && (
                      <div className="border border-gray-200 dark:border-gray-800 rounded-2xl p-6 space-y-4">
                        <h3 className="font-bold text-gray-900 dark:text-white">Recorded Video Upload</h3>
                        {!challenge ? (
                          <button
                            disabled={busy}
                            onClick={handleChallenge}
                            className="rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 px-5 py-3 text-white font-semibold"
                          >
                            {busy ? "Preparing challenge…" : "Generate liveness instruction"}
                          </button>
                        ) : (
                          <div className="rounded-xl border border-violet-200 dark:border-violet-900 bg-violet-50 dark:bg-violet-950/30 p-4">
                            <p className="text-xs uppercase tracking-wide font-bold text-violet-700 dark:text-violet-300 mb-2">
                              Record this action near the beginning of the video
                            </p>
                            <p className="text-lg font-bold text-violet-900 dark:text-violet-100">
                              {CHALLENGE_INSTRUCTIONS[challenge.action] || challenge.action}
                            </p>
                            <p className="text-xs text-violet-800 dark:text-violet-300 mt-2">
                              Keep only the selected child in frame. Expires after five minutes.
                            </p>
                            <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mt-4 mb-2">
                              Choose recorded video file (MP4, MOV, AVI, MKV or WebM; max 100 MB)
                            </label>
                            <input
                              type="file"
                              accept="video/mp4,video/quicktime,video/x-msvideo,video/x-matroska,video/webm"
                              onChange={(e) => setVideoFile(e.target.files?.[0] || null)}
                              className="block w-full text-sm text-gray-700 dark:text-gray-300"
                            />
                            {videoFile && (
                              <div className="mt-3 space-y-2">
                                <p className="text-sm text-gray-600 dark:text-gray-300">Selected: {videoFile.name}</p>
                                {uploadedVideoUrl && (
                                  <div className="relative rounded-xl overflow-hidden bg-black border border-violet-200 dark:border-violet-800 max-w-md">
                                    <video
                                      ref={uploadedVideoRef}
                                      src={uploadedVideoUrl}
                                      controls
                                      muted
                                      loop
                                      playsInline
                                      className="w-full h-auto block"
                                    />
                                    <FaceMeshCanvas videoRef={uploadedVideoRef} enabled={meshEnabled} active={true} />
                                  </div>
                                )}
                              </div>
                            )}
                            <button
                              disabled={busy || !videoFile}
                              onClick={handleAnalysis}
                              className="mt-4 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 px-5 py-3 text-white font-semibold flex items-center gap-2"
                            >
                              {busy ? (
                                <>
                                  <Loader2 size={18} className="animate-spin" /> Processing video…
                                </>
                              ) : (
                                <>
                                  <Video size={18} /> Analyze uploaded video
                                </>
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}

                {/* PARTICIPANT'S RECENT ASSESSMENTS LIST (Available to Caregivers & Clinicians) */}
                <div className="border-t border-gray-100 dark:border-gray-800 pt-6">
                  <div className="flex justify-between items-center mb-3">
                    <h3 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                      <Clock size={18} /> Assessment History for {selectedChild?.name || "Participant"}
                    </h3>
                    <button
                      onClick={() => refreshAssessments(childId)}
                      className="text-xs text-violet-600 hover:underline flex items-center gap-1"
                    >
                      <RefreshCw size={12} /> Refresh
                    </button>
                  </div>

                  {loadingAssessments ? (
                    <p className="text-sm text-gray-500">Loading assessment history…</p>
                  ) : assessmentsList.length === 0 ? (
                    <p className="text-sm text-gray-500 bg-gray-50 dark:bg-gray-800/40 p-3 rounded-xl">
                      No video assessments recorded yet for this participant.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {assessmentsList.slice(0, 5).map((asm) => (
                        <div
                          key={asm.assessment_id}
                          className="flex items-center justify-between p-3.5 rounded-xl border border-gray-200 dark:border-gray-800 bg-slate-50/50 dark:bg-gray-800/50 hover:bg-violet-50/40 dark:hover:bg-violet-950/20 transition text-sm"
                        >
                          <div>
                            <span className="font-mono text-xs font-semibold text-gray-600 dark:text-gray-400 block">
                              ID: {asm.assessment_id}
                            </span>
                            <span className="text-xs text-gray-500">
                              Created: {asm.created_at ? new Date(asm.created_at).toLocaleString() : "—"} · Attempts: {asm.attempts_count}
                            </span>
                          </div>
                          <div className="flex items-center gap-3">
                            <span
                              className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                                asm.status === "VIDEO_COMPLETED"
                                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                                  : asm.status === "FAILED"
                                  ? "bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300"
                                  : "bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300"
                              }`}
                            >
                              {asm.status}
                            </span>
                            <button
                              onClick={() => handleViewAssessmentResult(asm.assessment_id)}
                              className="px-3 py-1.5 bg-violet-600 hover:bg-violet-700 text-white rounded-lg text-xs font-semibold transition"
                            >
                              View Results
                            </button>
                            {isCaregiver && asm.status === "FAILED" && (
                              <button
                                onClick={() => handleStartLiveAssessment(asm.assessment_id)}
                                className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-semibold transition flex items-center gap-1"
                              >
                                <RotateCcw size={12} /> Retry
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* RESULTS PANEL */}
        {results && (
          <div className="bg-white dark:bg-gray-900 rounded-3xl p-8 md:p-12 shadow-sm border border-gray-100 dark:border-gray-800">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8 pb-6 border-b border-gray-100 dark:border-gray-800">
              <div>
                <span className="text-xs uppercase font-bold tracking-wider text-violet-600 dark:text-violet-400 flex items-center gap-1.5 mb-1">
                  <CheckCircle2 size={16} /> Backend Response Received
                </span>
                <h2 className="text-3xl font-extrabold text-gray-900 dark:text-white">
                  Video Screening Assessment
                </h2>
                <div className="text-sm text-gray-500 dark:text-gray-400 flex gap-3 mt-1">
                  <span>Source: {results.videoName}</span>
                  {results.assessment_id && <span>Assessment: <span className="font-mono">{results.assessment_id}</span></span>}
                  {results.attempt_number && <span>Attempt #{results.attempt_number}</span>}
                </div>
              </div>
              <div className="flex gap-3">
                <button
                  onClick={resetAssessment}
                  className="px-5 py-2.5 bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-xl font-medium transition flex items-center gap-2 text-sm"
                >
                  <RotateCcw size={16} /> Close &amp; Back
                </button>
                {isCaregiver && results.status === "FAILED" && (
                  <button
                    onClick={() => handleStartLiveAssessment(activeAssessmentId || results.assessment_id)}
                    className="px-5 py-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold transition flex items-center gap-2 text-sm shadow-sm"
                  >
                    <RotateCcw size={16} /> Retry Assessment
                  </button>
                )}
                <button
                  onClick={() => {
                    const asmId = activeAssessmentId || results?.assessment_id;
                    const params = new URLSearchParams();
                    if (childId) params.set("participantId", childId);
                    if (asmId) params.set("assessmentId", asmId);
                    navigate(`/therapy?${params.toString()}`);
                  }}
                  className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold transition flex items-center gap-2 shadow-sm text-sm"
                >
                  <Gamepad2 size={16} /> Therapy Activities <ArrowRight size={16} />
                </button>
                <button
                  onClick={() => {
                    const asmId = activeAssessmentId || results?.assessment_id;
                    const params = new URLSearchParams();
                    if (childId) params.set("participantId", childId);
                    if (asmId) params.set("assessmentId", asmId);
                    navigate(`/reports?${params.toString()}`);
                  }}
                  className="px-6 py-2.5 bg-violet-600 hover:bg-violet-700 text-white rounded-xl font-bold transition flex items-center gap-2 shadow-md text-sm"
                >
                  <FileCheck size={16} /> View Clinical Report <ArrowRight size={16} />
                </button>
              </div>
            </div>

            {/* Status Banner */}
            <div
              className={`rounded-2xl p-6 mb-8 border ${
                results.status === "FAILED" || results.status === "error"
                  ? "border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30"
                  : "border-violet-200 dark:border-violet-900 bg-violet-50 dark:bg-violet-950/30"
              }`}
            >
              <p
                className={`text-xs uppercase font-bold tracking-wide mb-2 ${
                  results.status === "FAILED" || results.status === "error"
                    ? "text-red-700 dark:text-red-300"
                    : "text-violet-700 dark:text-violet-300"
                }`}
              >
                Processing Status
              </p>
              <p
                className={`text-xl font-bold ${
                  results.status === "FAILED" || results.status === "error"
                    ? "text-red-950 dark:text-red-100"
                    : "text-violet-950 dark:text-violet-100"
                }`}
              >
                {STATUS_LABELS[results.status] || results.status}
              </p>
              {results.detail && (
                <p className="text-sm text-gray-700 dark:text-gray-300 mt-2">{results.detail}</p>
              )}
              {results.recovery_guidance && (
                <p className="text-sm font-semibold text-gray-800 dark:text-gray-200 mt-2">
                  Guidance: {results.recovery_guidance}
                </p>
              )}
            </div>

            {/* Core Metrics */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-8">
              <Metric
                icon={<Activity className="w-8 h-8 text-emerald-500" />}
                label="Valid frame ratio"
                value={
                  results.valid_frame_ratio == null
                    ? "—"
                    : `${(results.valid_frame_ratio * 100).toFixed(1)}%`
                }
                subtext={
                  results.mediapipe?.gaze_looking_away_proportion != null
                    ? `Looking-away: ${Math.round(results.mediapipe.gaze_looking_away_proportion * 100)}% • Head motion: ${Number(results.feature_vector?.head_motion_energy || 0).toFixed(2)}`
                    : undefined
                }
              />
              <Metric
                icon={<Layers className="w-8 h-8 text-violet-500" />}
                label="Extracted features"
                value={results.feature_count ?? "--"}
              />
              <Metric
                icon={<Activity className="w-8 h-8 text-sky-500" />}
                label="DeepFace Analysis"
                value={
                  typeof results.deepface_success_ratio === "number" && Number.isFinite(results.deepface_success_ratio)
                    ? "Analysis completed successfully."
                    : "Unavailable"
                }
              />
            </div>

            {/* Honest Scientific / Clinical Transparency Notice (Case C) */}
            {results.video_score == null && results.feature_count > 0 && (
              <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 p-4 text-sm text-amber-900 dark:text-amber-200 mb-6">
                <span className="font-bold">Clinical Transparency Notice:</span> MindBloom successfully extracted 47 behavioural features. The original production video classifier (video_model.pkl) is unavailable in this environment, so no official video screening score was computed. A separate AutismBD 4-feature experimental research estimate is displayed below and is not used in the official screening score.
              </div>
            )}
            {results.video_score != null && (
              <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/30 p-4 text-sm text-blue-900 dark:text-blue-200 mb-6">
                <span className="font-bold">AI Screening Aid Notice:</span> The active 47-feature video classifier prediction must not be used as a clinical diagnosis.
              </div>
            )}

            {/* MediaPipe & ViT Affective Summaries */}
            {(results.mediapipe || results.vit) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
                {/* MediaPipe Summary */}
                <div className="bg-slate-50 dark:bg-gray-800/60 p-6 rounded-2xl border border-gray-100 dark:border-gray-700">
                  <h4 className="text-sm font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-4 flex items-center gap-2">
                    <Activity size={16} className="text-emerald-500" /> MediaPipe Behavioral Measurements
                  </h4>
                  <dl className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <dt className="text-gray-600 dark:text-gray-400">Horizontal Gaze Mean:</dt>
                      <dd className="font-semibold text-gray-900 dark:text-white">
                        {results.mediapipe?.gaze_horizontal_mean != null ? results.mediapipe.gaze_horizontal_mean : "—"}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-gray-600 dark:text-gray-400">Blink Rate per Minute:</dt>
                      <dd className="font-semibold text-gray-900 dark:text-white">
                        {results.mediapipe?.blink_rate_per_min != null ? results.mediapipe.blink_rate_per_min : "—"}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-gray-600 dark:text-gray-400">Head Movement Magnitude:</dt>
                      <dd className="font-semibold text-gray-900 dark:text-white">
                        {results.mediapipe?.head_movement_magnitude_mean != null ? results.mediapipe.head_movement_magnitude_mean : "—"}
                      </dd>
                    </div>
                  </dl>
                </div>

                {/* ViT Affective Emotion Summary */}
                <div className="bg-slate-50 dark:bg-gray-800/60 p-6 rounded-2xl border border-gray-100 dark:border-gray-700">
                  <h4 className="text-sm font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-4 flex items-center gap-2">
                    <Brain size={16} className="text-violet-500" /> ViT Affective Expressivity
                  </h4>
                  {results.feature_vector ? (
                    <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                      {["happy", "neutral", "sad", "surprise", "fear", "disgust", "angry"]
                        .map((label) => ({
                          label,
                          pct: Math.round((Number(results.feature_vector[`emotion_${label}_mean`]) || 0) * 100),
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

            {/* Separate Experimental Research Estimate Card (AutismBD 4-Feature SVM) */}
            {results.experimental_video_prediction && (
              <div className="rounded-2xl border border-indigo-200 dark:border-indigo-900/50 bg-indigo-50/50 dark:bg-indigo-950/20 p-5 mb-8">
                <h4 className="text-sm font-bold text-indigo-950 dark:text-indigo-200 mb-2">
                  Experimental Research Estimate (AutismBD 4-Feature SVM)
                </h4>
                {results.experimental_video_prediction.available ? (
                  <div className="space-y-2 text-sm">
                    <div className="flex flex-wrap gap-6">
                      <span>
                        <span className="text-gray-600 dark:text-gray-400">Experimental Score: </span>
                        <strong className="text-indigo-900 dark:text-indigo-100">
                          {typeof results.experimental_video_prediction.experimental_score === "number"
                            ? `${(results.experimental_video_prediction.experimental_score * 100).toFixed(1)}%`
                            : "—"}
                        </strong>
                      </span>
                      <span>
                        <span className="text-gray-600 dark:text-gray-400">Predicted Class: </span>
                        <strong className="text-indigo-900 dark:text-indigo-100">
                          {results.experimental_video_prediction.predicted_class === 1
                            ? "Model predicted Class 1"
                            : "Model predicted Class 0"}
                        </strong>
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                      {results.experimental_video_prediction.disclaimer ||
                        "Experimental research estimate only — not a clinical diagnosis."}
                    </p>
                  </div>
                ) : (
                  <p className="text-sm text-gray-600 dark:text-gray-400">
                    Experimental estimate unavailable.
                  </p>
                )}
              </div>
            )}

            {/* Separate Experimental 47-Feature Synthetic Model Prediction Card (only when active model is unavailable) */}
            {results.video_score == null && results.experimental_synthetic_47_prediction && (
              <div className="rounded-2xl border border-teal-200 dark:border-teal-900/50 bg-teal-50/50 dark:bg-teal-950/20 p-5 mb-8">
                <h4 className="text-sm font-bold text-teal-950 dark:text-teal-200 mb-2">
                  Experimental 47-Feature Model Prediction
                </h4>
                {results.experimental_synthetic_47_prediction.available ? (
                  <div className="space-y-2 text-sm">
                    <div className="flex flex-wrap gap-6">
                      <span>
                        <span className="text-gray-600 dark:text-gray-400">Prediction Score: </span>
                        <strong className="text-teal-900 dark:text-teal-100">
                          {typeof results.experimental_synthetic_47_prediction.experimental_score === "number"
                            ? `${(results.experimental_synthetic_47_prediction.experimental_score * 100).toFixed(1)}%`
                            : "—"}
                        </strong>
                      </span>
                      <span>
                        <span className="text-gray-600 dark:text-gray-400">Predicted Class: </span>
                        <strong className="text-teal-900 dark:text-teal-100">
                          {results.experimental_synthetic_47_prediction.predicted_class === 1
                            ? "Class 1"
                            : "Class 0"}
                        </strong>
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                      {results.experimental_synthetic_47_prediction.disclaimer ||
                        "Experimental synthetic-data model prediction — for demonstration only, not a clinical diagnosis."}
                    </p>
                  </div>
                ) : (
                  <p className="text-sm text-gray-600 dark:text-gray-400">
                    Experimental 47-feature synthetic model unavailable.
                  </p>
                )}
              </div>
            )}

            <p className="text-xs text-gray-500 dark:text-gray-400">
              Experimental feature extraction only; not a diagnostic tool.
            </p>
          </div>
        )}

        {/* Informative Feature Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mt-12">
          <FeatureCard
            icon={<Eye className="w-12 h-12 text-blue-500 mb-5" />}
            title="Facial Landmark Processing"
            text="MediaPipe Face Mesh extracts geometric facial measurements and continuous gaze-related features."
          />
          <FeatureCard
            icon={<Brain className="w-12 h-12 text-violet-600 mb-5" />}
            title="Behavioural Feature Extraction"
            text="The backend aggregates temporal measurements into a standardized 47-dimensional behavioral feature vector."
          />
          <FeatureCard
            icon={<Video className="w-12 h-12 text-pink-500 mb-5" />}
            title="Verified Video Processing"
            text="Participant verification and session-quality checks run before a result is returned."
          />
        </div>
      </div>
    </div>
  );
}

function Metric({ icon, label, value }) {
  return (
    <div className="bg-slate-50 dark:bg-gray-800/60 p-5 rounded-2xl border border-gray-100 dark:border-gray-700">
      {icon}
      <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider block mt-3 mb-1">
        {label}
      </span>
      <span className="text-2xl font-black text-gray-800 dark:text-white break-words">
        {value}
      </span>
    </div>
  );
}

function FeatureCard({ icon, title, text }) {
  return (
    <div className="bg-white dark:bg-gray-900 p-8 rounded-3xl shadow-sm border border-gray-100 dark:border-gray-800">
      {icon}
      <h3 className="text-2xl font-bold mb-3 text-gray-900 dark:text-white">{title}</h3>
      <p className="text-gray-600 dark:text-gray-400 text-sm leading-relaxed">{text}</p>
    </div>
  );
}
