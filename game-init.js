// ============================================================
// PART 4: CAMERA, MEDIAPIPE, AUDIO, TRAINING, HOOK WIRING
// game-init.js  (depends on game-ml.js, game-entities.js, game-engine.js)
// ============================================================

// ── Audio ─────────────────────────────────────────────────
let audioCtx = null;

function ensureAudioCtx() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
}

window.playSound = function playSound(type) {
  ensureAudioCtx();
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  const t = audioCtx.currentTime;

  switch (type) {
    case "fist":
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(120, t);
      osc.frequency.exponentialRampToValueAtTime(40, t + 0.3);
      gain.gain.setValueAtTime(0.3, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      break;
    case "point":
      osc.type = "square";
      osc.frequency.setValueAtTime(800, t);
      osc.frequency.exponentialRampToValueAtTime(200, t + 0.1);
      gain.gain.setValueAtTime(0.2, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      break;
    case "palm":
      osc.type = "sine";
      osc.frequency.setValueAtTime(400, t);
      osc.frequency.linearRampToValueAtTime(600, t + 0.2);
      gain.gain.setValueAtTime(0.15, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
      break;
    case "peace":
      osc.type = "triangle";
      osc.frequency.setValueAtTime(600, t);
      osc.frequency.linearRampToValueAtTime(900, t + 0.3);
      gain.gain.setValueAtTime(0.2, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
      break;
    case "shaka":
      osc.type = "sine";
      osc.frequency.setValueAtTime(200, t);
      osc.frequency.linearRampToValueAtTime(80, t + 1.0);
      gain.gain.setValueAtTime(0.25, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
      break;
    case "hit":
      osc.type = "square";
      osc.frequency.setValueAtTime(60, t);
      gain.gain.setValueAtTime(0.4, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      break;
    default:
      osc.type = "sine";
      osc.frequency.setValueAtTime(440, t);
      gain.gain.setValueAtTime(0.1, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
  }
  osc.start(t);
  osc.stop(t + 1.5);
};

// ── Training State ────────────────────────────────────────
const trainingData = { fist: [], palm: [], point: [], peace: [], shaka: [] };
let activeGesture = "fist";
let isRecording = false;
let recordedFrames = 0;
const FRAMES_TO_RECORD = 20;
const knn = new KNNClassifier(15);
window._knnUsed = false;

// ── Gesture Hold Timer ────────────────────────────────────
let gestureHoldStart = null;
let lastStableLabel = "unknown";
const HOLD_MS = 400;

window._lastGestureLabel = "unknown";
window._lastConf = 0;

function handleGestureForGame(stable) {
  window._lastGestureLabel = stable.label;
  window._lastConf = stable.confidence;

  if (stable.label !== lastStableLabel) {
    lastStableLabel = stable.label;
    gestureHoldStart = Date.now();
    return;
  }
  if (stable.label === "unknown") return;
  if (!gestureHoldStart) return;
  const held = Date.now() - gestureHoldStart;
  if (held >= HOLD_MS) {
    if (window.game && window.game.state === "running") {
      window.game.castSpell(stable.label);
    }
    gestureHoldStart = Date.now(); // reset hold so it re-requires another hold
  }
}

// ── MediaPipe Landmark Drawing ────────────────────────────
function drawLandmarksOnCanvas(pipCanvas, landmarks, gestureLabel) {
  if (!pipCanvas) return;
  const pipCtx = pipCanvas.getContext("2d");
  const videoEl = document.getElementById("camera-feed");

  pipCanvas.width = pipCanvas.offsetWidth || pipCanvas.clientWidth || 320;
  pipCanvas.height = pipCanvas.offsetHeight || pipCanvas.clientHeight || 240;

  if (videoEl && videoEl.readyState >= 2) {
    // Mirror the video (selfie mode)
    pipCtx.save();
    pipCtx.scale(-1, 1);
    pipCtx.drawImage(videoEl, -pipCanvas.width, 0, pipCanvas.width, pipCanvas.height);
    pipCtx.restore();
  } else {
    pipCtx.fillStyle = "#111";
    pipCtx.fillRect(0, 0, pipCanvas.width, pipCanvas.height);
  }

  if (!landmarks || !landmarks.length) return;

  const color = (SPELLS[gestureLabel] || {}).color || "#ffffff";
  const W = pipCanvas.width, H = pipCanvas.height;

  // Mirror landmark x coords (camera is mirrored)
  const mlm = landmarks.map(lm => ({ x: 1 - lm.x, y: lm.y, z: lm.z }));

  // Draw connections
  if (window.HAND_CONNECTIONS && typeof drawConnectors === "function") {
    drawConnectors(pipCtx, mlm, HAND_CONNECTIONS, {
      color, lineWidth: 1.5,
      visibilityMin: 0.5
    });
  } else {
    // Fallback: draw simple lines for finger bones
    const bones = [
      [0,1],[1,2],[2,3],[3,4],
      [0,5],[5,6],[6,7],[7,8],
      [0,9],[9,10],[10,11],[11,12],
      [0,13],[13,14],[14,15],[15,16],
      [0,17],[17,18],[18,19],[19,20],
      [5,9],[9,13],[13,17]
    ];
    pipCtx.strokeStyle = color;
    pipCtx.lineWidth = 1.5;
    for (const [a, b] of bones) {
      pipCtx.beginPath();
      pipCtx.moveTo(mlm[a].x * W, mlm[a].y * H);
      pipCtx.lineTo(mlm[b].x * W, mlm[b].y * H);
      pipCtx.stroke();
    }
  }

  // Draw landmarks
  if (typeof drawLandmarks === "function") {
    drawLandmarks(pipCtx, mlm, { color: "#fff", lineWidth: 1, radius: 2 });
  } else {
    pipCtx.fillStyle = "#fff";
    for (const lm of mlm) {
      pipCtx.beginPath();
      pipCtx.arc(lm.x * W, lm.y * H, 3, 0, Math.PI * 2);
      pipCtx.fill();
    }
  }
}

// ── onHandResults ─────────────────────────────────────────
function onHandResults(results) {
  if (!results.multiHandLandmarks || results.multiHandLandmarks.length === 0) return;

  const landmarks = results.multiHandLandmarks[0];
  const features = extractFeatures(landmarks);

  let raw;
  if (knn.isTrained) {
    raw = knn.predict(features);
    window._knnUsed = true;
  } else {
    raw = { label: ruleBasedClassify(landmarks), confidence: 0.75 };
  }

  const stable = getStablePrediction(raw.label, raw.confidence);

  // Confusion logging — always record, both rule-based and KNN modes
  if (raw.label && raw.label !== "unknown" && stable.label && stable.label !== "unknown") {
    logConfusion(raw.label, stable.label);
  }

  // Update training-screen prediction display (top-3 format)
  const displayName = GESTURE_NAMES[stable.label] || stable.label;
  let predText = null;
  if (stable.label && stable.label !== "unknown") {
    const topConf = Math.round(raw.confidence * 100);
    predText = `${displayName.toUpperCase()} (${topConf}%)`;
    if (raw.topK && raw.topK.length > 1) {
      const runners = raw.topK.slice(1, 3)
        .filter(t => t.label !== stable.label)
        .map(t => `${GESTURE_NAMES[t.label] || t.label} ${Math.round(t.confidence * 100)}%`);
      if (runners.length) predText += ` | ${runners.join(" | ")}`;
    }
  }
  window.updatePredictionDisplay(predText, Math.round(stable.confidence * 100));

  // Update pip border color
  window.updatePipBorder((SPELLS[stable.label] || {}).color || "#444444");

  // ML Debug panel
  if (window.updateMLDebug) {
    window.updateMLDebug({
      gesture: stable.label,
      confidence: raw.confidence,
      topK: raw.topK || [],
      features,
      stability: stable.stability,
      k: knn.k,
      samples: knn.samples.length
    });
  }

  // Handle game gestures
  if (window.game && window.game.state === "running") {
    handleGestureForGame(stable);
  }

  // Training recording
  if (isRecording) {
    trainingData[activeGesture].push(features);
    recordedFrames++;
    window.updateTrainingProgress(activeGesture, recordedFrames, FRAMES_TO_RECORD);
    window.showRecordingState(true);
    if (recordedFrames >= FRAMES_TO_RECORD) {
      isRecording = false;
      window.showRecordingState(false);
      // Check if train button should unlock
      const allHaveEnough = Object.values(trainingData).every(a => a.length >= 10);
      window.setTrainButtonEnabled(allHaveEnough);
    }
  }

  // Draw to game pip canvas
  const pipCanvas = document.getElementById("pip-canvas");
  drawLandmarksOnCanvas(pipCanvas, landmarks, stable.label);

  // Draw to training pip canvas
  const trainingPipCanvas = document.getElementById("pip-canvas-training");
  drawLandmarksOnCanvas(trainingPipCanvas, landmarks, stable.label);
}

// ── Camera Setup ──────────────────────────────────────────
async function setupCamera() {
  try {
    const videoEl = document.getElementById("camera-feed");
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: 640, height: 480, facingMode: "user" }
    });
    videoEl.srcObject = stream;
    await new Promise(resolve => { videoEl.onloadedmetadata = resolve; });
    videoEl.play();
    console.log("[Camera] Camera started ✓");
  } catch (err) {
    console.warn("[Camera] Could not access camera:", err.message);
  }
}

// ── MediaPipe Init ────────────────────────────────────────
function initMediaPipe() {
  const videoEl = document.getElementById("camera-feed");
  if (!videoEl || !videoEl.srcObject) {
    console.warn("[MediaPipe] Camera not ready, retrying in 1s...");
    setTimeout(initMediaPipe, 1000);
    return;
  }

  try {
    const hands = new Hands({
      locateFile: f => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${f}`
    });
    hands.setOptions({
      maxNumHands: 1,
      modelComplexity: 1,
      minDetectionConfidence: 0.7,
      minTrackingConfidence: 0.5
    });
    hands.onResults(onHandResults);

    const camera = new Camera(videoEl, {
      onFrame: async () => {
        try { await hands.send({ image: videoEl }); } catch (e) { /* silent */ }
      },
      width: 640,
      height: 480
    });
    camera.start();
    console.log("[MediaPipe] Hands pipeline started ✓");
  } catch (err) {
    console.error("[MediaPipe] Init failed:", err);
  }
}

// ── Screen Tracking ───────────────────────────────────────
let currentScreen = "landing";

// ── Hook Overrides ────────────────────────────────────────
// Store the UI's original switchScreen-based hooks
const _uiGoToTraining = window.hooks.goToTraining.bind(window.hooks);
const _uiGoToGame     = window.hooks.goToGame.bind(window.hooks);
const _uiGoToLanding  = window.hooks.goToLanding.bind(window.hooks);
const _uiGoToGameOver = window.hooks.goToGameOver.bind(window.hooks);

window.hooks.goToLanding = () => {
  ensureAudioCtx();
  currentScreen = "landing";
  _uiGoToLanding();
};

window.hooks.goToTraining = () => {
  ensureAudioCtx();
  currentScreen = "training";
  _uiGoToTraining();
};

window.hooks.goToGame = () => {
  ensureAudioCtx();
  currentScreen = "game";
  _uiGoToGame();
  if (!window.game || window.game.state !== "running") {
    window.game.start();
  }
};

window.hooks.goToGameOver = () => {
  currentScreen = "gameover";
  _uiGoToGameOver();
};

window.hooks.startRecording = () => {
  isRecording = true;
  recordedFrames = 0;
  window.showRecordingState(true);
};

const _uiSetActiveGesture = window.hooks.setActiveGesture.bind(window.hooks);
window.hooks.setActiveGesture = (key) => {
  activeGesture = key;
  _uiSetActiveGesture(key);
};

window.hooks.trainModel = () => {
  window.setTrainButtonEnabled(false);

  // Animate a fake progress bar if there's a train-status element
  const statusEl = document.getElementById("train-status");
  if (statusEl) {
    statusEl.style.color = "#ffd700";
    let pct = 0;
    const interval = setInterval(() => {
      pct += 5;
      statusEl.innerText = `Training... ${pct}%`;
      if (pct >= 100) clearInterval(interval);
    }, 75);
  }

  setTimeout(() => {
    Object.entries(trainingData).forEach(([label, samples]) => {
      samples.forEach(features => knn.addSample(features, label));
    });
    const total = Object.values(trainingData).reduce((s, a) => s + a.length, 0);
    window.showTrainingComplete(total);
    window._knnUsed = true;
    // Auto navigate to game after 2s
    setTimeout(() => window.hooks.goToGame(), 2000);
  }, 1500);
};

window.hooks.playAgain = () => {
  ensureAudioCtx();
  currentScreen = "game";
  _uiGoToGame();
  window.game.start();
};

window.hooks.debugCastSpell = (key) => {
  // Map debug button names to gesture keys
  const map = { fireball: "fist", lightning: "point", shield: "palm", frost: "peace", vortex: "shaka" };
  const gesture = map[key] || key;
  if (window.game && window.game.state === "running") {
    window.game.castSpell(gesture);
  }
};

// drawTrainingPip is handled by drawLandmarksOnCanvas in onHandResults
window.hooks.drawTrainingPip = (_canvas) => { /* handled in onHandResults */ };

// renderFrame stub — the game engine handles its own rAF loop
window.hooks.renderFrame = (_ctx, _canvas) => { /* game engine self-renders */ };

// ── Main Init ─────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", async () => {
  // Create game instance
  const canvas = document.getElementById("gameCanvas");
  window.game = new Game(canvas);

  // Camera
  await setupCamera();

  // MediaPipe (slight delay so CDN scripts finish)
  setTimeout(() => initMediaPipe(), 800);

  // Debug spell buttons
  if (window.location.search.includes("debug=true")) {
    const dbg = document.getElementById("debug-spells");
    if (dbg) dbg.style.display = "flex";
  }

  console.log("[Init] ARCANE DUEL fully initialised ✓");
});
