"""Local PDF-to-DOCX entry point used by the Electron main process."""

import sys

from docx import Document
from docx.oxml.ns import qn
from pdf2docx import Converter


def remove_empty_trailing_columns(output_path: str) -> None:
    document = Document(output_path)
    changed = False

    for table in document.tables:
        grid_columns = table._tbl.tblGrid.gridCol_lst
        if len(grid_columns) < 2 or any(row.cells[-1].text.strip() for row in table.rows):
            continue

        for row in table.rows:
            cells = row._tr.tc_lst
            if len(cells) < 2:
                break
        else:
            first_row_widths = [int(cell.tcPr.tcW.w) for cell in table.rows[0]._tr.tc_lst]
            if first_row_widths[-1] > sum(first_row_widths) * 0.02:
                continue

            for row in table.rows:
                row._tr.remove(row._tr.tc_lst[-1])
            table._tbl.tblGrid.remove(grid_columns[-1])

            remaining_widths = first_row_widths[:-1]
            if len(remaining_widths) == len(table._tbl.tblGrid.gridCol_lst):
                for grid_column, width in zip(
                    table._tbl.tblGrid.gridCol_lst, remaining_widths
                ):
                    grid_column.set(qn("w:w"), str(width))
            changed = True

    if changed:
        document.save(output_path)


def main() -> int:
    if len(sys.argv) != 3:
        print("Usage: convert-to-docx.py INPUT.pdf OUTPUT.docx", file=sys.stderr)
        return 2

    converter = Converter(sys.argv[1])
    try:
        converter.convert(sys.argv[2])
    finally:
        converter.close()
    remove_empty_trailing_columns(sys.argv[2])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
