import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { useState, useEffect } from "react";

import Landing from "./pages/Landing";
import Dashboard from "./pages/Dashboard";
import Upload from "./pages/Upload";
import Questionnaire from "./pages/Questionnaire";
import Therapy from "./pages/Therapy";
import Reports from "./pages/Reports";
import Login from "./pages/Login";

import { getAccessToken, getCurrentUser, getUserRole } from "./services/api";

// Checks whether the user has a valid backend session and optional allowed roles
function ProtectedRoute({ children, allowedRoles }) {
  const [status, setStatus] = useState("checking");
  const [userRole, setUserRole] = useState(null);

  useEffect(() => {
    let active = true;

    const verifySession = async () => {
      if (!getAccessToken()) {
        if (active) setStatus("unauthenticated");
        return;
      }

      try {
        const user = await getCurrentUser();
        const role = user?.role || getUserRole() || "CAREGIVER";
        if (active) {
          setUserRole(role);
          setStatus("authenticated");
        }
      } catch {
        if (active) setStatus("unauthenticated");
      }
    };

    verifySession();

    return () => {
      active = false;
    };
  }, []);

  if (status === "checking") {
    return (
      <div className="min-h-screen flex items-center justify-center text-violet-600 font-semibold">
        Verifying clinical session...
      </div>
    );
  }

  if (status === "unauthenticated") {
    return <Navigate to="/login" replace />;
  }

  // Role guard: redirect clinicians attempting to access caregiver-only screening workflows
  if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(userRole)) {
    return (
      <Navigate
        to="/dashboard"
        replace
        state={{
          accessNotice: `Access Restricted: Clinicians are not permitted to access caregiver screening workflows.`,
        }}
      />
    );
  }

  return children;
}

function App() {
  const [darkMode, setDarkMode] = useState(false);

  return (
    <div className={darkMode ? "dark" : ""}>
      <BrowserRouter>
        <Routes>
          <Route
            path="/"
            element={
              <Landing
                darkMode={darkMode}
                setDarkMode={setDarkMode}
              />
            }
          />

          <Route
            path="/login"
            element={
              <Login
                darkMode={darkMode}
                setDarkMode={setDarkMode}
              />
            }
          />

          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <Dashboard
                  darkMode={darkMode}
                  setDarkMode={setDarkMode}
                />
              </ProtectedRoute>
            }
          />

          <Route
            path="/upload"
            element={
              <ProtectedRoute allowedRoles={["CAREGIVER", "ADMIN"]}>
                <Upload
                  darkMode={darkMode}
                  setDarkMode={setDarkMode}
                />
              </ProtectedRoute>
            }
          />

          <Route
            path="/questionnaire"
            element={
              <ProtectedRoute allowedRoles={["CAREGIVER", "ADMIN"]}>
                <Questionnaire
                  darkMode={darkMode}
                  setDarkMode={setDarkMode}
                />
              </ProtectedRoute>
            }
          />

          <Route
            path="/therapy"
            element={
              <ProtectedRoute>
                <Therapy
                  darkMode={darkMode}
                  setDarkMode={setDarkMode}
                />
              </ProtectedRoute>
            }
          />

          <Route
            path="/reports"
            element={
              <ProtectedRoute>
                <Reports
                  darkMode={darkMode}
                  setDarkMode={setDarkMode}
                />
              </ProtectedRoute>
            }
          />
        </Routes>
      </BrowserRouter>
    </div>
  );
}

export default App;
