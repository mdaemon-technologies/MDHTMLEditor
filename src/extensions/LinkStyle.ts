/**
 * LinkStyle Extension
 *
 * Keeps a link's own color, font and size, and `text-decoration: none`,
 * through the parse/serialize cycle, with values checked. The decoration has
 * to be on the link itself: a style inside a link cannot remove its underline.
 *
 * A link's weight, slant, underline and strikethrough are not kept here: the
 * bold, italic, underline and strikethrough marks already read them from the
 * link's style, and the toolbar turns those marks on and off. A copy on the
 * link would keep drawing the text bold or underlined after the mark was
 * turned off.
 */

import { Extension } from '@tiptap/core';
import { CSS_COLOR, CSS_FONT_FAMILY, CSS_FONT_SIZE, mergeStyle, pickStyle, sanitizeStyle } from '../utils/cssValues';
import type { StyleRules } from '../utils/cssValues';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    linkStyle: {
      /** Remove the links' own color from the selected text. A caret alone changes nothing. */
      unsetLinkColor: () => ReturnType;
    };
  }
}

/** The style a link keeps. */
const LINK_STYLE_RULES: StyleRules = [
  ['color', CSS_COLOR],
  ['text-decoration', /^none$/],
  ['font-family', CSS_FONT_FAMILY],
  ['font-size', CSS_FONT_SIZE],
];

export const LinkStyle = Extension.create({
  name: 'linkStyle',

  addGlobalAttributes() {
    return [
      {
        types: ['link'],
        attributes: {
          style: {
            default: null,
            parseHTML: (element) => pickStyle(element.style, LINK_STYLE_RULES, element.ownerDocument),
            renderHTML: (attributes) => {
              const style = sanitizeStyle(attributes.style, LINK_STYLE_RULES);
              return style ? { style } : {};
            },
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      unsetLinkColor:
        () =>
        ({ state, tr, dispatch }) => {
          const type = state.schema.marks.link;
          if (!type) return true;
          // Every range, so each cell of a cell selection. A caret alone
          // changes nothing, as with the inline color mark.
          for (const { $from, $to } of state.selection.ranges) {
            if ($from.pos === $to.pos) continue;
            state.doc.nodesBetween($from.pos, $to.pos, (node, pos) => {
              if (!node.isText) return;
              const mark = node.marks.find((m) => m.type === type);
              if (!mark?.attrs.style) return;
              const style = mergeStyle(mark.attrs.style, { color: null }, LINK_STYLE_RULES);
              if (!dispatch || style === mark.attrs.style) return;
              const from = Math.max(pos, $from.pos);
              const to = Math.min(pos + node.nodeSize, $to.pos);
              tr.removeMark(from, to, mark).addMark(from, to, type.create({ ...mark.attrs, style }));
            });
          }
          return true;
        },
    };
  },
});
