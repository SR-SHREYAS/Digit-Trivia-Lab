import base64
import io
import math
import random
import re
import sys

import numpy as np
from flask import Flask, render_template, request, jsonify
from PIL import Image
import tensorflow as tf

# ---------- Load trained CNN model ----------
print("Loading model...")
try:
    model = tf.keras.models.load_model("digit_model.h5")
    print("Model loaded successfully.")
except Exception as e:
    print(f"Error loading model: {e}")
    sys.exit(1)


# ---------- NUMBER PROPERTY HELPERS (Unchanged) ----------

def is_perfect_square(n: int) -> bool:
    if n < 0:
        return False
    r = int(math.isqrt(n))
    return r * r == n


def is_fibonacci(n: int) -> bool:
    if n < 0:
        return False
    # A number n is Fibonacci if 5n^2 + 4 or 5n^2 - 4 is a perfect square
    return is_perfect_square(5 * n * n + 4) or is_perfect_square(5 * n * n - 4)


def is_prime(n: int) -> bool:
    if n < 2:
        return False
    if n % 2 == 0:
        return n == 2
    i = 3
    while i * i <= n:
        if n % i == 0:
            return False
        i += 2
    return True


def prime_factorization(n: int):
    """Return prime factors as a list, e.g. 12 -> [2, 2, 3]."""
    factors = []
    if n <= 1:
        return factors
    while n % 2 == 0:
        factors.append(2)
        n //= 2
    f = 3
    while f * f <= n:
        while n % f == 0:
            factors.append(f)
            n //= f
        f += 2
    if n > 1:
        factors.append(n)
    return factors


def number_of_factors_from_prime_factors(pf):
    """Given list of prime factors (with repetition), compute number of divisors."""
    if not pf:
        return 1
    exps = {}
    for p in pf:
        exps[p] = exps.get(p, 0) + 1
    num = 1
    for e in exps.values():
        num *= (e + 1)
    return num


def sum_of_digits(n: int) -> int:
    return sum(int(d) for d in str(abs(n)))


def digital_root(n: int) -> int:
    n = abs(n)
    while n >= 10:
        n = sum_of_digits(n)
    return n


def is_perfect_cube(n: int) -> bool:
    if n < 0:
        return False
    c = round(n ** (1.0 / 3.0))
    return c * c * c == n


def is_armstrong(n: int) -> bool:
    """
    Armstrong (narcissistic) number:
    Sum of each digit raised to the power of number of digits equals the number.
    e.g. 153 = 1^3 + 5^3 + 3^3
    """
    if n < 0:
        return False
    s = str(n)
    k = len(s)
    total = sum(int(d) ** k for d in s)
    return total == n


def analyze_number(n: int):
    """Return a dict with properties of n."""
    if n is None:
        return None

    props = {}

    props["value"] = n
    props["is_zero"] = (n == 0)
    props["is_negative"] = (n < 0)
    props["is_prime"] = is_prime(n)
    props["is_composite"] = (n > 1 and not props["is_prime"])
    props["is_square"] = is_perfect_square(n)
    props["is_cube"] = is_perfect_cube(n)
    props["is_fibonacci"] = is_fibonacci(n)
    props["is_armstrong"] = is_armstrong(n)
    props["sum_of_digits"] = sum_of_digits(n)
    props["digital_root"] = digital_root(n)

    pf = prime_factorization(n)
    props["prime_factors"] = pf
    props["num_factors"] = number_of_factors_from_prime_factors(pf)

    return props


# ---------- PERSONALITY TEXT (2B) ----------

def build_personality_text(n: int, props: dict) -> str:
    if n is None or props is None:
        return "I couldn't read a valid number, so I can't say much about it yet."

    lines = []

    # Intro
    lines.append(f"Number {n} has some interesting characteristics:")

    # Prime / composite / zero
    if props["is_zero"]:
        lines.append("• It is 0, the additive identity — adding it to any number changes nothing.")
    elif props["is_prime"]:
        lines.append("• It is a prime number, only divisible by 1 and itself.")
    elif props["is_composite"]:
        lines.append("• It is a composite number, meaning it has more than two positive divisors.")
    else:
        lines.append("• It is neither prime nor composite (this includes 1).")

    # Square / cube / fibonacci / armstrong
    if props["is_square"]:
        lines.append("• It is a perfect square, which usually feels very 'stable' and symmetric.")
    if props["is_cube"]:
        lines.append("• It is a perfect cube, tied to 3D geometry and volume.")
    if props["is_fibonacci"]:
        lines.append("• It appears in the Fibonacci sequence, which shows up in nature and growth patterns.")
    if props["is_armstrong"]:
        lines.append("• It is an Armstrong (narcissistic) number — its digits raised to a power recreate it.")

    # Digits / digital root
    sd = props["sum_of_digits"]
    dr = props["digital_root"]
    lines.append(f"• The sum of its digits is {sd}, and its digital root is {dr}.")

    # Factors
    pf = props["prime_factors"]
    if pf:
        unique_pf = sorted(set(pf))
        lines.append(f"• Its prime factors are {unique_pf}.")
        lines.append(f"• In total, it has {props['num_factors']} positive divisors.")
    else:
        lines.append("• It does not have a non-trivial prime factorization in the usual sense.")

    # Slightly more 'personality' flavor
    if props["is_prime"]:
        lines.append("Overall, it behaves like a 'loner' in number theory — hard to break down, very special.")
    elif props["is_square"]:
        lines.append("Overall, it feels like a structured, 'square' number — literally built from equal parts.")
    elif props["is_composite"] and props["num_factors"] > 10:
        lines.append("Overall, it has a rich divisor structure — lots of ways to factor it.")
    elif props["is_armstrong"]:
        lines.append("Overall, it's a very self-referential number — its own digits encode its value.")
    else:
        lines.append("Overall, it's a fairly ordinary number, but even ordinary numbers hide interesting patterns.")

    return "\n".join(lines)


# ---------- PUZZLE GENERATOR (2A) ----------

def generate_puzzles(n: int, max_puzzles: int = 3):
    """Return a list of simple puzzle strings based on n."""
    puzzles = []
    if n is None:
        return puzzles

    if n <= 0:
        puzzles.append(f"Find x such that x + {abs(n)} = 0.")
        return puzzles

    # Puzzle type 1: x + a = n
    if len(puzzles) < max_puzzles and n > 1:
        a = random.randint(1, n)
        puzzles.append(f"Solve for x: x + {a} = {n}")

    # Puzzle type 2: n - x = b
    if len(puzzles) < max_puzzles and n > 1:
        b = random.randint(0, n)
        puzzles.append(f"Solve for x: {n} - x = {b}")

    # Puzzle type 3: a * x = n, if divisible
    if len(puzzles) < max_puzzles:
        for a in range(2, 11):
            if n % a == 0:
                puzzles.append(f"Solve for x: {a} × x = {n}")
                break

    # Puzzle type 4: digit sum challenge
    if len(puzzles) < max_puzzles:
        sd = sum_of_digits(n)
        puzzles.append(f"If the sum of the digits of a number is {sd}, could that number be {n}? Why or why not?")

    return puzzles


# ---------- FLASK APP ----------

app = Flask(__name__)


@app.route("/")
def home():
    log("HOME PAGE LOADED - USER IS ON THE CORRECT PORT (5001)")
    return render_template("index.html")


@app.route("/predict", methods=["POST"])
def predict():
    log("\n" + "="*50)
    log("PREDICTION REQUEST RECEIVED")
    log("="*50)
    
    data = request.get_json()

    # Extract base64 image data
    image_data = re.sub("^data:image/png;base64,", "", data["image"])
    img_bytes = base64.b64decode(image_data)
    img = Image.open(io.BytesIO(img_bytes)).convert("L")   # grayscale

    # ---------- STEP 1: Normalize canvas size ----------
    CANVAS_SIZE = 280
    img = img.resize((CANVAS_SIZE, CANVAS_SIZE))
    arr = np.array(img)  # shape: (H, W)
    
    log(f"Image processed. Size: {arr.shape}")

    # ---------- STEP 2: Ink mask & column segmentation ----------
    ink_mask = arr < 250  # True where there's "ink"
    ink_pixels = ink_mask.sum()
    log(f"Ink pixels found: {ink_pixels}")

    if not ink_mask.any():
        log("No ink detected. Returning empty result.")
        return jsonify({
            "digits": [],
            "number": None,
            "per_digit_confidences": [],
            "overall_confidence": None,
            "analysis": None,
            "personality": "I couldn't detect any strokes on the canvas.",
            "puzzles": []
        })

    col_sum = ink_mask.sum(axis=0)  # ink pixels per column

    segments = []
    in_segment = False
    start_col = 0
    MIN_COL_SUM = 1        # at least 1 ink pixel to count as non-empty
    MIN_WIDTH = 8          # ignore extremely thin noise
    MAX_DIGITS = 6         # limit to 6 recognized digits

    for x in range(col_sum.shape[0]):
        if col_sum[x] >= MIN_COL_SUM:
            if not in_segment:
                in_segment = True
                start_col = x
        else:
            if in_segment:
                in_segment = False
                end_col = x
                if end_col - start_col >= MIN_WIDTH:
                    segments.append((start_col, end_col))
    # If drawing continues till last column
    if in_segment:
        end_col = col_sum.shape[0]
        if end_col - start_col >= MIN_WIDTH:
            segments.append((start_col, end_col))

    # Left-to-right, limit number of segments
    segments = segments[:MAX_DIGITS]
    log(f"Segments found: {len(segments)}")
    for i, (s, e) in enumerate(segments):
        log(f"  Segment {i+1}: Cols {s}-{e} (Width: {e-s})")

    digits = []
    confidences = []

    # ---------- STEP 3: Process each segment as a digit ----------
    for i, (sx, ex) in enumerate(segments):
        log(f"\nProcessing Segment {i+1}...")
        
        # Crop columns for this digit
        digit_arr = arr[:, sx:ex]

        # Vertically crop based on ink
        local_mask = digit_arr < 250
        if not local_mask.any():
            log("  Skipping (empty after crop)")
            continue
        row_sum = local_mask.sum(axis=1)
        ys = np.where(row_sum >= 1)[0]
        y0, y1 = ys.min(), ys.max() + 1
        digit_arr = digit_arr[y0:y1, :]

        # Pad to square
        h, w = digit_arr.shape
        side = max(h, w) + 4
        sq = np.ones((side, side), dtype=np.uint8) * 255  # white background

        y_offset = (side - h) // 2
        x_offset = (side - w) // 2
        sq[y_offset:y_offset + h, x_offset:x_offset + w] = digit_arr

        # Resize to 28x28
        digit_img = Image.fromarray(sq).resize((28, 28), Image.LANCZOS)
        digit_arr_28 = np.array(digit_img)

        # Invert, normalize, reshape
        digit_arr_28 = 255 - digit_arr_28
        digit_arr_28 = digit_arr_28.astype("float32") / 255.0
        digit_arr_28 = digit_arr_28.reshape(1, 28, 28, 1)

        preds = model.predict(digit_arr_28, verbose=0)
        predicted_digit = int(np.argmax(preds))
        conf = float(np.max(preds))
        
        # Get top 3 predictions
        top_k_indices = np.argsort(preds[0])[-3:][::-1]
        log(f"  Top 3 predictions:")
        for idx in top_k_indices:
            log(f"    Digit {idx}: {preds[0][idx]*100:.2f}%")
        
        log(f"  -> SELECTED: {predicted_digit} (Confidence: {conf:.4f})")

        digits.append(predicted_digit)
        confidences.append(conf)

    # ---------- STEP 4: Build the multi-digit number ----------
    if digits:
        num_str = "".join(str(d) for d in digits)
        try:
            number_value = int(num_str)
        except ValueError:
            number_value = None
    else:
        number_value = None
        
    log(f"\nFINAL RECOGNIZED NUMBER: {number_value}")
    log("="*50 + "\n")

    # ---------- STEP 5: Analyze & generate responses ----------
    analysis = analyze_number(number_value) if number_value is not None else None
    personality_text = build_personality_text(number_value, analysis) if analysis is not None else \
        "I couldn't interpret a valid multi-digit number from your drawing."
    puzzles = generate_puzzles(number_value)

    overall_confidence = round(float(min(confidences)), 4) if confidences else None

    return jsonify({
        "digits": digits,                      # e.g. [2, 7, 3]
        "number": number_value,               # e.g. 273
        "per_digit_confidences": confidences,
        "overall_confidence": overall_confidence,
        "analysis": analysis,                 # dict of properties
        "personality": personality_text,      # long string
        "puzzles": puzzles                    # list of strings
    })


def log(msg):
    print(msg, flush=True)

if __name__ == "__main__":
    log("="*60)
    log("   DEBUG SERVER READY ON PORT 5001")
    log("   PLEASE OPEN: http://127.0.0.1:5001")
    log("="*60)
    app.run(debug=True, port=5001)
