const canvas = document.getElementById("draw-canvas");
const ctx = canvas.getContext("2d");

const predictBtn = document.getElementById("predict-btn");
const clearBtn = document.getElementById("clear-btn");
const exploreBtn = document.getElementById("explore-btn");

const predictedNumberEl = document.getElementById("predicted-number");
const confidenceTextEl = document.getElementById("confidence-text");
const confidenceFillEl = document.getElementById("confidence-fill");

const badgeRowEl = document.getElementById("badge-row");

const analysisListEl = document.getElementById("analysis-list");
const factorVisualEl = document.getElementById("factor-visual");
const factorCaptionEl = document.getElementById("factor-caption");

const personalityTextEl = document.getElementById("personality-text");
const puzzleListEl = document.getElementById("puzzle-list");

const explorePanelEl = document.getElementById("explore-panel");

const statusTextEl = document.getElementById("status-text");
const statusDotEl = document.getElementById("status-dot");

const tooltipEl = document.getElementById("tooltip");

// store last analysis for tooltips
let currentAnalysis = null;

// ----- Drawing setup -----
let drawing = false;
let lastX = 0;
let lastY = 0;

// Set initial canvas background to dark navy
function resetCanvasBackground() {
    ctx.fillStyle = "#020617";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
}
resetCanvasBackground();

// Thinner brush so more digits fit
ctx.lineWidth = 7;
ctx.lineCap = "round";
ctx.lineJoin = "round";
ctx.strokeStyle = "#00ffcc";

// Map mouse/touch coordinates to canvas coordinates (handles CSS scaling)
function getCanvasCoords(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
        x: (clientX - rect.left) * scaleX,
        y: (clientY - rect.top) * scaleY
    };
}

canvas.addEventListener("mousedown", (e) => {
    drawing = true;
    const { x, y } = getCanvasCoords(e.clientX, e.clientY);
    lastX = x;
    lastY = y;
});

canvas.addEventListener("mousemove", (e) => {
    if (!drawing) return;
    const { x, y } = getCanvasCoords(e.clientX, e.clientY);
    ctx.beginPath();
    ctx.moveTo(lastX, lastY);
    ctx.lineTo(x, y);
    ctx.stroke();
    lastX = x;
    lastY = y;
});

canvas.addEventListener("mouseup", () => drawing = false);
canvas.addEventListener("mouseout", () => drawing = false);

// Touch support
canvas.addEventListener("touchstart", (e) => {
    e.preventDefault();
    drawing = true;
    const touch = e.touches[0];
    const { x, y } = getCanvasCoords(touch.clientX, touch.clientY);
    lastX = x;
    lastY = y;
});

canvas.addEventListener("touchmove", (e) => {
    e.preventDefault();
    if (!drawing) return;
    const touch = e.touches[0];
    const { x, y } = getCanvasCoords(touch.clientX, touch.clientY);
    ctx.beginPath();
    ctx.moveTo(lastX, lastY);
    ctx.lineTo(x, y);
    ctx.stroke();
    lastX = x;
    lastY = y;
});

canvas.addEventListener("touchend", (e) => {
    e.preventDefault();
    drawing = false;
});

// ----- UI helpers -----

function setStatus(text, type) {
    statusTextEl.textContent = text;

    statusDotEl.classList.remove("loading", "error");
    if (type === "loading") {
        statusDotEl.classList.add("loading");
    } else if (type === "error") {
        statusDotEl.classList.add("error");
    }
}

function clearAnalysisUI() {
    currentAnalysis = null;
    analysisListEl.innerHTML = "";
    const li = document.createElement("li");
    li.textContent = "Draw a number to see its properties.";
    analysisListEl.appendChild(li);
    updateBadges(null);
    updateFactorVisual(null);
}

function clearExploreUI() {
    personalityTextEl.textContent =
        "Draw a number and predict it to generate a personality description here.";
    puzzleListEl.innerHTML = "";
    const li = document.createElement("li");
    li.textContent = "Number-based puzzles will be generated here.";
    puzzleListEl.appendChild(li);
}

// ----- Button Handlers -----

clearBtn.addEventListener("click", () => {
    resetCanvasBackground();
    stopAnimation(); // Stop the pulse loop
    predictedNumberEl.textContent = "–";
    confidenceTextEl.textContent = "Confidence: –";
    confidenceFillEl.style.width = "0%";
    clearAnalysisUI();
    clearExploreUI();
    setStatus("Ready for input", "ok");
    hideTooltip();
});

// ----- CNN Animation (Refined) -----
const overlayCanvas = document.getElementById("overlay-canvas");
const overlayCtx = overlayCanvas.getContext("2d");

let animationId = null; // To stop the loop
let isScanning = false;

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

// Helper: Apply a convolution kernel to image data
function applyKernel(ctx, width, height, kernel) {
    const imgData = ctx.getImageData(0, 0, width, height);
    const pixels = imgData.data;
    const output = ctx.createImageData(width, height);
    const outPixels = output.data;
    const side = Math.round(Math.sqrt(kernel.length));
    const halfSide = Math.floor(side / 2);

    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            let r = 0, g = 0, b = 0;
            for (let ky = 0; ky < side; ky++) {
                for (let kx = 0; kx < side; kx++) {
                    const scy = y + ky - halfSide;
                    const scx = x + kx - halfSide;
                    if (scy >= 0 && scy < height && scx >= 0 && scx < width) {
                        const srcOff = (scy * width + scx) * 4;
                        const wt = kernel[ky * side + kx];
                        r += pixels[srcOff] * wt;
                        g += pixels[srcOff + 1] * wt;
                        b += pixels[srcOff + 2] * wt;
                    }
                }
            }
            const dstOff = (y * width + x) * 4;
            outPixels[dstOff] = r;
            outPixels[dstOff + 1] = g;
            outPixels[dstOff + 2] = b;
            outPixels[dstOff + 3] = 255; // Alpha
        }
    }
    ctx.putImageData(output, 0, 0);
}

// 1. Convolution Flashes (Real Pixel Transformations)
async function animateConvolution() {
    const w = overlayCanvas.width;   // 100
    const h = overlayCanvas.height;  // 100

    // Draw scaled down version of main canvas
    overlayCtx.drawImage(canvas, 0, 0, canvas.width, canvas.height, 0, 0, w, h);

    // Define Kernels
    const kernels = [
        { name: "Edge Detection", kernel: [-1, -1, -1, -1, 8, -1, -1, -1, -1], color: "#00ffff" }, // Cyan
        { name: "Sharpen", kernel: [0, -1, 0, -1, 5, -1, 0, -1, 0], color: "#ff00ff" },            // Magenta
        { name: "Box Blur", kernel: [1 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 9], color: "#ffff00" } // Yellow
    ];

    // Flash each filter
    for (let k of kernels) {
        if (!isScanning) break;

        // Apply Kernel
        applyKernel(overlayCtx, w, h, k.kernel);

        // Tint it
        overlayCtx.globalCompositeOperation = "source-atop";
        overlayCtx.fillStyle = k.color;
        overlayCtx.globalAlpha = 0.3;
        overlayCtx.fillRect(0, 0, w, h);
        overlayCtx.globalAlpha = 1.0;
        overlayCtx.globalCompositeOperation = "source-over";

        await sleep(200);

        // Reset for next (optional, or let them stack? Let's stack for "deep" learning effect)
        // Actually, stacking might make it messy. Let's reset to original then apply next.
        if (k !== kernels[kernels.length - 1]) {
            overlayCtx.drawImage(canvas, 0, 0, canvas.width, canvas.height, 0, 0, w, h);
        }
    }
}

// 2. The Scan: Smooth vertical sweep (Mini-Map)
async function animateScan() {
    const w = overlayCanvas.width;
    const h = overlayCanvas.height;

    // We DO NOT clear rect here, so we scan OVER the transformed image

    // Grid settings (smaller for mini-map)
    const gridSize = 10;

    overlayCtx.strokeStyle = "rgba(0, 255, 204, 0.4)"; // Brighter grid
    overlayCtx.lineWidth = 1;
    overlayCtx.shadowBlur = 0;

    // Scan line settings
    const scanHeight = 4;

    for (let y = 0; y < h; y += 2) {
        if (!isScanning) break;

        // Redraw the transformed image background each frame? 
        // No, that's expensive. Instead, we use a trick:
        // We only draw the scan line and grid ON TOP.
        // But to avoid trails, we need to restore the background.
        // Let's simplify: The scan line is additive.

        // Actually, to keep it clean, let's just draw the scan line.
        // The grid will be drawn by the Wave Loop next.

        overlayCtx.save();
        overlayCtx.shadowBlur = 10;
        overlayCtx.shadowColor = "#00ffcc";
        overlayCtx.fillStyle = "rgba(0, 255, 204, 0.5)";
        overlayCtx.fillRect(0, y, w, scanHeight);
        overlayCtx.restore();

        // Fade out trails slightly? No, let's just let it sweep.
        // To clear the previous scan line without clearing the background image,
        // we would need layers. Since we don't have layers, we'll accept a "buildup"
        // or just skip the scan line clearing and move to the grid loop quickly.
        // BETTER APPROACH: Just flash the grid row by row.

        await sleep(10);
    }
    // Clear trails before loop?
    // Let's just move to the loop which redraws everything.
}

// 3. The Wave: 3D Grid Loop (Mini-Map)
function startWaveLoop() {
    stopAnimation(); // Ensure no double loops
    isScanning = true; // Keep flag active for loop

    const w = overlayCanvas.width;
    const h = overlayCanvas.height;
    const gridSize = 10; // Smaller grid
    const cols = Math.ceil(w / gridSize);
    const rows = Math.ceil(h / gridSize);

    // Capture the "Transformed State" to use as background
    // This is the state left by animateConvolution
    const backgroundCanvas = document.createElement("canvas");
    backgroundCanvas.width = w;
    backgroundCanvas.height = h;
    const bgCtx = backgroundCanvas.getContext("2d");
    bgCtx.drawImage(overlayCanvas, 0, 0);

    let startTime = Date.now();

    function frame() {
        if (!isScanning) return;

        const now = Date.now();
        const elapsed = (now - startTime) / 1000;

        overlayCtx.clearRect(0, 0, w, h);

        // 1. Draw the persistent transformed image background
        overlayCtx.globalAlpha = 0.8; // Slightly dim it
        overlayCtx.drawImage(backgroundCanvas, 0, 0);
        overlayCtx.globalAlpha = 1.0;

        overlayCtx.lineWidth = 1;

        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                const x = c * gridSize;
                const y = r * gridSize;

                // Wave math: Diagonal wave from Bottom-Right
                // User asked for "grid in bottom right corner"
                // Let's make the wave flow from Top-Left to Bottom-Right to match reading direction?
                // Or Bottom-Right to Top-Left?
                // Let's stick to the diagonal flow.

                const phase = (c + r) * 0.3;
                const val = Math.sin(elapsed * 3 + phase);

                const alpha = 0.2 + 0.3 * (0.5 + 0.5 * val);
                const scale = 1.0 + 0.1 * val;

                overlayCtx.save();
                const cx = x + gridSize / 2;
                const cy = y + gridSize / 2;

                overlayCtx.translate(cx, cy);
                overlayCtx.scale(scale, scale);

                overlayCtx.strokeStyle = `rgba(0, 255, 204, ${alpha})`;
                overlayCtx.strokeRect(-gridSize / 2, -gridSize / 2, gridSize, gridSize);

                overlayCtx.restore();
            }
        }

        animationId = requestAnimationFrame(frame);
    }

    frame();
}

function stopAnimation() {
    isScanning = false;
    if (animationId) {
        cancelAnimationFrame(animationId);
        animationId = null;
    }
    overlayCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
}

// ----- Button Handlers -----

clearBtn.addEventListener("click", () => {
    resetCanvasBackground();
    // Clear results
    predictedNumberEl.textContent = "--";
    confidenceTextEl.textContent = "";
    confidenceFillEl.style.width = "0%";
    clearAnalysisUI();
    clearExploreUI();
    setStatus("Ready for input", "ok");
    hideTooltip();

    // Restart the idle wave loop (resets background to empty/black)
    startWaveLoop();
});

// Helper: Invert Colors (Neon on Dark -> Black on White) for Prediction
function getInvertedCanvasDataURL(sourceCanvas) {
    const w = sourceCanvas.width;
    const h = sourceCanvas.height;

    // Create a temp canvas to process pixel data
    const tempCanvas = document.createElement("canvas");
    tempCanvas.width = w;
    tempCanvas.height = h;
    const tCtx = tempCanvas.getContext("2d");

    // Draw original image
    tCtx.drawImage(sourceCanvas, 0, 0);

    // Get pixel data
    const imgData = tCtx.getImageData(0, 0, w, h);
    const data = imgData.data;

    // Loop through pixels
    for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];

        // Logic: 
        // Background is Dark (#020617) -> r=2, g=6, b=23
        // Ink is Neon (#00ffcc) -> r=0, g=255, b=204

        // If it's "bright" (ink), make it BLACK (0,0,0)
        // If it's "dark" (background), make it WHITE (255,255,255)

        if (g > 50 || b > 50) {
            // Ink -> Black
            data[i] = 0;
            data[i + 1] = 0;
            data[i + 2] = 0;
        } else {
            // Background -> White
            data[i] = 255;
            data[i + 1] = 255;
            data[i + 2] = 255;
        }
        // Alpha stays 255
        data[i + 3] = 255;
    }

    tCtx.putImageData(imgData, 0, 0);
    return tempCanvas.toDataURL("image/png");
}

predictBtn.addEventListener("click", async () => {
    if (predictBtn.disabled) return;

    // Capture INVERTED image for the model
    const dataUrl = getInvertedCanvasDataURL(canvas);

    // Disable button
    predictBtn.disabled = true;
    predictBtn.style.opacity = "0.7";
    predictBtn.style.cursor = "not-allowed";

    setStatus("Processing...", "loading");
    hideTooltip();

    try {
        // Stop any existing idle wave
        stopAnimation();

        // Start sequence
        isScanning = true;

        // 1. Convolution Flashes
        await animateConvolution();

        // 2. Scan
        await animateScan();

        // 3. Wave Loop
        startWaveLoop();

        setStatus("Sending to model…", "loading");

        const response = await fetch("/predict", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ image: dataUrl })
        });

        if (!response.ok) {
            throw new Error("Network response was not ok");
        }

        const result = await response.json();
        updateUIWithPrediction(result);
        setStatus("Prediction ready", "ok");
    } catch (err) {
        console.error(err);
        setStatus("Error contacting model", "error");
    } finally {
        // Re-enable button
        predictBtn.disabled = false;
        predictBtn.style.opacity = "1";
        predictBtn.style.cursor = "pointer";
    }
});

// Explore button toggles panel visibility
exploreBtn.addEventListener("click", () => {
    if (explorePanelEl.style.display === "none" || explorePanelEl.style.display === "") {
        explorePanelEl.style.display = "block";
    } else {
        explorePanelEl.style.display = "none";
    }
});

// ----- Tooltip helpers -----

function showTooltip(text, x, y) {
    if (!text) return;
    tooltipEl.textContent = text;
    tooltipEl.style.left = (x + 18) + "px";
    tooltipEl.style.top = (y - 40) + "px";
    tooltipEl.style.display = "block";
}

function hideTooltip() {
    tooltipEl.style.display = "none";
}

// Compute divisors list (for tooltip)
function getDivisors(n) {
    if (!Number.isInteger(n) || n === 0) return [];
    const absN = Math.abs(n);
    const small = [];
    const large = [];
    for (let i = 1; i * i <= absN; i++) {
        if (absN % i === 0) {
            small.push(i);
            if (i !== absN / i) {
                large.push(absN / i);
            }
        }
    }
    return small.concat(large.reverse());
}

// Build tooltip content based on term type and current analysis
function buildTooltipText(type) {
    const a = currentAnalysis;
    if (!a) return "";

    const n = a.value;
    const digitsStr = Math.abs(n).toString().split("").join(" + ");

    if (type === "sum-of-digits") {
        return `Add all digits of ${n}.\nExample: ${digitsStr} = ${a.sum_of_digits}.`;
    }

    if (type === "digital-root") {
        let temp = Math.abs(n);
        const parts = [];
        while (temp >= 10 && parts.length < 2) {
            const arr = temp.toString().split("").map(d => parseInt(d, 10));
            const stepStr = arr.join(" + ");
            const sumVal = arr.reduce((acc, v) => acc + v, 0);
            parts.push(`${stepStr} = ${sumVal}`);
            temp = sumVal;
        }
        const stepsText = parts.length ? parts.join(" → ") : `${n} is already one digit.`;
        return `Keep summing digits until one digit.\n${stepsText}\nDigital root = ${a.digital_root}.`;
    }

    if (type === "prime-factors") {
        if (!a.prime_factors || a.prime_factors.length === 0) {
            return `Prime factorization splits ${n} into prime building blocks.\n` +
                `Here we don't have non-trivial prime factors (like for 0 or 1).`;
        }
        const pf = a.prime_factors;
        return `Prime factorization writes ${n} as a product of primes.\nExample: ${pf.join(" × ")}.`;
    }

    if (type === "prime-factors-none") {
        return `Non-trivial prime factors are primes > 1.\nNumbers like 0 and 1 don't have them.`;
    }

    if (type === "divisors-list") {
        const divisors = getDivisors(n);
        if (!divisors.length) {
            return `Divisors are numbers that divide ${n} exactly.\nNo standard list for this value.`;
        }
        return `All positive divisors of ${n}:\n` + divisors.join(", ");
    }

    return "";
}

// Event delegation for tooltip on analysis terms
analysisListEl.addEventListener("mousemove", (e) => {
    const target = e.target;
    if (target.classList.contains("term")) {
        const type = target.dataset.tooltipType;
        const text = buildTooltipText(type);
        showTooltip(text, e.clientX, e.clientY);
    } else {
        hideTooltip();
    }
});

// Start the idle wave animation on load
startWaveLoop();

analysisListEl.addEventListener("mouseleave", () => {
    hideTooltip();
});

// ----- Badge & factor visual helpers -----

function updateBadges(analysis) {
    badgeRowEl.innerHTML = "";
    if (!analysis) return;

    const n = analysis.value;

    // PRIME
    if (analysis.is_prime) {
        const chip = document.createElement("div");
        chip.className = "badge-chip badge-prime";
        chip.textContent = "Prime";
        badgeRowEl.appendChild(chip);
    }

    // COMPOSITE
    if (analysis.is_composite) {
        const chip = document.createElement("div");
        chip.className = "badge-chip badge-composite";
        chip.textContent = "Composite";
        badgeRowEl.appendChild(chip);
    }

    // SQUARE
    if (analysis.is_square) {
        const chip = document.createElement("div");
        chip.className = "badge-chip badge-square";
        chip.textContent = "Square";
        badgeRowEl.appendChild(chip);
    }

    // CUBE
    if (analysis.is_cube) {
        const chip = document.createElement("div");
        chip.className = "badge-chip badge-cube";
        chip.textContent = "Cube";
        badgeRowEl.appendChild(chip);
    }

    // FIBONACCI
    if (analysis.is_fibonacci) {
        const chip = document.createElement("div");
        chip.className = "badge-chip badge-fibonacci";
        chip.textContent = "Fibonacci";
        badgeRowEl.appendChild(chip);
    }

    // ARMSTRONG
    if (analysis.is_armstrong) {
        const chip = document.createElement("div");
        chip.className = "badge-chip badge-armstrong";
        chip.textContent = "Armstrong";
        badgeRowEl.appendChild(chip);
    }

    // ZERO
    if (analysis.is_zero) {
        const chip = document.createElement("div");
        chip.className = "badge-chip badge-zero";
        chip.textContent = "Zero";
        badgeRowEl.appendChild(chip);
    }

    // SPECIAL (1)
    else if (!analysis.is_prime && !analysis.is_composite && !analysis.is_zero) {
        const chip = document.createElement("div");
        chip.className = "badge-chip badge-special";
        chip.textContent = "Special (1)";
        badgeRowEl.appendChild(chip);
    }

    // EVEN / ODD
    if (!analysis.is_zero) {
        const chip = document.createElement("div");
        chip.className = "badge-chip " + (n % 2 === 0 ? "badge-even" : "badge-odd");
        chip.textContent = (n % 2 === 0) ? "Even" : "Odd";
        badgeRowEl.appendChild(chip);
    }
}

function updateFactorVisual(analysis) {
    factorVisualEl.innerHTML = "";
    factorCaptionEl.textContent = "–";

    if (!analysis) return;

    const numFactors = analysis.num_factors;
    const capped = Math.min(numFactors, 12); // max 12 dots shown

    // classify density
    let densityClass = "active-low";
    let label = "Low divisor count";

    if (numFactors >= 9) {
        densityClass = "active-high";
        label = "High divisor count";
    } else if (numFactors >= 5) {
        densityClass = "active-medium";
        label = "Moderate divisor count";
    }

    for (let i = 0; i < 12; i++) {
        const dot = document.createElement("div");
        dot.classList.add("factor-dot");
        if (i < capped) {
            dot.classList.add(densityClass);
        }
        factorVisualEl.appendChild(dot);
    }

    factorCaptionEl.textContent = `${numFactors} divisors → ${label}`;
}

// ----- Main UI update -----
function updateUIWithPrediction(result) {
    const {
        digits,
        number,
        per_digit_confidences,
        overall_confidence,
        analysis,
        personality,
        puzzles
    } = result;

    currentAnalysis = analysis || null;
    hideTooltip();

    if (!digits || digits.length === 0 || number === null) {
        predictedNumberEl.textContent = "–";
        confidenceTextEl.textContent = "Confidence: –";
        confidenceFillEl.style.width = "0%";
        clearAnalysisUI();
        clearExploreUI();
        personalityTextEl.textContent = "I couldn't clearly read a number from your drawing.";
        return;
    }

    // Show recognized number
    predictedNumberEl.textContent = number.toString();

    if (overall_confidence != null) {
        const pct = (overall_confidence * 100).toFixed(1);
        confidenceTextEl.textContent = `Confidence (lowest digit): ${pct}%`;
        confidenceFillEl.style.width = `${Math.min(100, Math.max(0, overall_confidence * 100))}%`;
    } else {
        confidenceTextEl.textContent = "Confidence: –";
        confidenceFillEl.style.width = "0%";
    }

    // Analysis section
    updateAnalysisSection(analysis);
    updateBadges(analysis);
    updateFactorVisual(analysis);

    // Personality text
    if (personality) {
        personalityTextEl.textContent = personality;
    } else {
        personalityTextEl.textContent = "No personality description generated.";
    }

    // Puzzles
    updatePuzzleSection(puzzles);
}

function updateAnalysisSection(analysis) {
    analysisListEl.innerHTML = "";
    if (!analysis) {
        const li = document.createElement("li");
        li.textContent = "No analysis available.";
        analysisListEl.appendChild(li);
        return;
    }

    const n = analysis.value;

    // Value
    let liVal = document.createElement("li");
    liVal.textContent = `Value: ${n}`;
    analysisListEl.appendChild(liVal);

    // Prime/composite
    let liPrime = document.createElement("li");
    if (analysis.is_zero) {
        liPrime.textContent = "It is 0 (additive identity).";
    } else if (analysis.is_prime) {
        liPrime.textContent = "It is prime.";
    } else if (analysis.is_composite) {
        liPrime.textContent = "It is composite.";
    } else {
        liPrime.textContent = "It is neither prime nor composite (e.g. 1).";
    }
    analysisListEl.appendChild(liPrime);

    // Square / cube / fibonacci / armstrong
    if (analysis.is_square) {
        let li = document.createElement("li");
        li.textContent = "It is a perfect square.";
        analysisListEl.appendChild(li);
    }
    if (analysis.is_cube) {
        let li = document.createElement("li");
        li.textContent = "It is a perfect cube.";
        analysisListEl.appendChild(li);
    }
    if (analysis.is_fibonacci) {
        let li = document.createElement("li");
        li.textContent = "It appears in the Fibonacci sequence.";
        analysisListEl.appendChild(li);
    }
    if (analysis.is_armstrong) {
        let li = document.createElement("li");
        li.textContent = "It is an Armstrong (narcissistic) number.";
        analysisListEl.appendChild(li);
    }

    // Sum of digits (with tooltip)
    let liSum = document.createElement("li");
    liSum.innerHTML = `Sum of digits: <span class="term" data-tooltip-type="sum-of-digits">${analysis.sum_of_digits}</span>`;
    analysisListEl.appendChild(liSum);

    // Digital root (with tooltip)
    let liDr = document.createElement("li");
    liDr.innerHTML = `Digital root: <span class="term" data-tooltip-type="digital-root">${analysis.digital_root}</span>`;
    analysisListEl.appendChild(liDr);

    // Prime factors
    if (analysis.prime_factors && analysis.prime_factors.length > 0) {
        const uniq = Array.from(new Set(analysis.prime_factors)).sort((a, b) => a - b);

        let liPf = document.createElement("li");
        liPf.innerHTML = `Prime factors: <span class="term" data-tooltip-type="prime-factors">${uniq.join(", ")}</span>`;
        analysisListEl.appendChild(liPf);

        let liDiv = document.createElement("li");
        liDiv.innerHTML = `Number of positive divisors: <span class="term" data-tooltip-type="divisors-list">${analysis.num_factors}</span>`;
        analysisListEl.appendChild(liDiv);
    } else {
        let liNoPf = document.createElement("li");
        liNoPf.innerHTML = `No <span class="term" data-tooltip-type="prime-factors-none">non-trivial prime factorization</span> (e.g. 0 or 1).`;
        analysisListEl.appendChild(liNoPf);
    }
}

function updatePuzzleSection(puzzles) {
    puzzleListEl.innerHTML = "";
    if (!puzzles || puzzles.length === 0) {
        const li = document.createElement("li");
        li.textContent = "No puzzles could be generated for this number.";
        puzzleListEl.appendChild(li);
        return;
    }

    puzzles.forEach(p => {
        const li = document.createElement("li");
        li.textContent = p;
        puzzleListEl.appendChild(li);
    });
}
