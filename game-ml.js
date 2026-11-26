// ============================================================
// PART 1: SPELL DEFINITIONS + ML LAYER
// game-ml.js
// ============================================================

// ── Spell Definitions ───────────────────────────────────────
const SPELLS = {
  fist: {
    name: "Fireball", emoji: "🔥", color: "#ff6b35",
    manaCost: 25, cooldown: 800, damage: 40,
    speed: 4, radius: 18, aoe: 80, piercing: false
  },
  palm: {
    name: "Shield", emoji: "🛡", color: "#4cc9f0",
    manaCost: 30, cooldown: 3000, damage: 0,
    duration: 4000, blocksProjectiles: true
  },
  point: {
    name: "Lightning", emoji: "⚡", color: "#7df9ff",
    manaCost: 20, cooldown: 400, damage: 25,
    speed: 16, radius: 5, piercing: true
  },
  peace: {
    name: "Frost Nova", emoji: "❄", color: "#caf0f8",
    manaCost: 35, cooldown: 2500, damage: 15,
    aoe: 120, freezeDuration: 2000
  },
  shaka: {
    name: "Vortex", emoji: "🌀", color: "#c77dff",
    manaCost: 40, cooldown: 4000, damage: 10,
    pullRadius: 200, pullDuration: 1500
  }
};

// Friendly display names keyed by gesture key
const GESTURE_KEYS = ["fist", "palm", "point", "peace", "shaka"];
const GESTURE_NAMES = { fist:"Fist", palm:"Palm", point:"Point", peace:"Peace", shaka:"Shaka" };

// ── Confidence Rejection Threshold ──────────────────────────
// Predictions below this value are classified as UNKNOWN.
// This implements a formal rejection class for ambiguous inputs.
const CONFIDENCE_THRESHOLD = 0.60;

// ── Feature Extraction ──────────────────────────────────────
function extractFeatures(landmarks) {
  const features = [];
  const fingerTips = [4, 8, 12, 16, 20];
  const fingerPIPs = [3, 6, 10, 14, 18];
  const fingerMCPs = [2, 5, 9, 13, 17];

  // Group 1: finger extension (5 values)
  for (let i = 0; i < 5; i++) {
    const tip = landmarks[fingerTips[i]];
    const pip = landmarks[fingerPIPs[i]];
    const mcp = landmarks[fingerMCPs[i]];
    features.push((tip.y < pip.y && tip.y < mcp.y) ? 1 : 0);
  }

  // Group 2: tip-to-wrist distances (5 values)
  const wrist = landmarks[0];
  for (let i = 0; i < 5; i++) {
    const tip = landmarks[fingerTips[i]];
    features.push(Math.sqrt((tip.x - wrist.x) ** 2 + (tip.y - wrist.y) ** 2));
  }

  // Group 3: adjacent tip distances (4 values)
  for (let i = 0; i < 4; i++) {
    const a = landmarks[fingerTips[i]], b = landmarks[fingerTips[i + 1]];
    features.push(Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2));
  }

  // Group 4: palm orientation angle (1 value)
  const mid = landmarks[9];
  features.push(Math.atan2(mid.y - wrist.y, mid.x - wrist.x));

  // Group 5: thumb-index spread (1 value)
  const thumb = landmarks[4], index = landmarks[8];
  features.push(Math.sqrt((thumb.x - index.x) ** 2 + (thumb.y - index.y) ** 2));

  // Group 6: thumb-pinky distance (1 value)
  const pinky = landmarks[20];
  features.push(Math.sqrt((thumb.x - pinky.x) ** 2 + (thumb.y - pinky.y) ** 2));

  // Group 7: index finger angle (1 value)
  const indexTip = landmarks[8], indexMCP = landmarks[5];
  features.push(Math.atan2(indexTip.y - indexMCP.y, indexTip.x - indexMCP.x));

  return features; // 18 total
}

// ── KNN Classifier (from scratch) ──────────────────────────
class KNNClassifier {
  constructor(k = 3) {
    this.k = k;
    this.samples = [];
  }

  addSample(features, label) {
    this.samples.push({ features, label });
  }

  euclideanDistance(a, b) {
    return Math.sqrt(a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0));
  }

  predict(features) {
    if (!this.samples.length) return { label: null, confidence: 0, topK: [] };

    // Compute distances, take nearest k
    const distances = this.samples
      .map(s => ({ label: s.label, distance: this.euclideanDistance(features, s.features) }))
      .sort((a, b) => a.distance - b.distance)
      .slice(0, this.k);

    // Inverse-distance weighting (softened to prevent 100% domination)
    const rawWeights = distances.map(d => ({
      label: d.label,
      weight: 1 / (d.distance + 0.1)
    }));
    const totalWeight = rawWeights.reduce((s, w) => s + w.weight, 0);

    // Accumulate normalized weights per label
    const labelWeights = {};
    rawWeights.forEach(({ label, weight }) => {
      labelWeights[label] = (labelWeights[label] || 0) + weight / totalWeight;
    });

    // topK sorted descending
    const topK = Object.entries(labelWeights)
      .map(([label, confidence]) => ({ label, confidence }))
      .sort((a, b) => b.confidence - a.confidence);

    return { label: topK[0].label, confidence: topK[0].confidence, topK };
  }

  get isTrained() { return this.samples.length > 0; }
}

// ── Rule-Based Fallback Classifier ──────────────────────────
function ruleBasedClassify(landmarks) {
  const tips = [4, 8, 12, 16, 20];
  const pips = [3, 6, 10, 14, 18];
  const mcps = [2, 5, 9, 13, 17];
  const ext = [];
  ext.push(landmarks[4].x < landmarks[3].x ? 1 : 0); // thumb
  for (let i = 1; i < 5; i++) {
    const tip = landmarks[tips[i]];
    const pip = landmarks[pips[i]];
    const mcp = landmarks[mcps[i]];
    ext.push((tip.y < pip.y && tip.y < mcp.y) ? 1 : 0);
  }
  const [thumb, index, middle, ring, pinky] = ext;

  // Peace needs a V shape between index and middle
  const distIM = Math.sqrt((landmarks[8].x - landmarks[12].x)**2 + (landmarks[8].y - landmarks[12].y)**2);
  const isVShape = distIM > 0.04;

  if (!index && middle && !ring && !pinky) return "unknown"; // Explicitly ignore middle finger
  if (ext.slice(1).every(e => e === 0) && !thumb) return "fist";
  if (ext.slice(1).every(e => e === 1))           return "palm";
  if (index && !middle && !ring && !pinky)         return "point";
  if (index && middle && !ring && !pinky && isVShape) return "peace";
  if (thumb && !index && !middle && !ring && pinky) return "shaka";
  return "unknown";
}

// ── Rolling Window Stabilizer ────────────────────────────────
const predictionWindow = [];
const WINDOW_SIZE = 12;
const STABILITY_THRESHOLD = 0.65;

function getStablePrediction(currentLabel, currentConfidence) {
  predictionWindow.push(currentLabel);
  if (predictionWindow.length > WINDOW_SIZE) predictionWindow.shift();
  const votes = {};
  predictionWindow.forEach(p => votes[p] = (votes[p] || 0) + 1);
  const top = Object.entries(votes).sort((a, b) => b[1] - a[1])[0];
  const stability = top[1] / predictionWindow.length;

  // Formal rejection class: if confidence is below threshold, output UNKNOWN
  // This performs temporal smoothing over a sliding window to reduce noise in predictions.
  const belowThreshold = currentConfidence < CONFIDENCE_THRESHOLD;
  return {
    label: (stability >= STABILITY_THRESHOLD && !belowThreshold) ? top[0] : "unknown",
    confidence: currentConfidence,
    stability,
    rejected: belowThreshold
  };
}

// ── Confusion Log ────────────────────────────────────────────
const confusionLog = {};
GESTURE_KEYS.forEach(a => {
  confusionLog[a] = {};
  GESTURE_KEYS.forEach(b => confusionLog[a][b] = 0);
});

function logConfusion(predicted, stable) {
  if (predicted && stable && confusionLog[predicted] && confusionLog[predicted][stable] !== undefined)
    confusionLog[predicted][stable]++;
}

// Build confusion matrix as 5x5 array for UI rendering
function buildConfusionMatrix() {
  return GESTURE_KEYS.map(a => GESTURE_KEYS.map(b => confusionLog[a][b] || 0));
}

// ── ML Evaluation Metrics ─────────────────────────────────────
// Computes Accuracy, Precision, Recall, F1 per class and macro-averaged
// from the confusion matrix. Used on the Game Over screen for academic display.
function buildMetrics(matrix) {
  const n = matrix.length; // number of classes
  let totalCorrect = 0, grandTotal = 0;
  const perClass = [];

  for (let i = 0; i < n; i++) {
    const tp = matrix[i][i];
    let rowSum = 0, colSum = 0;
    for (let j = 0; j < n; j++) {
      rowSum += matrix[i][j]; // actual positives (support)
      colSum += matrix[j][i]; // predicted positives
    }
    totalCorrect += tp;
    grandTotal   += rowSum;

    const precision = colSum  > 0 ? tp / colSum  : 0;
    const recall    = rowSum  > 0 ? tp / rowSum   : 0;
    const f1        = (precision + recall) > 0 ? 2 * precision * recall / (precision + recall) : 0;
    perClass.push({ key: GESTURE_KEYS[i], precision, recall, f1, support: rowSum });
  }

  const accuracy  = grandTotal > 0 ? totalCorrect / grandTotal : 0;
  const macroP    = perClass.reduce((s, c) => s + c.precision, 0) / n;
  const macroR    = perClass.reduce((s, c) => s + c.recall,    0) / n;
  const macroF1   = perClass.reduce((s, c) => s + c.f1,        0) / n;

  // Find the weakest gesture (lowest recall)
  const weakest = [...perClass].sort((a, b) => a.recall - b.recall)[0];

  return { accuracy, precision: macroP, recall: macroR, f1: macroF1, perClass, weakest, total: grandTotal };
}

console.log("[ML] game-ml.js loaded ✓");
