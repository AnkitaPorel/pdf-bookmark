#!/usr/bin/env python3
import os
import shutil
import zipfile

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
BUILD_DIR = os.path.join(BASE_DIR, "build")
XPI_PATH = os.path.join(BASE_DIR, "pdf-bookmark.xpi")
FILES = [
    "manifest.json",
    "background.js",
    "popup/popup.html",
    "popup/popup.js",
    "icons/icon-32.png",
    "icons/icon-48.png",
    "icons/icon-96.png",
]


def main():
    if os.path.isdir(BUILD_DIR):
        shutil.rmtree(BUILD_DIR)
    for rel in FILES:
        dest = os.path.join(BUILD_DIR, rel)
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        shutil.copy2(os.path.join(BASE_DIR, rel), dest)
    with zipfile.ZipFile(XPI_PATH, "w", zipfile.ZIP_DEFLATED) as zf:
        for rel in FILES:
            zf.write(os.path.join(BUILD_DIR, rel), rel)
    print(f"Packaged {XPI_PATH}")
    print(f"Clean signing source: {BUILD_DIR}")


if __name__ == "__main__":
    main()
