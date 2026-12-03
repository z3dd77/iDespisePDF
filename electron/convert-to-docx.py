"""Local PDF-to-DOCX entry point used by the Electron main process."""

import sys

from pdf2docx import Converter


def main() -> int:
    if len(sys.argv) != 3:
        print("Usage: convert-to-docx.py INPUT.pdf OUTPUT.docx", file=sys.stderr)
        return 2

    converter = Converter(sys.argv[1])
    try:
        converter.convert(sys.argv[2])
    finally:
        converter.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
