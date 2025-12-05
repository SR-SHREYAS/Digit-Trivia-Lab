import numpy as np
import tensorflow as tf
from tensorflow.keras.datasets import mnist

# Load model
model = tf.keras.models.load_model("digit_model.h5")

# Load a few MNIST test samples
(_, _), (x_test, y_test) = mnist.load_data()

# Normalize and reshape like training
x_test = x_test.astype("float32") / 255.0
x_test = np.expand_dims(x_test, -1)

# Pick an index to test
idx = 25  # you can change to any number 0–9999

sample = x_test[idx]
label = y_test[idx]

# Predict
pred = model.predict(sample.reshape(1,28,28,1), verbose=0)
digit = int(np.argmax(pred))
confidence = float(np.max(pred))

print(f"Actual label: {label}")
print(f"Predicted digit: {digit}")
print(f"Confidence: {confidence:.4f}")
