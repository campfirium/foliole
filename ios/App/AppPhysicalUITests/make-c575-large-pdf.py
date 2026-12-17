#!/usr/bin/env python3
"""Writes the C575 acceptance fixture: a valid 3-page text PDF plus one 100 MB random stream object.

Usage: make-c575-large-pdf.py OUTPUT.pdf   (AirDrop the result to Fri's Files once; the test picks it by name.)
"""
import os
import sys

MARKERS = ["C575 PAGE ONE", "C575 PAGE TWO", "C575 PAGE THREE"]
STREAM_BYTES = 100 * 1024 * 1024


def main(path):
    offsets, written = [], 0
    with open(path, "wb") as out:
        def put(data):
            nonlocal written
            data = data.encode() if isinstance(data, str) else data
            out.write(data)
            written += len(data)

        def obj(number, body):
            offsets.append(written)
            put(f"{number} 0 obj\n{body}\nendobj\n")

        put("%PDF-1.4\n")
        obj(1, "<< /Type /Catalog /Pages 2 0 R /Extra 10 0 R >>")
        obj(2, "<< /Type /Pages /Kids [4 0 R 5 0 R 6 0 R] /Count 3 >>")
        obj(3, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
        for i in range(3):
            obj(4 + i, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
                       f"/Resources << /Font << /F1 3 0 R >> >> /Contents {7 + i} 0 R >>")
        for i, marker in enumerate(MARKERS):
            content = f"BT /F1 24 Tf 72 700 Td ({marker}) Tj ET"
            obj(7 + i, f"<< /Length {len(content)} >>\nstream\n{content}\nendstream")
        offsets.append(written)
        put(f"10 0 obj\n<< /Length {STREAM_BYTES} >>\nstream\n")
        for _ in range(STREAM_BYTES // (1024 * 1024)):
            put(os.urandom(1024 * 1024))
        put("\nendstream\nendobj\n")
        xref = written
        put("xref\n0 11\n0000000000 65535 f \n" + "".join(f"{o:010d} 00000 n \n" for o in offsets))
        put(f"trailer\n<< /Size 11 /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n")


if __name__ == "__main__":
    main(sys.argv[1])
