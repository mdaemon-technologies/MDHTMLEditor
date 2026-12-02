/**
 * BlockStyle Extension
 *
 * Keeps a line's text color and its top and bottom margins (a disclaimer in
 * grey, a line set apart from the one above it) through the parse/serialize
 * cycle. Editor content renders in the host page, not in an iframe, so only
 * these three properties are kept, and only values that match their pattern.
 *
 * The other properties of a line are kept by their own extensions: its font
 * and size by BlockFontStyle, its left margin by BlockIndent, its line height
 * by LineHeight and its alignment by TextAlign.
 */

import { Extension } from '@tiptap/core';
import type { MarkType } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';
import { CSS_COLOR, mergeStyle, pickStyle, sanitizeStyle, styleProperty } from '../utils/cssValues';
import type { StyleRules } from '../utils/cssValues';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    blockStyle: {
      /**
       * Remove the lines' own color from the selected text, as unsetColor
       * removes the inline color mark: the part of a line outside the
       * selection keeps the color, as an inline color. A caret alone changes
       * nothing.
       */
      unsetBlockColor: () => ReturnType;
    };
  }
}

/**
 * Give the text from `from` to `to` the inline color `color`, keeping the rest
 * of its inline style. Text that has an inline color of its own keeps it.
 */
function colorText(tr: Transaction, from: number, to: number, color: string, textStyle: MarkType): void {
  tr.doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isText) return;
    const mark = textStyle.isInSet(node.marks);
    if (mark?.attrs.color) return;
    tr.addMark(Math.max(pos, from), Math.min(pos + node.nodeSize, to), textStyle.create({ ...(mark?.attrs ?? {}), color }));
  });
}

/**
 * A non-negative margin, in the units mail clients write (Outlook writes
 * `margin: 0cm` or `margin: 0in`, by locale).
 */
const BLOCK_MARGIN = /^(0|\d+(\.\d+)?(px|pt|pc|in|cm|mm|em|rem))$/;

/** The style a line keeps here. */
export const BLOCK_STYLE_RULES: StyleRules = [
  ['color', CSS_COLOR],
  ['margin-top', BLOCK_MARGIN],
  ['margin-bottom', BLOCK_MARGIN],
];

export interface BlockStyleOptions {
  /** Node types that keep the style. */
  types: string[];
}

export const BlockStyle = Extension.create<BlockStyleOptions>({
  name: 'blockStyle',

  addOptions() {
    return {
      types: ['paragraph', 'heading'],
    };
  },

  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          blockStyle: {
            default: null,
            parseHTML: (element) => pickStyle(element.style, BLOCK_STYLE_RULES, element.ownerDocument),
            renderHTML: (attributes) => {
              const style = sanitizeStyle(attributes.blockStyle, BLOCK_STYLE_RULES);
              return style ? { style } : {};
            },
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      unsetBlockColor:
        () =>
        ({ state, tr, dispatch }) => {
          const textStyle = state.schema.marks.textStyle;
          // Every range, so each cell of a cell selection.
          for (const { $from, $to } of state.selection.ranges) {
            const from = $from.pos;
            const to = $to.pos;
            if (from === to) continue;
            state.doc.nodesBetween(from, to, (node, pos) => {
              if (!this.options.types.includes(node.type.name)) return;
              const color = styleProperty(node.attrs.blockStyle, 'color');
              if (!color) return false;
              if (dispatch) {
                // The text of the line outside the selection keeps the color.
                const start = pos + 1;
                const end = pos + node.nodeSize - 1;
                if (textStyle) {
                  if (start < from) colorText(tr, start, from, color, textStyle);
                  if (to < end) colorText(tr, to, end, color, textStyle);
                }
                tr.setNodeAttribute(pos, 'blockStyle', mergeStyle(node.attrs.blockStyle, { color: null }, BLOCK_STYLE_RULES));
              }
              return false;
            });
          }
          return true;
        },
    };
  },
});
