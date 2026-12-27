"""The smallest file that a JPEG of some size can be."""

import struct


def jpeg(width: int = 400, height: int = 500, text: bytes = b"") -> bytes:
    note = b"\xff\xfe" + struct.pack(">H", len(text) + 2) + text
    frame = struct.pack(">HBHHB3x", 11, 8, height, width, 1)
    return b"\xff\xd8" + note + b"\xff\xc0" + frame + b"\xff\xd9"
