
import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import Navbar from "../components/Navbar";
import {
  Brain,
  Sparkles,
  ArrowRight,
  Activity,
  ShieldCheck,
  AlertCircle,
  FileText,
  Video,
  Gamepad2,
} from "lucide-react";
import { mindbloomStorage } from "../utils/mindbloomStorage";
import {
  createChildProfile,
  predictScreening,
  createAssessment,
  submitAssessmentQuestionnaire,
  getAssessmentQuestionnaireResult,
  getChildProfiles,
} from "../services/api";

function formatScorePercent(val, fallback = "Pending Video Assessment") {
  if (val === null || val === undefined) return fallback;
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return `${(num * 100).toFixed(1)}%`;
}

function YesNoQuestion({ label, field, hint, formData, onChange }) {
  return (
    <div className="bg-white dark:bg-gray-800 p-6 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 transition">
      <h3 className="font-semibold text-lg text-gray-800 dark:text-white mb-1">
        {label}
      </h3>

      {hint && (
        <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">
          {hint}
        </p>
      )}

      <div className="flex gap-4">
        <button
          type="button"
          onClick={() => onChange(field, "yes")}
          className={`px-8 py-2.5 rounded-xl font-medium border transition cursor-pointer ${
            formData[field] === "yes"
              ? "bg-violet-600 text-white border-violet-600 shadow-sm"
              : "bg-gray-50 dark:bg-gray-700 text-gray-700 dark:text-gray-200 border-gray-200 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-600"
          }`}
        >
          Yes
        </button>

        <button
          type="button"
          onClick={() => onChange(field, "no")}
          className={`px-8 py-2.5 rounded-xl font-medium border transition cursor-pointer ${
            formData[field] === "no"
              ? "bg-violet-600 text-white border-violet-600 shadow-sm"
              : "bg-gray-50 dark:bg-gray-700 text-gray-700 dark:text-gray-200 border-gray-200 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-600"
          }`}
        >
          No
        </button>
      </div>
    </div>
  );
}

export default function Questionnaire({ darkMode, setDarkMode }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const urlParticipantId = searchParams.get("participantId");
  const urlAssessmentId = searchParams.get("assessmentId");

  const [activeAssessmentId, setActiveAssessmentId] = useState(
    urlAssessmentId || mindbloomStorage.getActiveAssessmentId() || null
  );

  const [formData, setFormData] = useState({
    childName: "Aarav M.",
    age: "4",
    sex: "",

    playAlone: "yes",
    eyeContact: "yes",
    emotions: "yes",
    conversation: "no",
    respondName: "yes",

    firstWords: "22",
    twoWordPhrases: "32",
    eyeContactAge: "8",
    socialSmileAge: "5",

    socialDelay: 6,
    repetitiveSeverity: 7,

    sensitive: "yes",
    familyHistory: "no",
    jaundice: "no",
  });

  const [assessmentResult, setAssessmentResult] = useState(null);
  const [showModal, setShowModal] = useState(false);

  // Backend integration states
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [apiPrediction, setApiPrediction] = useState(null);
  const [apiError, setApiError] = useState("");

  // Retain a created profile if prediction fails, avoiding
  // duplicate child profiles when the user retries.
  const [childProfileId, setChildProfileId] = useState(urlParticipantId || null);

  useEffect(() => {
    let active = true;
    getChildProfiles()
      .then((items) => {
        if (!active || !items || items.length === 0) return;
        const targetId = urlParticipantId || mindbloomStorage.getActiveChildId();
        const match = items.find((p) => String(p.id) === String(targetId));
        if (match) {
          setChildProfileId(match.id);
          setFormData((prev) => ({
            ...prev,
            childName: match.name || prev.childName,
            age: match.age_months ? String(Math.max(1, Math.round(match.age_months / 12))) : prev.age,
            sex: match.sex || prev.sex,
            familyHistory: match.family_history_asd ? "yes" : "no",
            jaundice: match.jaundice_history ? "yes" : "no",
          }));
        }
      })
      .catch((err) => {
        console.warn("Could not prefill child profile:", err);
      });

    if (urlAssessmentId) {
      mindbloomStorage.setActiveAssessmentId(urlAssessmentId);
    }

    return () => {
      active = false;
    };
  }, [urlParticipantId, urlAssessmentId]);

  const handleChange = (field, value) => {
    setFormData(prev => ({
      ...prev,
      [field]: value,
    }));
  };

  const calculateAssessment = async () => {
    // Validate required child information
    if (!formData.childName.trim()) {
      setApiError("Please enter the child's name.");
      return;
    }

    const age = Number(formData.age);

    if (!Number.isFinite(age) || age <= 0 || age > 17) {
      setApiError("Please enter a valid age in years.");
      return;
    }

    if (!formData.sex) {
      setApiError("Please select the child's sex.");
      return;
    }

    setIsSubmitting(true);
    setApiError("");
    setApiPrediction(null);

    try {
      // 1. Create or resolve the child profile in the backend
      let currentChildId = childProfileId || urlParticipantId;

      if (!currentChildId) {
        const profile = await createChildProfile({
          name: formData.childName.trim(),
          age_months: Math.round(age * 12),
          sex: formData.sex,

          // These fields are mapped from the existing
          // questionnaire wording. See limitations below.
          family_history_asd: formData.familyHistory === "yes",
          jaundice_history: formData.jaundice === "yes",
        });

        currentChildId = profile.child_id;
        setChildProfileId(currentChildId);
      }
      mindbloomStorage.setActiveChildId(currentChildId);

      // 2. Resolve or create parent assessment anchor (P7 workflow)
      let targetAssessmentId = activeAssessmentId;
      if (!targetAssessmentId) {
        try {
          const newAsm = await createAssessment(currentChildId);
          targetAssessmentId = newAsm.assessment_id || newAsm.id;
          setActiveAssessmentId(targetAssessmentId);
        } catch (asmErr) {
          console.warn("Notice: assessment creation fallback:", asmErr.message);
        }
      }
      if (targetAssessmentId) {
        mindbloomStorage.setActiveAssessmentId(targetAssessmentId);
      }

      // 3. Convert the existing questionnaire answers into
      // the backend's 32 expected model features.
      //
      // Features not collected by the current frontend
      // questionnaire are temporarily set to zero.

      const features = {
        // AQ-10 features
        // A1 is not mapped: playing alone is not equivalent
        // to the backend's A1 question.
        A1_Score: 0,

        A2_Score: formData.eyeContact === "yes" ? 1 : 0,
        A3_Score: formData.emotions === "yes" ? 1 : 0,
        A4_Score: formData.conversation === "yes" ? 1 : 0,
        A5_Score: formData.respondName === "yes" ? 1 : 0,

        // Delayed first words used as a temporary indicator
        A6_Score: Number(formData.firstWords) > 18 ? 1 : 0,

        // Not independently collected
        A7_Score: 0,
        A8_Score: 0,

        // Repetitive behavior slider used as a temporary indicator
        A9_Score: Number(formData.repetitiveSeverity) >= 5 ? 1 : 0,

        // Not collected in the current questionnaire
        A10_Score: 0,

        // Demographics
        age: age,
        gender: formData.sex === "Male" ? 1 : 0,

        // Medical history
        jaundice: formData.jaundice === "yes" ? 1 : 0,
        family_history_asd:
          formData.familyHistory === "yes" ? 1 : 0,

        // Not collected
        used_app_before: 0,

        // Perinatal history not collected
        preeclampsia: 0,
        birth_asphyxia: 0,
        preterm_birth: 0,
        low_birth_weight: 0,
        consanguineous_marriage: 0,

        // Developmental and behavioral features
        social_communication_delay: Number(formData.socialDelay),
        repetitive_behaviors_score:
          Number(formData.repetitiveSeverity),

        sensory_sensitivities:
          formData.sensitive === "yes" ? 1 : 0,

        first_words_months: Number(formData.firstWords),
        two_word_phrases_months:
          Number(formData.twoWordPhrases),

        eye_contact_age_months:
          Number(formData.eyeContactAge),

        social_smile_months:
          Number(formData.socialSmileAge),

        // Co-occurring conditions not collected
        intellectual_disability: 0,
        epilepsy: 0,
        adhd: 0,
        language_disorder: 0,
        motor_delay: 0,
      };

      // 4. Send features to the CP2A assessment-linked questionnaire API.
      let prediction = null;
      if (targetAssessmentId) {
        try {
          prediction = await submitAssessmentQuestionnaire(targetAssessmentId, features);
        } catch (subErr) {
          const msg = subErr.message || "";
          if (msg.includes("already been submitted") || msg.includes("409")) {
            try {
              prediction = await getAssessmentQuestionnaireResult(targetAssessmentId);
            } catch (getErr) {
              console.warn("Could not retrieve existing assessment questionnaire result:", getErr.message);
            }
          } else {
            console.warn("Notice: Assessment questionnaire submission fallback:", subErr.message);
          }
        }
      }
      if (!prediction) {
        prediction = await predictScreening(
          currentChildId,
          features
        );
      }

      setApiPrediction(prediction);

      // 4. Preserve the original frontend assessment calculation

      // Social & Communication score (0 - 100)
      let socialRaw = 0;

      if (formData.playAlone === "yes") socialRaw += 18;
      if (formData.eyeContact === "yes") socialRaw += 22;
      if (formData.emotions === "yes") socialRaw += 18;
      if (formData.conversation === "yes") socialRaw += 18;
      if (formData.respondName === "yes") socialRaw += 24;

      const socialScore = Math.min(
        100,
        Math.round(
          socialRaw + Number(formData.socialDelay) * 3
        )
      );

      // Developmental Milestones score (0 - 100)
      let milestoneRaw = 20;

      const fw = Number(formData.firstWords) || 12;

      if (fw > 18) milestoneRaw += 25;
      if (fw > 24) milestoneRaw += 20;

      const tw = Number(formData.twoWordPhrases) || 24;

      if (tw > 28) milestoneRaw += 25;

      const ss = Number(formData.socialSmileAge) || 2;

      if (ss > 4) milestoneRaw += 15;

      const milestoneScore = Math.min(100, milestoneRaw);

      // Behavioral Severity score (0 - 100)
      const rep = Number(formData.repetitiveSeverity) || 5;

      let behaviorRaw = rep * 9;

      if (formData.sensitive === "yes") {
        behaviorRaw += 20;
      }

      const behaviorScore = Math.min(100, behaviorRaw);

      // Medical History score (0 - 100)
      let medRaw = 20;

      if (formData.familyHistory === "yes") {
        medRaw += 35;
      }

      if (formData.jaundice === "yes") {
        medRaw += 25;
      }

      const medScore = Math.min(100, medRaw);

      // Composite Weighted Risk Score (0 - 100%)
      const compositeRisk = Math.round(
        (socialScore * 0.40) +
        (milestoneScore * 0.25) +
        (behaviorScore * 0.25) +
        (medScore * 0.10)
      );

      let riskLevel = "Moderate Risk";

      let badgeColor =
        "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300";

      if (compositeRisk < 45) {
        riskLevel = "Low Risk / Typical Variation";

        badgeColor =
          "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300";

      } else if (compositeRisk > 70) {
        riskLevel = "Elevated Risk / Evaluation Recommended";

        badgeColor =
          "bg-violet-100 text-violet-800 border-violet-300 dark:bg-violet-950/60 dark:text-violet-300";
      }

      const result = {
        completed: true,
        childName: formData.childName || "Aarav M.",
        age: formData.age || 4,
        childId: currentChildId,

        riskScore: compositeRisk,
        riskLevel,
        badgeColor,

        domainScores: {
          socialCommunication: socialScore,
          developmentalMilestones: milestoneScore,
          behavioralSeverity: behaviorScore,
          medicalHistory: medScore
        },

        summary: compositeRisk > 65
          ? "AI clinical decision rules detected moderate-to-elevated markers in social response, joint attention, and speech milestone timing. Structured therapy support and developmental consultation are suggested."
          : "Early indicators show mostly typical developmental variation with mild sensitivities. Periodic checkups recommended.",

        answers: formData
      };

      // 5. Preserve the original local storage behavior
      mindbloomStorage.saveQuestionnaire(result);

      setAssessmentResult(result);
      setShowModal(true);

    } catch (error) {
      console.error("Questionnaire submission error:", error);

      setApiError(
        error.message ||
        "Unable to submit the assessment. Please check that the backend is running and try again."
      );

    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-gray-950 transition-colors duration-300">

      <Navbar darkMode={darkMode} setDarkMode={setDarkMode} />

      <div className="max-w-5xl mx-auto p-6 md:p-10">

        <h1 className="text-4xl md:text-5xl font-bold mb-3 text-gray-900 dark:text-white">
          Behavioral Questionnaire
        </h1>

        <p className="text-gray-600 dark:text-gray-400 text-lg mb-8">
          Complete the standardized early developmental screening questions for AI-assisted neurodevelopmental risk assessment.
        </p>

        {/* Progress Bar Indicator */}
        <div className="bg-gray-200 dark:bg-gray-800 rounded-full h-3 mb-10 overflow-hidden">
          <div className="bg-violet-600 h-3 rounded-full w-full"></div>
        </div>

        {/* Child Information Card */}
        <div className="bg-white dark:bg-gray-900 rounded-3xl shadow-sm p-8 mb-8 border border-gray-100 dark:border-gray-800">

          <h2 className="text-2xl font-bold mb-6 text-gray-900 dark:text-white flex items-center gap-2">
            <Brain className="text-violet-600" size={24} />
            Child Information
          </h2>

          <div className="grid md:grid-cols-2 gap-6">

            <div>
              <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">
                Child Name / Identification
              </label>

              <input
                type="text"
                placeholder="e.g. Aarav M."
                value={formData.childName}
                onChange={(e) => handleChange("childName", e.target.value)}
                className="w-full p-4 border border-gray-200 dark:border-gray-700 rounded-2xl bg-slate-50 dark:bg-gray-800 text-gray-900 dark:text-white outline-none focus:border-violet-500"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">
                Child Age (Years)
              </label>

              <input
                type="number"
                min="1"
                max="17"
                placeholder="e.g. 4"
                value={formData.age}
                onChange={(e) => handleChange("age", e.target.value)}
                className="w-full p-4 border border-gray-200 dark:border-gray-700 rounded-2xl bg-slate-50 dark:bg-gray-800 text-gray-900 dark:text-white outline-none focus:border-violet-500"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">
                Child Sex
              </label>

              <select
                value={formData.sex}
                onChange={(e) => handleChange("sex", e.target.value)}
                className="w-full p-4 border border-gray-200 dark:border-gray-700 rounded-2xl bg-slate-50 dark:bg-gray-800 text-gray-900 dark:text-white outline-none focus:border-violet-500"
              >
                <option value="">Select sex</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
              </select>
            </div>

          </div>
        </div>

        {/* Social Communication */}
        <div className="space-y-6 mb-8">

          <h2 className="text-2xl font-bold text-gray-900 dark:text-white">
            Social & Communication Indicators
          </h2>

          <YesNoQuestion
            label="Prefers to play alone rather than engaging with peers?"
            field="playAlone"
            hint="Observes whether child isolates during group play or actively initiates shared interaction."
            formData={formData}
            onChange={handleChange}
          />

          <YesNoQuestion
            label="Frequently avoids direct or joint eye contact?"
            field="eyeContact"
            hint="Consistently looks away or finds sustained gaze uncomfortable during social talking."
            formData={formData}
            onChange={handleChange}
          />

          <YesNoQuestion
            label="Struggles with understanding or expressing emotional states?"
            field="emotions"
            hint="Difficulty reading caregiver facial cues or expressing distress other than crying/meltdowns."
            formData={formData}
            onChange={handleChange}
          />

          <YesNoQuestion
            label="Demonstrates noticeable difficulty in back-and-forth conversation?"
            field="conversation"
            hint="Includes echolalia (repeating words verbatim) or inability to maintain reciprocal verbal turn-taking."
            formData={formData}
            onChange={handleChange}
          />

          <YesNoQuestion
            label="Does not respond reliably when their name is called aloud?"
            field="respondName"
            hint="Hearing is normal, but child consistently does not orient or turn toward the speaker."
            formData={formData}
            onChange={handleChange}
          />

        </div>

        {/* Development Milestones */}
        <div className="bg-white dark:bg-gray-900 rounded-3xl shadow-sm p-8 mb-8 border border-gray-100 dark:border-gray-800">

          <h2 className="text-2xl font-bold mb-6 text-gray-900 dark:text-white">
            Development Milestones (Age in Months)
          </h2>

          <div className="grid md:grid-cols-2 gap-6">

            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                Age at First Words (typical: 10–14 mos)
              </label>

              <input
                type="number"
                placeholder="Months"
                value={formData.firstWords}
                className="w-full p-4 border border-gray-200 dark:border-gray-700 rounded-2xl bg-slate-50 dark:bg-gray-800 text-gray-900 dark:text-white outline-none focus:border-violet-500"
                onChange={(e) => handleChange("firstWords", e.target.value)}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                Age at 2-Word Phrases (typical: 18–24 mos)
              </label>

              <input
                type="number"
                placeholder="Months"
                value={formData.twoWordPhrases}
                className="w-full p-4 border border-gray-200 dark:border-gray-700 rounded-2xl bg-slate-50 dark:bg-gray-800 text-gray-900 dark:text-white outline-none focus:border-violet-500"
                onChange={(e) => handleChange("twoWordPhrases", e.target.value)}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                Age of Sustained Eye Contact (typical: 4–6 mos)
              </label>

              <input
                type="number"
                placeholder="Months"
                value={formData.eyeContactAge}
                className="w-full p-4 border border-gray-200 dark:border-gray-700 rounded-2xl bg-slate-50 dark:bg-gray-800 text-gray-900 dark:text-white outline-none focus:border-violet-500"
                onChange={(e) => handleChange("eyeContactAge", e.target.value)}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                Age of Social Smile (typical: 2–3 mos)
              </label>

              <input
                type="number"
                placeholder="Months"
                value={formData.socialSmileAge}
                className="w-full p-4 border border-gray-200 dark:border-gray-700 rounded-2xl bg-slate-50 dark:bg-gray-800 text-gray-900 dark:text-white outline-none focus:border-violet-500"
                onChange={(e) => handleChange("socialSmileAge", e.target.value)}
              />
            </div>

          </div>
        </div>

        {/* Severity Sliders */}
        <div className="bg-white dark:bg-gray-900 rounded-3xl shadow-sm p-8 mb-8 border border-gray-100 dark:border-gray-800">

          <h2 className="text-2xl font-bold mb-6 text-gray-900 dark:text-white">
            Severity Assessment
          </h2>

          <div className="mb-8">

            <div className="flex justify-between items-center mb-2">
              <label className="font-semibold text-gray-800 dark:text-gray-200">
                Social Communication Delay Intensity (0 = None, 10 = Severe)
              </label>

              <span className="font-bold text-violet-600 dark:text-violet-400 bg-violet-50 dark:bg-violet-950/60 px-3 py-1 rounded-lg">
                Score: {formData.socialDelay} / 10
              </span>
            </div>

            <input
              type="range"
              min="0"
              max="10"
              value={formData.socialDelay}
              onChange={(e) => handleChange("socialDelay", e.target.value)}
              className="w-full accent-violet-600 cursor-pointer h-2 bg-gray-200 dark:bg-gray-700 rounded-lg"
            />

          </div>

          <div>

            <div className="flex justify-between items-center mb-2">
              <label className="font-semibold text-gray-800 dark:text-gray-200">
                Repetitive Behavior / Motor Mannerisms Severity
              </label>

              <span className="font-bold text-violet-600 dark:text-violet-400 bg-violet-50 dark:bg-violet-950/60 px-3 py-1 rounded-lg">
                Score: {formData.repetitiveSeverity} / 10
              </span>
            </div>

            <input
              type="range"
              min="0"
              max="10"
              value={formData.repetitiveSeverity}
              onChange={(e) => handleChange("repetitiveSeverity", e.target.value)}
              className="w-full accent-violet-600 cursor-pointer h-2 bg-gray-200 dark:bg-gray-700 rounded-lg"
            />

          </div>
        </div>

        {/* Medical History */}
        <div className="space-y-6 mb-10">

          <h2 className="text-2xl font-bold text-gray-900 dark:text-white">
            Medical & Sensory History
          </h2>

          <YesNoQuestion
            label="Highly sensitive to sensory stimuli (loud sounds, bright lights, textures)?"
            field="sensitive"
            formData={formData}
            onChange={handleChange}
          />

          <YesNoQuestion
            label="Family history of neurodevelopmental conditions or autism spectrum?"
            field="familyHistory"
            formData={formData}
            onChange={handleChange}
          />

          <YesNoQuestion
            label="History of jaundice, neonatal ICU admission, or birth complications?"
            field="jaundice"
            formData={formData}
            onChange={handleChange}
          />

        </div>

        {/* API Error */}
        {apiError && (
          <div className="mb-6 p-4 rounded-2xl border border-red-200 bg-red-50 dark:bg-red-950/30 dark:border-red-900 flex items-start gap-3">

            <AlertCircle
              size={20}
              className="text-red-600 dark:text-red-400 shrink-0 mt-0.5"
            />

            <p className="text-sm text-red-700 dark:text-red-300">
              {apiError}
            </p>

          </div>
        )}

        {/* Submit Button */}
        <button
          onClick={calculateAssessment}
          type="button"
          disabled={isSubmitting}
          className="w-full bg-violet-600 text-white py-5 rounded-2xl text-xl font-bold hover:bg-violet-700 transition shadow-lg hover:shadow-violet-200 dark:hover:shadow-none flex items-center justify-center gap-3 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
        >

          {isSubmitting ? (
            <>
              <Activity size={24} className="animate-spin" />
              Submitting Assessment...
            </>
          ) : (
            <>
              <Sparkles size={24} />
              Generate AI Risk Assessment
            </>
          )}

        </button>

      </div>

      {/* ================= ASSESSMENT RESULTS MODAL ================= */}
      {showModal && assessmentResult && (

        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">

          <div className="bg-white dark:bg-gray-900 rounded-3xl max-w-2xl w-full p-8 shadow-2xl border border-gray-100 dark:border-gray-800 relative overflow-y-auto max-h-[90vh]">

            <div className="flex justify-between items-start mb-6">

              <div>
                <span className="text-xs uppercase font-bold tracking-wider text-violet-600 dark:text-violet-400 block mb-1">
                  AI Behavioral Assessment Result
                </span>

                <h3 className="text-3xl font-extrabold text-gray-900 dark:text-white">
                  {assessmentResult.childName} (Age {assessmentResult.age})
                </h3>
              </div>

              <span className={`px-4 py-2 rounded-xl text-sm font-bold border ${assessmentResult.badgeColor}`}>
                {assessmentResult.riskLevel}
              </span>

            </div>

            {/* Original Frontend Assessment */}
            <div className="bg-slate-50 dark:bg-gray-800/60 rounded-2xl p-6 mb-6 flex flex-col sm:flex-row items-center justify-between gap-6 border border-gray-100 dark:border-gray-700">

              <div className="text-center sm:text-left">

                <div className="flex items-center gap-2 mb-1">
                  <span className="text-sm font-semibold text-gray-500 dark:text-gray-400">
                    Clinical Indicators Score
                  </span>
                  <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded bg-violet-100 dark:bg-violet-900/50 text-violet-700 dark:text-violet-300">
                    Rule-Based Heuristic
                  </span>
                </div>

                <span className="text-6xl font-black text-violet-600 dark:text-violet-400">
                  {Number.isFinite(Number(assessmentResult.riskScore)) ? `${assessmentResult.riskScore}%` : "—"}
                </span>

                <span className="text-xs text-gray-400 dark:text-gray-500 block mt-1">
                  Parent-reported milestone & developmental indicator index
                </span>

              </div>

              <p className="text-sm text-gray-600 dark:text-gray-300 max-w-sm leading-relaxed">
                {assessmentResult.summary}
              </p>

            </div>

            {/* Backend ML Prediction */}
            {apiPrediction && (

              <div className="bg-violet-50 dark:bg-violet-950/30 rounded-2xl p-6 mb-6 border border-violet-200 dark:border-violet-900">

                <div className="flex items-center gap-2 mb-4">

                  <Brain
                    size={20}
                    className="text-violet-600 dark:text-violet-400"
                  />

                  <h4 className="font-bold text-gray-900 dark:text-white">
                    Backend Machine Learning Prediction
                  </h4>

                </div>

                {(() => {
                  const isMultimodalIntegrated =
                    apiPrediction.models_evaluated !== "questionnaire_only" &&
                    !apiPrediction.models_evaluated?.startsWith("questionnaire_only:") &&
                    apiPrediction.video_score != null &&
                    apiPrediction.final_score != null &&
                    Number.isFinite(Number(apiPrediction.final_score));

                  return (
                    <div className="grid grid-cols-2 gap-4 mb-4">

                      <div>
                        <span className="text-xs text-gray-500 dark:text-gray-400 block mb-1">
                          ML Integrated Final Score
                        </span>

                        <span className={
                          isMultimodalIntegrated
                            ? "text-3xl font-black text-violet-600 dark:text-violet-400"
                            : "text-lg font-bold text-violet-600 dark:text-violet-400"
                        }>
                          {isMultimodalIntegrated
                            ? `${(Number(apiPrediction.final_score) * 100).toFixed(1)}%`
                            : "Pending Video Assessment"}
                        </span>
                        {!isMultimodalIntegrated && (
                          <span className="text-[11px] text-gray-500 dark:text-gray-400 block mt-0.5">
                            Awaiting video assessment & fusion
                          </span>
                        )}
                      </div>

                      <div>
                        <span className="text-xs text-gray-500 dark:text-gray-400 block mb-1">
                          Backend Risk Level
                        </span>

                        <span className="text-xl font-bold text-gray-900 dark:text-white capitalize">
                          {apiPrediction.risk_level || apiPrediction.risk_tier || "Pending"}
                        </span>
                        <span className="text-[11px] text-gray-500 dark:text-gray-400 block mt-0.5">
                          {isMultimodalIntegrated ? "Multimodal classification" : "Questionnaire model classification"}
                        </span>
                      </div>

                    </div>
                  );
                })()}

                <div className="text-sm text-gray-700 dark:text-gray-300 space-y-2">

                  <p>
                    <strong>Questionnaire model score:</strong>{" "}
                    {formatScorePercent(apiPrediction.questionnaire_score, "—")}
                  </p>

                  <p>
                    <strong>Models evaluated:</strong>{" "}
                    {apiPrediction.models_evaluated || "questionnaire_only"}
                  </p>

                  <p>
                    <strong>Video assessment:</strong>{" "}
                    {apiPrediction.video_score != null && Number.isFinite(Number(apiPrediction.video_score))
                      ? `${(Number(apiPrediction.video_score) * 100).toFixed(1)}%`
                      : "Not included"}
                  </p>

                  {apiPrediction.explanation && (
                    <p className="leading-relaxed">
                      {apiPrediction.explanation}
                    </p>
                  )}

                </div>

                {apiPrediction.top_features?.length > 0 && (

                  <div className="mt-4 pt-4 border-t border-violet-200 dark:border-violet-900">

                    <p className="text-xs font-bold uppercase tracking-wide text-gray-600 dark:text-gray-300 mb-2">
                      Important Model Features
                    </p>

                    {apiPrediction.top_features.map((feature, index) => (

                      <div
                        key={`${feature.feature}-${index}`}
                        className="flex justify-between text-sm py-1 text-gray-700 dark:text-gray-300"
                      >
                        <span>{feature.feature}</span>
                        <span>
                          {feature.importance != null && Number.isFinite(Number(feature.importance))
                            ? Number(feature.importance).toFixed(3)
                            : "—"}
                        </span>
                      </div>

                    ))}

                  </div>

                )}

                <p className="text-xs text-gray-500 dark:text-gray-400 mt-4 leading-relaxed">
                  {apiPrediction.disclaimer || "MindBloom is an experimental screening aid and not a diagnostic tool."}
                </p>

              </div>

            )}

            {/* Domain Scores Breakdown */}
            <div className="space-y-3 mb-8">

              <h4 className="text-sm font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wide">
                Domain Indicator Breakdown
              </h4>

              <div>

                <div className="flex justify-between text-xs font-semibold mb-1 text-gray-600 dark:text-gray-400">
                  <span>Social & Joint Attention Delay</span>
                  <span>{Number.isFinite(Number(assessmentResult.domainScores?.socialCommunication)) ? `${assessmentResult.domainScores.socialCommunication}%` : "—"}</span>
                </div>

                <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2 overflow-hidden">
                  <div
                    className="bg-violet-600 h-2 rounded-full"
                    style={{
                      width: `${Math.max(0, Math.min(100, Number(assessmentResult.domainScores?.socialCommunication) || 0))}%`
                    }}
                  />
                </div>

              </div>

              <div>

                <div className="flex justify-between text-xs font-semibold mb-1 text-gray-600 dark:text-gray-400">
                  <span>Developmental Milestone Timing</span>
                  <span>{Number.isFinite(Number(assessmentResult.domainScores?.developmentalMilestones)) ? `${assessmentResult.domainScores.developmentalMilestones}%` : "—"}</span>
                </div>

                <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2 overflow-hidden">
                  <div
                    className="bg-blue-500 h-2 rounded-full"
                    style={{
                      width: `${Math.max(0, Math.min(100, Number(assessmentResult.domainScores?.developmentalMilestones) || 0))}%`
                    }}
                  />
                </div>

              </div>

              <div>

                <div className="flex justify-between text-xs font-semibold mb-1 text-gray-600 dark:text-gray-400">
                  <span>Repetitive & Sensory Behaviors</span>
                  <span>{Number.isFinite(Number(assessmentResult.domainScores?.behavioralSeverity)) ? `${assessmentResult.domainScores.behavioralSeverity}%` : "—"}</span>
                </div>

                <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2 overflow-hidden">
                  <div
                    className="bg-amber-500 h-2 rounded-full"
                    style={{
                      width: `${Math.max(0, Math.min(100, Number(assessmentResult.domainScores?.behavioralSeverity) || 0))}%`
                    }}
                  />
                </div>

              </div>

            </div>

            <p className="text-xs text-gray-400 dark:text-gray-500 mb-6 leading-relaxed flex items-center gap-1.5">

              <ShieldCheck
                size={16}
                className="text-emerald-500 shrink-0"
              />

              This assessment is an experimental screening aid and does not constitute a formal medical diagnosis.

            </p>

            {/* Action Buttons */}
            <div className="flex flex-col sm:flex-row gap-3">
              <button
                onClick={() => {
                  const asm = activeAssessmentId;
                  const pId = childProfileId || urlParticipantId;
                  const params = new URLSearchParams();
                  if (asm) params.set("assessmentId", asm);
                  if (pId) params.set("participantId", pId);
                  navigate(`/upload?${params.toString()}`);
                }}
                className="flex-1 bg-violet-600 hover:bg-violet-700 text-white py-3 px-5 rounded-xl font-bold transition flex items-center justify-center gap-2 cursor-pointer shadow-md text-sm"
              >
                <Video size={16} />
                Proceed to Video Assessment
                <ArrowRight size={16} />
              </button>

              <button
                onClick={() => {
                  const asm = activeAssessmentId;
                  const pId = childProfileId || urlParticipantId;
                  const params = new URLSearchParams();
                  if (asm) params.set("assessmentId", asm);
                  if (pId) params.set("participantId", pId);
                  navigate(`/therapy?${params.toString()}`);
                }}
                className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white py-3 px-5 rounded-xl font-bold transition flex items-center justify-center gap-2 cursor-pointer shadow-md text-sm"
              >
                <Gamepad2 size={16} />
                Therapy Activities
              </button>

              <button
                onClick={() => {
                  const asm = activeAssessmentId;
                  const pId = childProfileId || urlParticipantId;
                  const params = new URLSearchParams();
                  if (asm) params.set("assessmentId", asm);
                  if (pId) params.set("participantId", pId);
                  navigate(`/reports?${params.toString()}`);
                }}
                className="px-5 py-3 bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-200 rounded-xl font-semibold transition flex items-center justify-center gap-2 cursor-pointer text-sm"
              >
                <FileText size={16} />
                View Report
              </button>
            </div>

          </div>

        </div>

      )}

    </div>
  );
}