"""Offline preflight for the optional CPU detector. Never download a model here."""
import sys

import cv2
import numpy as np

from vessel_review import detect, load_model


def main():
    cv2.setNumThreads(1)
    try:
        detect(load_model(), np.zeros((240, 320, 3), dtype=np.uint8), None)
    except (OSError, ValueError, cv2.error):
        sys.exit("YOLOX-Tiny unavailable. Check the model and interpreter in docs/market-ready/detector.md.")
    print("YOLOX-Tiny verified. Local CPU inference succeeded.")


if __name__ == "__main__":
    main()
