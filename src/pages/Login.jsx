import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import {
  Brain,
  ShieldCheck,
  User,
  Stethoscope,
  ArrowRight,
  Lock,
  Mail,
  Moon,
  Sun
} from "lucide-react";
import logo from "../assets/usethis.png";
import { login as apiLogin, registerUser } from "../services/api";

export default function Login({ darkMode, setDarkMode }) {
  const navigate = useNavigate();

  const [role, setRole] = useState("parent");
  const [authMode, setAuthMode] = useState("signin"); // "signin" | "signup"
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const handleLogin = async (e) => {
    e.preventDefault();

    setErrorMessage("");
    setIsLoading(true);

    try {
      if (role === "parent" && authMode === "signup") {
        await registerUser({ email: email.trim(), password, role: "CAREGIVER" });
      }
      await apiLogin(email.trim(), password);
      navigate("/dashboard", { replace: true });
    } catch (error) {
      setErrorMessage(error.message || "Unable to sign in. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleQuickDemo = (demoRole) => {
    setRole(demoRole);

    setEmail(
      demoRole === "clinician"
        ? "dr.sarah.chen@pediatrics.org"
        : "caregiver.aarav@mindbloom.health"
    );

    setPassword("");
    setErrorMessage(
      "Demo accounts are not configured on the backend. Please use a registered account."
    );
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-violet-50 to-slate-100 dark:from-gray-950 dark:via-gray-900 dark:to-gray-950 flex flex-col justify-between p-6 transition-colors duration-300">

      {/* Top Bar */}
      <div className="max-w-7xl w-full mx-auto flex justify-between items-center py-2">
        <Link to="/" className="flex items-center gap-3">
          <img src={logo} alt="MindBloom Logo" className="w-10 h-10 object-contain" />
          <span className="text-2xl font-bold text-violet-600 dark:text-violet-400">
            MindBloom
          </span>
        </Link>

        <button
          onClick={() => setDarkMode(!darkMode)}
          className="p-3 rounded-xl bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 shadow-sm border border-gray-200 dark:border-gray-700 transition cursor-pointer"
        >
          {darkMode ? <Sun size={18} /> : <Moon size={18} />}
        </button>
      </div>

      {/* Main Login Card */}
      <div className="max-w-md w-full mx-auto bg-white dark:bg-gray-900 rounded-3xl p-8 md:p-10 shadow-xl border border-gray-100 dark:border-gray-800 my-8">

        <div className="text-center mb-8">
          <div className="w-16 h-16 rounded-2xl bg-violet-100 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400 flex items-center justify-center mx-auto mb-4 font-bold">
            <Brain size={32} />
          </div>
          <h1 className="text-3xl font-extrabold text-gray-900 dark:text-white mb-2">
            Welcome to MindBloom
          </h1>
          <p className="text-gray-500 dark:text-gray-400 text-sm">
            AI-based neurodevelopmental screening & therapy platform.
          </p>
        </div>

        {/* Role Selector Tabs */}
        <div className="grid grid-cols-2 gap-2 p-1.5 bg-gray-100 dark:bg-gray-800 rounded-2xl mb-6">
          <button
            type="button"
            onClick={() => setRole("parent")}
            className={`py-2 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition cursor-pointer ${
              role === "parent"
                ? "bg-white dark:bg-gray-700 text-violet-600 dark:text-violet-300 shadow-sm"
                : "text-gray-500 dark:text-gray-400 hover:text-gray-800"
            }`}
          >
            <User size={16} />
            Parent / Caregiver
          </button>

          <button
            type="button"
            onClick={() => setRole("clinician")}
            className={`py-2 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition cursor-pointer ${
              role === "clinician"
                ? "bg-white dark:bg-gray-700 text-violet-600 dark:text-violet-300 shadow-sm"
                : "text-gray-500 dark:text-gray-400 hover:text-gray-800"
            }`}
          >
            <Stethoscope size={16} />
            Clinician / Specialist
          </button>
        </div>

        {/* Backend Login Form */}
        <form onSubmit={handleLogin} className="space-y-4 mb-6">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1.5">
              Portal Account Email
            </label>
            <div className="relative">
              <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
              <input
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setErrorMessage("");
                }}
                required
                autoComplete="email"
                className="w-full pl-11 pr-4 py-3.5 bg-slate-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-gray-900 dark:text-white outline-none focus:border-violet-500 text-sm font-medium"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 mb-1.5">
              Security Key / Password
            </label>
            <div className="relative">
              <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
              <input
                type="password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setErrorMessage("");
                }}
                required
                autoComplete="current-password"
                className="w-full pl-11 pr-4 py-3.5 bg-slate-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-gray-900 dark:text-white outline-none focus:border-violet-500 text-sm font-medium"
              />
            </div>
          </div>

          {errorMessage && (
            <p
              role="alert"
              aria-live="polite"
              className="text-sm text-red-600 dark:text-red-400 text-center"
            >
              {errorMessage}
            </p>
          )}

          <button
            type="submit"
            disabled={isLoading}
            className="w-full bg-violet-600 hover:bg-violet-700 disabled:opacity-60 disabled:cursor-not-allowed text-white py-3.5 rounded-xl font-bold transition shadow-md hover:shadow-lg flex items-center justify-center gap-2 cursor-pointer"
          >
            {isLoading
              ? role === "parent" && authMode === "signup"
                ? "Creating Account..."
                : "Signing In..."
              : role === "parent" && authMode === "signup"
              ? "Sign Up as Parent / Caregiver"
              : "Sign In to Dashboard"}
            {!isLoading && <ArrowRight size={18} />}
          </button>

          {role === "parent" && (
            <div className="flex items-center justify-center gap-2 text-xs text-gray-500 dark:text-gray-400 pt-1">
              <span>{authMode === "signin" ? "New parent or caregiver?" : "Already have an account?"}</span>
              <button
                type="button"
                onClick={() => {
                  setAuthMode(authMode === "signin" ? "signup" : "signin");
                  setErrorMessage("");
                }}
                className="font-bold text-violet-600 dark:text-violet-400 hover:underline cursor-pointer"
              >
                {authMode === "signin" ? "Sign Up" : "Sign In"}
              </button>
            </div>
          )}
        </form>

        {/* Compliance Footer Note */}
        <div className="mt-8 text-center flex items-center justify-center gap-1.5 text-xs text-gray-400 dark:text-gray-500">
          <ShieldCheck size={16} className="text-emerald-500" />
          <span>HIPAA Health Data Compliant Protocol</span>
        </div>

      </div>

      <div className="text-center text-xs text-gray-400 dark:text-gray-500 pb-2">
        MindBloom AI-Enabled Multimodal Neurodevelopmental Screening & Therapy Monitoring Platform
      </div>

    </div>
  );
}
