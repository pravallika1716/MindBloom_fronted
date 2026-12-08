import React from "react";

export default function GameSyncStatus({
  isSyncing,
  backendError,
  completionConfirmed,
  onRetry,
}) {
  if (isSyncing) {
    return (
      <div className="mb-4 px-4 py-2.5 rounded-xl bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 text-xs font-medium text-blue-700 dark:text-blue-300">
        Saving game results to server…
      </div>
    );
  }

  if (backendError) {
    return (
      <div className="mb-4 px-4 py-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-left flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold text-red-700 dark:text-red-300">
            Results not saved
          </p>
          <p className="text-xs text-red-600 dark:text-red-400">
            {backendError}
          </p>
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            disabled={isSyncing}
            className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-bold shrink-0 transition-colors"
          >
            Retry
          </button>
        )}
      </div>
    );
  }

  if (completionConfirmed) {
    return (
      <div className="mb-4 px-4 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
        Results saved to assessment
      </div>
    );
  }

  return null;
}
