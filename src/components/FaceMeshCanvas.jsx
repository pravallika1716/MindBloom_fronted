import React, { useEffect, useRef } from "react";
import { FaceLandmarker, FilesetResolver, DrawingUtils } from "@mediapipe/tasks-vision";

let sharedLandmarkerPromise = null;

async function getFaceLandmarker() {
  if (!sharedLandmarkerPromise) {
    sharedLandmarkerPromise = (async () => {
      const vision = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm"
      );
      return FaceLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath:
            "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
          delegate: "GPU",
        },
        runningMode: "VIDEO",
        numFaces: 1,
      });
    })();
  }
  return sharedLandmarkerPromise;
}

/**
 * Real-time MediaPipe FaceLandmarker overlay canvas.
 * Tracks 478 facial landmarks directly from the video stream so the mesh
 * moves immediately with the person's face.
 */
export default function FaceMeshCanvas({ videoRef, enabled = true, active = true }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (!enabled || !active) {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext("2d");
        ctx?.clearRect(0, 0, canvas.width, canvas.height);
      }
      return;
    }

    let cancelled = false;
    let rafId = null;
    let lastVideoTime = -1;

    getFaceLandmarker()
      .then((landmarker) => {
        if (cancelled) return;

        const renderLoop = () => {
          if (cancelled) return;
          const video = videoRef?.current;
          const canvas = canvasRef.current;

          if (video && canvas && video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
            const rect = canvas.getBoundingClientRect();
            const targetW = Math.round(rect.width) || video.videoWidth;
            const targetH = Math.round(rect.height) || video.videoHeight;
            if (canvas.width !== targetW || canvas.height !== targetH) {
              canvas.width = targetW;
              canvas.height = targetH;
            }

            if (video.currentTime !== lastVideoTime) {
              lastVideoTime = video.currentTime;
              const results = landmarker.detectForVideo(video, performance.now());
              const ctx = canvas.getContext("2d");
              if (ctx) {
                ctx.clearRect(0, 0, canvas.width, canvas.height);
                if (results.faceLandmarks && results.faceLandmarks.length > 0) {
                  const drawingUtils = new DrawingUtils(ctx);
                  for (const landmarks of results.faceLandmarks) {
                    drawingUtils.drawConnectors(
                      landmarks,
                      FaceLandmarker.FACE_LANDMARKS_TESSELATION,
                      { color: "rgba(56, 189, 248, 0.35)", lineWidth: 0.7 }
                    );
                    drawingUtils.drawConnectors(
                      landmarks,
                      FaceLandmarker.FACE_LANDMARKS_RIGHT_EYE,
                      { color: "rgba(167, 139, 250, 0.85)", lineWidth: 1.2 }
                    );
                    drawingUtils.drawConnectors(
                      landmarks,
                      FaceLandmarker.FACE_LANDMARKS_LEFT_EYE,
                      { color: "rgba(167, 139, 250, 0.85)", lineWidth: 1.2 }
                    );
                    drawingUtils.drawConnectors(
                      landmarks,
                      FaceLandmarker.FACE_LANDMARKS_FACE_OVAL,
                      { color: "rgba(125, 211, 252, 0.7)", lineWidth: 1.2 }
                    );
                    drawingUtils.drawConnectors(
                      landmarks,
                      FaceLandmarker.FACE_LANDMARKS_IRISES,
                      { color: "rgba(52, 211, 153, 0.9)", lineWidth: 1.2 }
                    );
                  }
                }
              }
            }
          }

          rafId = requestAnimationFrame(renderLoop);
        };

        rafId = requestAnimationFrame(renderLoop);
      })
      .catch(() => {
        // Silently ignore if WebGL/WASM initialization fails
      });

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [videoRef, enabled, active]);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 w-full h-full"
    />
  );
}
