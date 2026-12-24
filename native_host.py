#!/usr/bin/env python3
import json
import os
import struct
import sys
import threading

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import helper


def read_message():
    raw = sys.stdin.buffer.read(4)
    if not raw:
        return None
    length = struct.unpack("<I", raw)[0]
    data = sys.stdin.buffer.read(length)
    if len(data) != length:
        return None
    return json.loads(data.decode("utf-8"))


def write_message(obj):
    payload = json.dumps(obj).encode("utf-8")
    sys.stdout.buffer.write(struct.pack("<I", len(payload)))
    sys.stdout.buffer.write(payload)
    sys.stdout.buffer.flush()


def main():
    try:
        server = helper.create_server()
    except OSError as err:
        sys.stderr.write(f"[pdf-bookmark] server already active or bind failed: {err}\n")
        server = None
    else:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        sys.stderr.write(
            f"[pdf-bookmark] started http://127.0.0.1:{helper.PORT} roots={helper.ROOTS}\n"
        )

    try:
        while True:
            message = read_message()
            if message is None:
                break
            if message.get("type") == "status":
                write_message({"ok": True, "port": helper.PORT, "roots": helper.ROOTS})
            elif message.get("type") == "configure" and isinstance(message.get("roots"), list):
                helper.ROOTS = [os.path.realpath(r) for r in message["roots"]]
                write_message({"ok": True, "roots": helper.ROOTS})
            else:
                write_message({"ok": False, "error": "unknown message"})
    finally:
        if server:
            server.shutdown()


if __name__ == "__main__":
    main()
