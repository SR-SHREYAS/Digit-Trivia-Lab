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

// Set initial canvas background to white
function resetCanvasBackground() {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
}
resetCanvasBackground();

// Thinner brush so more digits fit
ctx.lineWidth = 7;
ctx.lineCap = "round";
ctx.lineJoin = "round";
ctx.strokeStyle = "#000000";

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

function startDrawingAt(clientX, clientY) {
    drawing = true;
    const { x, y } = getCanvasCoords(clientX, clientY);
    lastX = x;
    lastY = y;
}

function drawStrokeTo(clientX, clientY) {
    if (!drawing) return;
    const { x, y } = getCanvasCoords(clientX, clientY);
    ctx.beginPath();
    ctx.moveTo(lastX, lastY);
    ctx.lineTo(x, y);
    ctx.stroke();
    lastX = x;
    lastY = y;
}

function stopDrawing() {
    drawing = false;
}

// Mouse events
canvas.addEventListener("mousedown", (e) => {
    startDrawingAt(e.clientX, e.clientY);
});

canvas.addEventListener("mousemove", (e) => {
    drawStrokeTo(e.clientX, e.clientY);
});

canvas.addEventListener("mouseup", stopDrawing);
canvas.addEventListener("mouseleave", stopDrawing);

// Touch events
canvas.addEventListener("touchstart", (e) => {
    e.preventDefault();
    const touch = e.touches[0];
    startDrawingAt(touch.clientX, touch.clientY);
});

canvas.addEventListener("touchmove", (e) => {
    e.preventDefault();
    const touch = e.touches[0];
    drawStrokeTo(touch.clientX, touch.clientY);
});

canvas.addEventListener("touchend", (e) => {
    e.preventDefault();
    stopDrawing();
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

// ----- Buttons -----
clearBtn.addEventListener("click", () => {
    resetCanvasBackground();
    predictedNumberEl.textContent = "–";
    confidenceTextEl.textContent = "Confidence: –";
    confidenceFillEl.style.width = "0%";
    clearAnalysisUI();
    clearExploreUI();
    setStatus("Ready for input", "ok");
    hideTooltip();
});

predictBtn.addEventListener("click", async () => {
    const dataUrl = canvas.toDataURL("image/png");
    setStatus("Sending to model…", "loading");
    hideTooltip();

    try {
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
