#!/usr/bin/env python3
import json
import os
import stat

EXTENSION_ID = "pdf-bookmark@example.com"
HOST_NAME = "pdf_bookmark_host"
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
HOST_PATH = os.path.join(BASE_DIR, "native_host.py")
MANIFEST_DIR = os.path.join(os.path.expanduser("~"), ".mozilla", "native-messaging-hosts")
MANIFEST_PATH = os.path.join(MANIFEST_DIR, HOST_NAME + ".json")


def main():
    os.makedirs(MANIFEST_DIR, exist_ok=True)
    os.chmod(HOST_PATH, os.stat(HOST_PATH).st_mode | stat.S_IXUSR)
    manifest = {
        "name": HOST_NAME,
        "description": "Local PDF server for PDF Bookmark",
        "path": HOST_PATH,
        "type": "stdio",
        "allowed_extensions": [EXTENSION_ID],
    }
    with open(MANIFEST_PATH, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
        f.write("\n")
    print(f"Installed native messaging host: {MANIFEST_PATH}")


if __name__ == "__main__":
    main()
