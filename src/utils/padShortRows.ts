/**
 * Short table rows padded to the table's width before the editor sees them.
 *
 * HTML lets a row have fewer cells than the table's widest row: the browser
 * leaves the rest of the row empty. The editor's table model needs every row
 * to fill the table, so it adds the missing cells itself, but a cell it adds
 * has no element to read a style from, and its line gets the editor's default
 * font. In a table whose spacer rows are kept tiny by the table's
 * `font-size: 1px` (common in email signatures), that made the row a full line
 * taller. Adding the cells here, each with an empty line, lets that line take
 * the table's text style like any other (see flattenWrapperBlocks).
 */

/** The most columns a cell can span, as HTML clamps colspan. */
const MAX_COLSPAN = 1000;

/**
 * The rows of `table` in document order, as the editor reads them. Not
 * `table.rows`, which lists the header's rows first and the footer's last.
 */
function rowsOf(table: HTMLTableElement): HTMLTableRowElement[] {
  return Array.from(table.children).flatMap((child) => {
    if (child.tagName === 'TR') return [child as HTMLTableRowElement];
    if (/^(THEAD|TBODY|TFOOT)$/.test(child.tagName)) {
      return Array.from(child.children).filter((row): row is HTMLTableRowElement => row.tagName === 'TR');
    }
    return [];
  });
}

/** Set the cell's `name` span attribute to `value`, if it has one written differently. */
function writeSpan(cell: Element, name: 'colspan' | 'rowspan', value: number): void {
  const written = cell.getAttribute(name);
  if (written !== null && written !== String(value)) cell.setAttribute(name, String(value));
}

/** Pad the short rows of one table, counting the columns its cells span and the rows they reach down into. */
function padTable(table: HTMLTableElement): void {
  const rows = rowsOf(table);
  // taken[r][c]: the column c of row r holds a cell, its own or one from above.
  const taken: boolean[][] = rows.map(() => []);
  rows.forEach((row, r) => {
    let col = 0;
    for (const cell of Array.from(row.cells)) {
      while (taken[r][col]) col += 1;
      // The spans as browsers draw them (colspan="0" as 1, at most 1000).
      // rowspan="0" would reach to the end of the section; it is read as 1.
      const colspan = Math.min(Math.max(cell.colSpan || 1, 1), MAX_COLSPAN);
      const rowspan = Math.max(cell.rowSpan || 1, 1);
      // Written back, as the editor reads the attributes as they are written:
      // it would count other columns, and add its own default-font cells.
      writeSpan(cell, 'colspan', colspan);
      writeSpan(cell, 'rowspan', rowspan);
      for (let i = r; i < Math.min(r + rowspan, rows.length); i += 1) {
        for (let j = col; j < col + colspan; j += 1) taken[i][j] = true;
      }
      col += colspan;
    }
  });

  // Not Math.max(...): spreading one argument per row overflows on a long table.
  const width = taken.reduce((max, row) => Math.max(max, row.length), 0);
  rows.forEach((row, r) => {
    const missing = Array.from({ length: width }, (_, c) => !taken[r][c]).filter(Boolean).length;
    if (!missing) return;
    // A row of header cells is padded with header cells.
    const tag = row.cells.length && Array.from(row.cells).every((cell) => cell.tagName === 'TH') ? 'th' : 'td';
    for (let i = 0; i < missing; i += 1) {
      const cell = row.ownerDocument.createElement(tag);
      cell.appendChild(row.ownerDocument.createElement('p'));
      row.appendChild(cell);
    }
  });
}

/** Give every short row of every table in `root` the cells it lacks, each holding an empty line. */
export function padShortRows(root: ParentNode): void {
  for (const table of Array.from(root.querySelectorAll('table'))) padTable(table as HTMLTableElement);
}
