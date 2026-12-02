/**
 * padShortRows: a row with fewer cells than the table's widest row is given
 * the cells it lacks, each holding an empty line, before the editor sees it.
 * The editor's table model needs every row to fill the table, and the cells it
 * would add itself have no element, so they could only get the editor's
 * default font: in a signature whose spacer rows are kept tiny by the table's
 * `font-size: 1px`, such a cell made the row a full line taller.
 */

import { padShortRows } from '../../src/utils/padShortRows';

/** `html` with its short rows padded, as body HTML. */
function pad(html: string): Document {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  padShortRows(doc.body);
  return doc;
}

/** The number of cells in each row of the first table, by tag. */
function shape(doc: Document): string[] {
  const table = doc.querySelector('table') as HTMLTableElement;
  return Array.from(table.rows).map((row) => Array.from(row.cells).map((cell) => cell.tagName.toLowerCase()).join(','));
}

describe('padShortRows', () => {
  it('gives a short row the cells it lacks, at its end', () => {
    const doc = pad('<table><tr><td>a</td><td>b</td><td>c</td></tr><tr><td>d</td></tr></table>');
    expect(shape(doc)).toEqual(['td,td,td', 'td,td,td']);
    const row = (doc.querySelector('table') as HTMLTableElement).rows[1];
    expect(row.cells[0].textContent).toBe('d');
  });

  it('puts an empty line in each cell it adds', () => {
    const doc = pad('<table><tr><td>a</td><td>b</td></tr><tr><td>c</td></tr></table>');
    const added = (doc.querySelector('table') as HTMLTableElement).rows[1].cells[1];
    expect(added.innerHTML).toBe('<p></p>');
  });

  it('counts the columns a cell spans', () => {
    expect(shape(pad('<table><tr><td colspan="3">a</td></tr><tr><td>b</td></tr></table>'))).toEqual(['td', 'td,td,td']);
  });

  it('counts the cells a cell above reaches down into', () => {
    const html = '<table><tr><td rowspan="2">a</td><td>b</td></tr><tr><td>c</td></tr></table>';
    expect(shape(pad(html))).toEqual(['td,td', 'td']);
  });

  it('pads a header row with header cells', () => {
    expect(shape(pad('<table><tr><th>a</th><th>b</th></tr><tr><td>c</td></tr></table>'))).toEqual(['th,th', 'td,td']);
    expect(shape(pad('<table><tr><td>a</td><td>b</td></tr><tr><th>c</th></tr></table>'))).toEqual(['td,td', 'th,th']);
  });

  it('pads each table on its own, nested ones too', () => {
    const doc = pad(
      '<table><tr><td><table><tr><td>a</td><td>b</td></tr><tr><td>c</td></tr></table></td></tr></table>'
    );
    const [outer, inner] = Array.from(doc.querySelectorAll('table')) as HTMLTableElement[];
    expect(Array.from(outer.rows).map((row) => row.cells.length)).toEqual([1]);
    expect(Array.from(inner.rows).map((row) => row.cells.length)).toEqual([2, 2]);
  });

  it('writes back a span as browsers read it, so the editor counts the same columns', () => {
    // colspan="0" is drawn as 1, colspan="5000" as 1000, and rowspan="0" is
    // read as 1; the editor would read the attributes as written.
    const doc = pad(
      '<table><tr><td colspan="0">a</td><td>b</td><td rowspan="0">c</td></tr><tr><td>d</td></tr></table>'
    );
    const [a, , c] = Array.from(doc.querySelectorAll('tr')[0].children);
    expect(a.getAttribute('colspan')).toBe('1');
    expect(c.getAttribute('rowspan')).toBe('1');
    expect(shape(doc)).toEqual(['td,td,td', 'td,td,td']);
    expect(pad('<table><tr><td colspan="5000">a</td></tr></table>').querySelector('td')!.getAttribute('colspan')).toBe('1000');
  });

  it('leaves a span written as browsers read it unchanged', () => {
    const doc = pad('<table><tr><td colspan="2">a</td></tr><tr><td>b</td><td>c</td></tr></table>');
    expect(doc.querySelector('td')!.getAttribute('colspan')).toBe('2');
    expect(doc.querySelectorAll('td')[1].hasAttribute('colspan')).toBe(false);
  });

  it('reads the rows in document order, as the editor does, with the footer before the body', () => {
    const doc = pad(
      '<table><thead><tr><td rowspan="2">a</td><td>b</td></tr></thead>' +
        '<tfoot><tr><td>f</td></tr></tfoot><tbody><tr><td>x</td><td>y</td></tr></tbody></table>'
    );
    const rows = Array.from(doc.querySelectorAll('tr'));
    // The footer row is second in the document: the rowspan reaches into it,
    // so it is full with one cell. The body row is third, and full with two.
    expect(rows.map((row) => row.children.length)).toEqual([2, 1, 2]);
  });

  it('handles a table with very many rows', () => {
    // More rows than a function call takes arguments (about 130,000 in Node).
    // A table that long takes minutes to build in jsdom, so this is a stand-in
    // with only what padShortRows reads: the rows, their cells and spans.
    const ROWS = 200000;
    const cell = { tagName: 'TD', colSpan: 1, rowSpan: 1, getAttribute: () => null };
    const rows = Array.from({ length: ROWS }, () => ({ tagName: 'TR', cells: [cell] }));
    const table = { children: [{ tagName: 'TBODY', children: rows }] };
    const root = { querySelectorAll: () => [table] } as unknown as ParentNode;
    expect(() => padShortRows(root)).not.toThrow();
  });

  it('leaves a table whose rows are full as it is', () => {
    const html = '<table><tbody><tr><td>a</td><td>b</td></tr><tr><td colspan="2">c</td></tr></tbody></table>';
    const doc = pad(html);
    expect(doc.body.innerHTML).toBe(html);
  });
});
