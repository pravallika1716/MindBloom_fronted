# MindBloom Frontend

MindBloom is a web-based screening and therapy-progress platform for Autism Spectrum Disorder (ASD) early-screening research. The frontend provides role-based workflows for caregivers and clinicians to manage child profiles, complete behavioral questionnaires, run recorded-video or live-webcam assessments, play cognitive therapy games, and review assessment-specific reports.

> **Clinical Disclaimer:** MindBloom is an experimental academic screening aid and decision-support tool. It is **not** a clinical diagnostic tool and does not provide or replace a formal medical diagnosis of Autism Spectrum Disorder (ASD).

---

## Technologies Used

- **Framework:** React `^19.2.5` with Vite `^8.0.10`
- **Routing:** `react-router-dom` `^7.15.0`
- **Styling & Animation:** Tailwind CSS `^4.2.4` (`@tailwindcss/vite`), `framer-motion` `^12.38.0`
- **Charts & Icons:** `recharts` `^3.8.1`, `lucide-react` `^1.14.0`
- **Linting:** ESLint `^10.2.1`

---

## Implemented Frontend Features

- **Authentication & Role-Based Access (`Login.jsx`):** Caregiver and clinician login/registration with JWT access/refresh tokens stored in `sessionStorage`.
- **Child Profile & Assessment Dashboard (`Dashboard.jsx`):** Profile selection, creation, and assessment overview scoped to authorized caregivers and assigned clinicians.
- **Behavioral Questionnaire (`Questionnaire.jsx`):** Assessment-linked questionnaire submission with fresh per-assessment state.
- **Video Assessment (`Upload.jsx`):**
  - Repeatable recorded-video uploads per assessment ID.
  - Repeatable live-webcam recording with on-screen preview, duration selection, and stream cleanup.
  - Optional consented reference face photo enrollment.
- **Cognitive Therapy Games (`Therapy.jsx`):** Interactive games (`EmotionRecognition.jsx`, `FocusTraining.jsx`, `MemoryMatch.jsx`, `ResponseChallenge.jsx`) with per-session gameplay tracking.
- **Reports & History (`Reports.jsx`):** Assessment-specific reports, indicator visualizations, and longitudinal assessment history.

---

## Project Structure

```text
frontend/
├── index.html
├── package.json
├── vite.config.js
├── eslint.config.js
└── src/
    ├── App.jsx
    ├── main.jsx
    ├── components/
    │   ├── EmotionRecognition.jsx
    │   ├── FocusTraining.jsx
    │   ├── MemoryMatch.jsx
    │   ├── Navbar.jsx
    │   └── ResponseChallenge.jsx
    ├── pages/
    │   ├── Dashboard.jsx
    │   ├── Landing.jsx
    │   ├── Login.jsx
    │   ├── Questionnaire.jsx
    │   ├── Reports.jsx
    │   ├── Therapy.jsx
    │   └── Upload.jsx
    ├── services/
    │   └── api.js
    └── utils/
        ├── mindbloomStorage.js
        ├── videoDisplay.js
        └── videoDisplay.test.js
```

---

## Prerequisites

- **Node.js** 20.19+ or 22.12+ and **npm**
- Running **MindBloom FastAPI Backend** (default: `http://127.0.0.1:8000`)

---

## Installation (macOS)

```bash
cd frontend
npm install
```

---

## Environment Configuration

The frontend connects to the FastAPI backend using `VITE_API_BASE_URL` (defined in `src/services/api.js`). If omitted, it defaults to `http://127.0.0.1:8000`.

To override it, create a `.env` file in `frontend/`:

```env
VITE_API_BASE_URL=http://127.0.0.1:8000
```

---

## Running the Development Server

1. Start the MindBloom FastAPI backend on `http://127.0.0.1:8000`.
2. Start the Vite development server:

```bash
cd frontend
npm run dev
```

---

## Building for Production

```bash
cd frontend
npm run build
```

The production bundle is output to `frontend/dist/`.

---

## Testing & Linting

- **Run frontend unit tests:**
  ```bash
  node --test src/utils/videoDisplay.test.js
  ```
- **Run ESLint:**
  ```bash
  npm run lint
  ```

---

## Team / Contributors

MindBloom Academic Project Team (Pravallika Patruni, Ishita Sampat, Aajna Shetty, Neha).
