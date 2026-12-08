
const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000";

const TOKEN_KEY = "mindbloom_access_token";
const REFRESH_TOKEN_KEY = "mindbloom_refresh_token";
const USER_ROLE_KEY = "mindbloom_user_role";
const USER_NAME_KEY = "mindbloom_user_name";
const TOKEN_EXPIRES_IN_KEY = "mindbloom_token_expires_in";

// ------------------------------
// TOKEN & SESSION MANAGEMENT
// ------------------------------

export function getAccessToken() {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function saveAccessToken(token) {
  sessionStorage.setItem(TOKEN_KEY, token);
}

export function getRefreshToken() {
  return sessionStorage.getItem(REFRESH_TOKEN_KEY);
}

export function saveRefreshToken(token) {
  sessionStorage.setItem(REFRESH_TOKEN_KEY, token);
}

export function getUserRole() {
  return sessionStorage.getItem(USER_ROLE_KEY) || "CAREGIVER";
}

export function saveUserRole(role) {
  sessionStorage.setItem(USER_ROLE_KEY, role);
}

export function getUserFullName() {
  return sessionStorage.getItem(USER_NAME_KEY) || null;
}

export function saveUserFullName(fullName) {
  if (fullName) {
    sessionStorage.setItem(USER_NAME_KEY, fullName);
  }
}

export function saveTokenExpiresIn(expiresIn) {
  if (expiresIn !== undefined && expiresIn !== null) {
    sessionStorage.setItem(TOKEN_EXPIRES_IN_KEY, String(expiresIn));
  }
}

export function clearAccessToken() {
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(REFRESH_TOKEN_KEY);
  sessionStorage.removeItem(USER_ROLE_KEY);
  sessionStorage.removeItem(USER_NAME_KEY);
  sessionStorage.removeItem(TOKEN_EXPIRES_IN_KEY);
  sessionStorage.removeItem("mindbloom_active_assessment_id");
  localStorage.removeItem("mindbloom_active_assessment_id");
  sessionStorage.removeItem("mindbloom_active_child_id");
  localStorage.removeItem("mindbloom_active_child_id");
}

// ------------------------------
// COMMON API REQUEST FUNCTION
// ------------------------------

async function apiRequest(
  path,
  { method = "GET", body, auth = true } = {}
) {
  const headers = {
    Accept: "application/json",
  };

  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const token = getAccessToken();

  if (auth && token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    if (response.status === 401 && auth) {
      clearAccessToken();
    }

    const message =
      data?.detail ||
      data?.message ||
      `Request failed with status ${response.status}`;

    throw new Error(message);
  }

  return data;
}

// ------------------------------
// AUTHENTICATION
// ------------------------------

export async function registerUser({
  email,
  password,
  full_name,
  name,
  confirm_password,
}) {
  return apiRequest("/auth/register", {
    method: "POST",
    body: {
      email,
      password,
      ...(full_name !== undefined ? { full_name } : {}),
      ...(name !== undefined ? { name } : {}),
      ...(confirm_password !== undefined ? { confirm_password } : {}),
    },
    auth: false,
  });
}

export async function login(email, password) {
  sessionStorage.removeItem("mindbloom_active_assessment_id");
  localStorage.removeItem("mindbloom_active_assessment_id");
  sessionStorage.removeItem("mindbloom_active_child_id");
  localStorage.removeItem("mindbloom_active_child_id");
  const data = await apiRequest("/auth/login", {
    method: "POST",
    body: { email, password },
    auth: false,
  });

  if (!data.access_token) {
    throw new Error("The server did not return an access token.");
  }

  saveAccessToken(data.access_token);
  if (data.refresh_token) {
    saveRefreshToken(data.refresh_token);
  }
  if (data.role) {
    saveUserRole(data.role);
  }
  if (data.full_name) {
    saveUserFullName(data.full_name);
  }
  if (data.expires_in !== undefined) {
    saveTokenExpiresIn(data.expires_in);
  }

  return data;
}

export async function refreshSession() {
  const refreshToken = getRefreshToken();
  if (!refreshToken) {
    clearAccessToken();
    throw new Error("No refresh token available.");
  }

  const data = await apiRequest("/auth/refresh", {
    method: "POST",
    body: { refresh_token: refreshToken },
    auth: false,
  });

  if (data.access_token) {
    saveAccessToken(data.access_token);
  }
  if (data.refresh_token) {
    saveRefreshToken(data.refresh_token);
  }
  if (data.role) {
    saveUserRole(data.role);
  }
  if (data.full_name) {
    saveUserFullName(data.full_name);
  }
  if (data.expires_in !== undefined) {
    saveTokenExpiresIn(data.expires_in);
  }

  return data;
}

export async function getCurrentUser() {
  const user = await apiRequest("/auth/me");
  if (user?.role) {
    saveUserRole(user.role);
  }
  if (user?.full_name) {
    saveUserFullName(user.full_name);
  }
  return user;
}

export async function changePassword({
  current_password,
  new_password,
  confirm_password,
}) {
  const data = await apiRequest("/auth/change-password", {
    method: "POST",
    body: {
      current_password,
      new_password,
      ...(confirm_password !== undefined ? { confirm_password } : {}),
    },
  });
  // Changing password revokes active access and refresh sessions on the server
  clearAccessToken();
  return data;
}

export async function logout() {
  try {
    const refreshToken = getRefreshToken();
    if (getAccessToken()) {
      await apiRequest("/auth/logout", {
        method: "POST",
        body: refreshToken ? { refresh_token: refreshToken } : undefined,
      });
    }
  } finally {
    clearAccessToken();
  }
}

// ------------------------------
// CLINICIAN ASSIGNMENT MANAGEMENT
// ------------------------------

export async function assignClinician(childId, clinicianId) {
  return apiRequest(`/profiles/${childId}/assign-clinician`, {
    method: "POST",
    body: { clinician_id: clinicianId },
  });
}

export async function unassignClinician(childId, clinicianId) {
  return apiRequest(`/profiles/${childId}/assign-clinician/${clinicianId}`, {
    method: "DELETE",
  });
}

// ------------------------------
// CHILD PROFILE / PARTICIPANT MANAGEMENT
// ------------------------------

export async function createChildProfile(profile) {
  return apiRequest("/api/v1/participants", {
    method: "POST",
    body: profile,
  });
}

export async function getChildProfiles() {
  return apiRequest("/api/v1/participants");
}

export async function getChildProfile(childId) {
  return apiRequest(`/api/v1/participants/${childId}`);
}

export async function updateChildProfile(childId, updates) {
  return apiRequest(`/api/v1/participants/${childId}`, {
    method: "PATCH",
    body: updates,
  });
}

export async function deleteChildProfile(childId) {
  return apiRequest(`/api/v1/participants/${childId}`, {
    method: "DELETE",
  });
}

export async function getParticipantHistory(childId) {
  return apiRequest(`/api/v1/participants/${childId}/history`);
}

export const createParticipant = createChildProfile;
export const getParticipants = getChildProfiles;
export const getParticipant = getChildProfile;
export const updateParticipant = updateChildProfile;
export const deleteParticipant = deleteChildProfile;

// ------------------------------
// MACHINE LEARNING PREDICTION
// ------------------------------

export async function predictScreening(childId, features) {
  return apiRequest("/predict", {
    method: "POST",
    body: {
      child_id: childId,
      features,
    },
  });
}
// ------------------------------
// VERIFIED VIDEO ASSESSMENT
// ------------------------------

async function multipartRequest(path, formData) {
  const headers = { Accept: "application/json" };
  const token = getAccessToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: "POST",
    headers,
    body: formData,
  });

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401) clearAccessToken();
    throw new Error(
      data?.detail || data?.message || `Request failed with status ${response.status}`
    );
  }
  return data;
}

export function getBiometricStatus(childId) {
  return apiRequest(`/profiles/${childId}/biometrics`);
}

export function createVideoChallenge() {
  return apiRequest("/video/challenge", { method: "POST" });
}

export function enrollChildFace(childId, imageFile, caregiverName) {
  const formData = new FormData();
  formData.append("file", imageFile);
  formData.append("caregiver_consent", "true");
  formData.append("caregiver_name", caregiverName);
  return multipartRequest(`/profiles/${childId}/enroll-face/upload`, formData);
}

export function analyzeUploadedVideo({ childId, videoFile, challengeToken, durationSeconds = 30, assessmentId = null }) {
  const formData = new FormData();
  formData.append("file", videoFile);
  formData.append("child_id", String(childId));
  formData.append("duration_seconds", String(durationSeconds));
  formData.append("enforce_verification", "true");
  formData.append("challenge_token", challengeToken);
  if (assessmentId) {
    formData.append("assessment_id", String(assessmentId));
  }
  return multipartRequest("/video/analyze/upload", formData);
}

// ------------------------------
// PROTECTED VIDEO ASSESSMENTS (P6)
// ------------------------------

export async function createAssessment(participantId) {
  return apiRequest("/api/v1/assessments", {
    method: "POST",
    body: { participant_id: parseInt(participantId, 10) },
  });
}

export async function getAssessment(assessmentId) {
  return apiRequest(`/api/v1/assessments/${assessmentId}`);
}

export async function getParticipantAssessments(participantId) {
  return apiRequest(`/api/v1/participants/${participantId}/assessments`);
}

export async function startAssessmentVideo(
  assessmentId,
  {
    source = 0,
    duration_seconds = 15,
    enforce_verification = false,
    challenge_action = null,
    challenge_token = null,
  } = {}
) {
  return apiRequest(`/api/v1/assessments/${assessmentId}/video/start`, {
    method: "POST",
    body: {
      source,
      duration_seconds,
      enforce_verification,
      challenge_action,
      challenge_token,
    },
  });
}

export async function getAssessmentVideoStatus(assessmentId) {
  return apiRequest(`/api/v1/assessments/${assessmentId}/video/status`);
}

export async function getAssessmentVideoResult(assessmentId) {
  return apiRequest(`/api/v1/assessments/${assessmentId}/video/result`);
}

export const startVideoAssessment = startAssessmentVideo;
export const getVideoAssessmentStatus = getAssessmentVideoStatus;
export const getVideoAssessmentResult = getAssessmentVideoResult;

// ------------------------------
// ASSESSMENT-LINKED QUESTIONNAIRE & INTEGRATED REPORT (P7)
// ------------------------------

export async function getAssessmentQuestionnaire(assessmentId) {
  return apiRequest(`/api/v1/assessments/${assessmentId}/questionnaire`);
}

export async function submitAssessmentQuestionnaire(assessmentId, features) {
  return apiRequest(`/api/v1/assessments/${assessmentId}/questionnaire`, {
    method: "POST",
    body: { features },
  });
}

export async function getAssessmentQuestionnaireResult(assessmentId) {
  return apiRequest(`/api/v1/assessments/${assessmentId}/questionnaire/result`);
}

export async function integrateAssessment(assessmentId) {
  return apiRequest(`/api/v1/assessments/${assessmentId}/integrate`, {
    method: "POST",
  });
}

export async function getAssessmentIntegratedResult(assessmentId) {
  return apiRequest(`/api/v1/assessments/${assessmentId}/integrated-result`);
}

export async function getAssessmentReport(assessmentId) {
  return apiRequest(`/api/v1/assessments/${assessmentId}/report`);
}

// ------------------------------
// COGNITIVE THERAPY GAME SESSIONS (P5)
// ------------------------------

export async function startGameSession(participantId, gameId, payload = {}) {
  const activeAssessmentId =
    payload.assessment_id ??
    (typeof window !== "undefined"
      ? window.sessionStorage?.getItem("mindbloom_active_assessment_id") ||
        window.localStorage?.getItem("mindbloom_active_assessment_id") ||
        null
      : null);
  const body = activeAssessmentId ? { ...payload, assessment_id: activeAssessmentId } : payload;
  return apiRequest(`/api/v1/participants/${participantId}/games/${gameId}/start`, {
    method: "POST",
    body,
  });
}

export async function recordGameEvent(sessionId, eventData) {
  return apiRequest(`/api/v1/game-sessions/${sessionId}/events`, {
    method: "POST",
    body: eventData,
  });
}

export async function completeGameSession(sessionId, metrics = {}) {
  return apiRequest(`/api/v1/game-sessions/${sessionId}/complete`, {
    method: "POST",
    body: metrics,
  });
}

export async function getGameSession(sessionId) {
  return apiRequest(`/api/v1/game-sessions/${sessionId}`);
}

export async function getParticipantGameProgress(participantId) {
  return apiRequest(`/api/v1/participants/${participantId}/games/progress`);
}

export async function getParticipantGameHistory(participantId) {
  return apiRequest(`/api/v1/participants/${participantId}/games/history`);
}

export async function logGameSession(childId, sessionData) {
  return apiRequest(`/profiles/${childId}/game-session/`, {
    method: "POST",
    body: {
      game_name: sessionData.game_name,
      accuracy: parseFloat(sessionData.accuracy || 0),
      completion_time_sec: parseFloat(sessionData.completion_time || sessionData.completion_time_sec || 0),
      reaction_time_ms: parseFloat(sessionData.reaction_time_ms || 1200.0),
    },
  });
}

export async function getGameSessions(childId) {
  return apiRequest(`/profiles/${childId}/game-sessions`);
}

export async function getAvailableGames() {
  return apiRequest("/games");
}

export async function syncPendingGameSessions() {
  try {
    const raw = localStorage.getItem("mindbloom_therapy_sessions");
    if (!raw) return [];
    const sessions = JSON.parse(raw);
    let updated = false;

    for (let i = 0; i < sessions.length; i++) {
      const s = sessions[i];
      if (!s.is_synced && s.child_id && getAccessToken()) {
        try {
          await logGameSession(s.child_id, s);
          s.is_synced = true;
          updated = true;
        } catch (err) {
          console.warn(`Failed to sync game session ${s.id}:`, err);
        }
      }
    }

    if (updated) {
      localStorage.setItem("mindbloom_therapy_sessions", JSON.stringify(sessions));
    }
    return sessions;
  } catch (err) {
    console.error("Error synchronizing pending therapy sessions:", err);
    return [];
  }
}
