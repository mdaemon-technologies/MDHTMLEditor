/**
 * MDHTMLEditor Toolbar
 * Vanilla JS toolbar with TinyMCE-compatible button layout
 */

import type { Editor as TipTapEditor } from '@tiptap/core';
import { isMacOS } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import type {
  EditorConfig,
  FontOption,
  ToolbarButtonSpec,
  ColorOption,
} from '../types';
import type { IconSet } from '../icons';
import { HTMLEditor, fontNames as defaultFontNames, getTranslate } from './HTMLEditor';
import { CharacterMap } from '../extensions/CharacterMap';
import { EmojiPicker } from '../extensions/Emoji';
import { SearchReplace } from '../extensions/SearchReplace';
import { SourceEditor } from '../extensions/SourceEditor';
import { LinkEditor } from '../extensions/LinkEditor';
import { AnchorDialog } from '../extensions/AnchorDialog';
import { SpeechToText, isSpeechRecognitionSupported } from '../extensions/SpeechToText';
import { Dictation } from '../extensions/Dictation';
import type { StyleFormat } from '../types';
import { pasteMarkdownText } from '../extensions/PasteMarkdown';
import { clipboardHtmlText, pastePlainText } from '../extensions/PasteAsText';
import { LINK_ESCAPE_META } from '../extensions/LinkEscape';
import { TableMenu, TABLE_ACTIONS, runTableAction } from '../extensions/TableMenu';
import type { TableAction } from '../extensions/TableMenu';
import { BORDER_STYLE_CHOICES } from '../extensions/TableDialog';
import { isInTable } from '@tiptap/pm/tables';
import { createSkinHost } from '../utils/skinHost';
import { parseSvgIcon } from '../utils/svgIcon';
import { buildPreviewDocument } from '../utils/previewDocument';
import { isFormatPainterActive } from '../extensions/FormatPainter';

interface ToolbarOptions {
  editor: HTMLEditor;
  buttons: string;
  mode: 'sliding' | 'floating' | 'wrap';
  sticky: boolean;
  customButtons: Map<string, ToolbarButtonSpec>;
  config: EditorConfig;
  iconSet: IconSet;
  narrowBreakpoint: number;
  priorityOverrides: Record<string, number>;
  /** Bind the document-level shortcuts (Mod-F). Off for a second toolbar of the same editor. */
  shortcuts?: boolean;
  /** Render the "…" toggle that collapses buttons that do not fit. Off for the small table toolbar. */
  overflowToggle?: boolean;
  /** Called when the "…" toggle opens or closes, by a click or setExpanded(). */
  onExpandedChange?: (expanded: boolean) => void;
  /** Extra class names for the dropdown and color menus, which are portaled to document.body. */
  menuClassName?: string;
  /** While this returns false the toolbar is not shown, and its button states are not refreshed. */
  isVisible?: () => boolean;
}

/**
 * A table control and how its state is read: enabled when its command would
 * apply, and, for a toggle, pressed when the action is on.
 */
interface TableControl {
  button: HTMLButtonElement;
  command: string;
  action?: TableAction;
  /** For a cell style control: a value to test the command with. */
  probe?: Record<string, string>;
}

/** TinyMCE's default table_border_widths. */
const DEFAULT_TABLE_BORDER_WIDTHS = ['1px', '2px', '3px', '4px', '5px'].map((value) => ({ title: value, value }));

interface ToolbarState {
  isFullscreen: boolean;
  showMoreButtons: boolean;
  isNarrow: boolean;
}

// Default button priority tiers: 1 = always visible in narrow mode, 2 = collapsed behind toggle
const DEFAULT_BUTTON_PRIORITY: Record<string, number> = {
  bold: 1,
  italic: 1,
  underline: 1,
  undo: 1,
  redo: 1,
  link: 1,
  forecolor: 1,
};

// Default block-format dropdown definitions (TinyMCE-style "Label=tag;...").
const DEFAULT_BLOCK_FORMATS = 'Paragraph=p;Heading 1=h1;Heading 2=h2;Heading 3=h3;Heading 4=h4;Heading 5=h5;Heading 6=h6';

// Default Styles dropdown definitions (subset of CKEditor's stylesSet that maps
// cleanly onto the TipTap schema: headings with color, and highlight markers).
const DEFAULT_STYLE_FORMATS: StyleFormat[] = [
  { title: 'Blue Title', block: 'h3', styles: { color: 'Blue' } },
  { title: 'Red Title', block: 'h3', styles: { color: 'Red' } },
  { title: 'Marker: Yellow', inline: 'span', styles: { 'background-color': 'Yellow' } },
  { title: 'Marker: Green', inline: 'span', styles: { 'background-color': 'Lime' } },
];

// Default palette for the highlight (backcolor) picker: a grayscale ramp, the
// saturated hues, and the pale tints. Tuned for what reads well *behind* text.
const DEFAULT_BACKCOLORS: ColorOption[] = [
  { value: '#000000', label: 'Black' },
  { value: '#434343', label: 'Dark Gray 4' },
  { value: '#666666', label: 'Dark Gray 3' },
  { value: '#999999', label: 'Dark Gray 2' },
  { value: '#B7B7B7', label: 'Dark Gray 1' },
  { value: '#CCCCCC', label: 'Gray' },
  { value: '#D9D9D9', label: 'Light Gray 1' },
  { value: '#EFEFEF', label: 'Light Gray 2' },
  { value: '#F3F3F3', label: 'Light Gray 3' },
  { value: '#FFFFFF', label: 'White' },
  { value: '#FF0000', label: 'Red' },
  { value: '#FF9900', label: 'Orange' },
  { value: '#FFFF00', label: 'Yellow' },
  { value: '#00FF00', label: 'Green' },
  { value: '#00FFFF', label: 'Cyan' },
  { value: '#0000FF', label: 'Blue' },
  { value: '#9900FF', label: 'Purple' },
  { value: '#FF00FF', label: 'Magenta' },
  { value: '#F4CCCC', label: 'Light Red' },
  { value: '#FCE5CD', label: 'Light Orange' },
  { value: '#FFF2CC', label: 'Light Yellow' },
  { value: '#D9EAD3', label: 'Light Green' },
  { value: '#D0E0E3', label: 'Light Cyan' },
  { value: '#CFE2F3', label: 'Light Blue' },
  { value: '#D9D2E9', label: 'Light Purple' },
  { value: '#EAD1DC', label: 'Light Magenta' },
];

// Default palette for the text (forecolor) picker. The pale tints that make good
// highlights are illegible as font colors, so they are replaced by two rows of
// darker shades. Four rows of ten, aligned by hue column, so the grid reads as a
// column per hue: red berry, red, orange, yellow, green, cyan, cornflower blue,
// blue, purple, magenta.
const DEFAULT_FORECOLORS: ColorOption[] = [
  { value: '#000000', label: 'Black' },
  { value: '#434343', label: 'Dark Gray 4' },
  { value: '#666666', label: 'Dark Gray 3' },
  { value: '#999999', label: 'Dark Gray 2' },
  { value: '#B7B7B7', label: 'Dark Gray 1' },
  { value: '#CCCCCC', label: 'Gray' },
  { value: '#D9D9D9', label: 'Light Gray 1' },
  { value: '#EFEFEF', label: 'Light Gray 2' },
  { value: '#F3F3F3', label: 'Light Gray 3' },
  { value: '#FFFFFF', label: 'White' },
  { value: '#980000', label: 'Red Berry' },
  { value: '#FF0000', label: 'Red' },
  { value: '#FF9900', label: 'Orange' },
  { value: '#FFFF00', label: 'Yellow' },
  { value: '#00FF00', label: 'Green' },
  { value: '#00FFFF', label: 'Cyan' },
  { value: '#4A86E8', label: 'Cornflower Blue' },
  { value: '#0000FF', label: 'Blue' },
  { value: '#9900FF', label: 'Purple' },
  { value: '#FF00FF', label: 'Magenta' },
  { value: '#A61C00', label: 'Dark Red Berry 1' },
  { value: '#CC0000', label: 'Dark Red 1' },
  { value: '#E69138', label: 'Dark Orange 1' },
  { value: '#F1C232', label: 'Dark Yellow 1' },
  { value: '#6AA84F', label: 'Dark Green 1' },
  { value: '#45818E', label: 'Dark Cyan 1' },
  { value: '#3C78D8', label: 'Dark Cornflower Blue 1' },
  { value: '#3D85C6', label: 'Dark Blue 1' },
  { value: '#674EA7', label: 'Dark Purple 1' },
  { value: '#A64D79', label: 'Dark Magenta 1' },
  { value: '#85200C', label: 'Dark Red Berry 2' },
  { value: '#990000', label: 'Dark Red 2' },
  { value: '#B45F06', label: 'Dark Orange 2' },
  { value: '#BF9000', label: 'Dark Yellow 2' },
  { value: '#38761D', label: 'Dark Green 2' },
  { value: '#134F5C', label: 'Dark Cyan 2' },
  { value: '#1155CC', label: 'Dark Cornflower Blue 2' },
  { value: '#0B5394', label: 'Dark Blue 2' },
  { value: '#351C75', label: 'Dark Purple 2' },
  { value: '#741B47', label: 'Dark Magenta 2' },
];

/**
 * Parse font formats string into FontOption array
 */
function parseFontFormats(formats: string): FontOption[] {
  return formats.split(';').map(font => {
    const [label, value] = font.split('=');
    return {
      label: label.trim(),
      value: value?.trim() ?? label.trim().toLowerCase(),
    };
  });
}

/**
 * Parse font size formats string
 */
function parseFontSizes(formats: string): string[] {
  return formats.split(' ').map(s => s.trim()).filter(Boolean);
}

/**
 * Normalize a configured color palette into ColorOption[]. Accepts TinyMCE's
 * flat form (alternating value and label: `['#FF0000', 'Red', ...]`) as well as
 * a ColorOption[]. A trailing value with no label uses the value as its label.
 */
function parseColorMap(map: string[] | ColorOption[]): ColorOption[] {
  const colors: ColorOption[] = [];

  for (let i = 0; i < map.length; i++) {
    const entry = map[i];

    if (typeof entry === 'string') {
      const next = map[i + 1];
      const label = typeof next === 'string' ? next : undefined;
      colors.push({ value: entry, label: label ?? entry });
      if (label !== undefined) i++;
    } else if (entry && typeof entry.value === 'string') {
      colors.push(entry);
    }
  }

  return colors;
}

/**
 * Reduce a font stack to a comparable form: lowercase, no quotes, no padding.
 * `"Times New Roman", Times, serif` and `Times New Roman,Times,serif` both
 * become `times new roman,times,serif`, so a stack stored in the document
 * matches its configured option regardless of how it was written.
 */
function normalizeFontStack(stack: string): string {
  return stack
    .split(',')
    .map(family => family.trim().replace(/^["']|["']$/g, '').toLowerCase())
    .filter(Boolean)
    .join(',');
}

/**
 * The first family in a stack, unquoted — the best display name available for a
 * font that is not in the configured list (e.g. pasted from another editor).
 */
function firstFamilyOf(stack: string): string {
  return stack.split(',')[0]?.trim().replace(/^["']|["']$/g, '') ?? '';
}

/**
 * A dropdown whose button face tracks the value at the cursor rather than
 * showing a fixed word. Registered at creation, refreshed by syncDropdownLabels.
 */
interface LabelSyncer {
  labelEl: HTMLElement;
  button: HTMLElement;
  fallback: string;
  getCurrentValue: () => string;
  format: (value: string) => string;
}

export class Toolbar {
  private container: HTMLElement;
  private options: ToolbarOptions;
  private state: ToolbarState;
  private buttonElements: Map<string, HTMLElement> = new Map();
  private dropdowns: Map<string, HTMLElement> = new Map();
  private labelSyncers: LabelSyncer[] = [];
  private tableControls: TableControl[] = [];
  /** Holds the menus in document.body, under the editor's skin class (see createSkinHost). */
  private menuHost: HTMLElement | null = null;
  private charMap: CharacterMap | null = null;
  private emojiPicker: EmojiPicker | null = null;
  private searchReplace: SearchReplace | null = null;
  private sourceEditor: SourceEditor | null = null;
  private linkEditor: LinkEditor | null = null;
  private anchorDialog: AnchorDialog | null = null;
  private speechToText: SpeechToText | null = null;
  private dictation: Dictation | null = null;
  private updateInterval: ReturnType<typeof setInterval> | null = null;
  private boundClickHandler: ((e: MouseEvent) => void) | null = null;
  private boundKeydownHandler: ((e: KeyboardEvent) => void) | null = null;
  private buttonsEl: HTMLElement | null = null;
  private toggleBtn: HTMLElement | null = null;
  private resizeObserver: ResizeObserver | null = null;
  
  constructor(container: HTMLElement, options: ToolbarOptions) {
    this.container = container;
    this.options = options;
    this.state = {
      isFullscreen: false,
      showMoreButtons: options.overflowToggle !== false && options.config.toolbar_expanded === true,
      isNarrow: false,
    };
    
    this.render();
    this.bindEvents();
    this.startStateUpdates();
  }
  
  private get tiptap(): TipTapEditor | null {
    return this.options.editor.getTipTap();
  }
  
  private get trans(): (key: string) => string {
    return getTranslate();
  }
  
  private icon(name: string): string {
    return this.options.iconSet[name] ?? name;
  }

  /**
   * A span holding built-in icon markup. This is the one place the toolbar
   * writes an icon as HTML: the markup comes from the editor's own icon set
   * (`DEFAULT_ICONS` or `CONFAB_ICONS`), never from the host, whose icons go
   * through `parseSvgIcon` instead. Labels are always set as text.
   */
  private iconSpan(className: string, markup: string): HTMLSpanElement {
    const span = document.createElement('span');
    span.className = className;
    // eslint-disable-next-line no-unsanitized/property -- built-in icon markup, a constant of the editor's
    span.innerHTML = markup;
    return span;
  }

  /** The small down arrow on a dropdown or color picker button. */
  private dropdownArrow(): HTMLSpanElement {
    const arrow = document.createElement('span');
    arrow.className = 'md-toolbar-dropdown-arrow';
    arrow.innerHTML = '<svg width="8" height="8" viewBox="0 0 8 8" fill="currentColor"><path d="M0 2l4 4 4-4z"/></svg>';
    return arrow;
  }

  /**
   * The inline icon for a custom button's `icon`, in the same span as the
   * built-in buttons' icons: an icon added with `ui.registry.addIcon`, a
   * built-in icon (with its `md-icon-<name>` styling class), or SVG markup
   * given directly, which is anything starting with `<` (so a copied file's
   * `<?xml?>` prolog or a comment is fine; a URL never starts that way).
   * Undefined for anything else, which is an image URL. Markup from the app
   * goes through `parseSvgIcon`, so only its SVG drawing elements are kept.
   */
  private customIconElement(icon: string): HTMLElement | undefined {
    const span = document.createElement('span');
    span.className = 'md-toolbar-btn-icon';
    const registered = this.options.editor.ui.registry.getIcon(icon);
    if (registered !== undefined) {
      span.appendChild(parseSvgIcon(registered));
    } else if (Object.prototype.hasOwnProperty.call(this.options.iconSet, icon)) {
      return this.iconSpan(`md-toolbar-btn-icon md-icon-${icon}`, this.options.iconSet[icon]);
    } else if (/^\s*</.test(icon)) {
      span.appendChild(parseSvgIcon(icon));
    } else {
      return undefined;
    }
    return span;
  }

  private render(): void {
    this.container.innerHTML = '';
    this.container.className = `md-toolbar md-toolbar-${this.options.mode}${this.options.sticky ? ' md-toolbar-sticky' : ''}`;
    
    // All buttons go into a single wrapping container
    this.buttonsEl = document.createElement('div');
    this.buttonsEl.className = 'md-toolbar-buttons';
    this.renderRows(this.options.buttons, this.buttonsEl);

    this.container.appendChild(this.buttonsEl);
    if (this.options.overflowToggle === false) return;

    // Toggle button sits outside the wrapping container so it's always visible
    this.toggleBtn = this.createToggleButton();
    this.buttonsEl.id = `${this.options.editor.id}-toolbar-buttons`;
    this.toggleBtn.setAttribute('aria-controls', this.buttonsEl.id);
    this.container.appendChild(this.toggleBtn);
    this.applyExpanded();

    // Auto-hide toggle when all buttons fit on one row
    this.observeOverflow();
  }
  
  private observeOverflow(): void {
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
    }
    
    const editorRoot = this.container.closest('.md-editor') as HTMLElement | null;
    
    this.resizeObserver = new ResizeObserver(() => {
      if (!this.buttonsEl || !this.toggleBtn) return;
      
      // Detect narrow container and toggle class on the editor root
      if (editorRoot) {
        const width = editorRoot.offsetWidth;
        const breakpoint = this.options.narrowBreakpoint;
        const wasNarrow = this.state.isNarrow;
        this.state.isNarrow = width <= breakpoint;
        editorRoot.classList.toggle('md-editor-narrow', this.state.isNarrow);
        // A resize can move buttons onto, or off, the lines the toggle hides.
        this.updateHiddenRows();

        if (this.state.isNarrow) {
          // In narrow mode: hide toggle, enable scroll indicators. The buttons
          // are one scrolling line here, so the expanded state has nothing to
          // show; it is kept, not cleared, so widening again restores the
          // user's choice.
          this.toggleBtn.style.display = 'none';
          this.updateScrollIndicators();
          if (!wasNarrow) {
            this.bindScrollIndicators();
          }
        } else {
          // Wide mode: restore toggle visibility based on overflow
          if (wasNarrow) {
            this.unbindScrollIndicators();
          }
          this.updateToggleVisibility();
        }
      } else {
        // No editor root — just handle toggle visibility
        this.updateHiddenRows();
        this.updateToggleVisibility();
      }
    });
    
    // Observe both the buttons container and the editor root for resize
    this.resizeObserver.observe(this.buttonsEl!);
    if (editorRoot) {
      this.resizeObserver.observe(editorRoot);
    }
  }
  
  private scrollHandler: (() => void) | null = null;
  
  private bindScrollIndicators(): void {
    if (!this.buttonsEl) return;
    this.scrollHandler = () => this.updateScrollIndicators();
    this.buttonsEl.addEventListener('scroll', this.scrollHandler, { passive: true });
  }
  
  private unbindScrollIndicators(): void {
    if (this.buttonsEl && this.scrollHandler) {
      this.buttonsEl.removeEventListener('scroll', this.scrollHandler);
      this.scrollHandler = null;
    }
    // Remove scroll indicator classes
    this.container.classList.remove('md-toolbar-scroll-start', 'md-toolbar-scroll-middle', 'md-toolbar-scroll-end');
  }
  
  private updateScrollIndicators(): void {
    if (!this.buttonsEl) return;
    const { scrollLeft, scrollWidth, clientWidth } = this.buttonsEl;
    const maxScroll = scrollWidth - clientWidth;
    
    // Not scrollable at all — no indicators
    if (maxScroll <= 1) {
      this.container.classList.remove('md-toolbar-scroll-start', 'md-toolbar-scroll-middle', 'md-toolbar-scroll-end');
      return;
    }
    
    const atStart = scrollLeft <= 1;
    const atEnd = scrollLeft >= maxScroll - 1;
    
    this.container.classList.remove('md-toolbar-scroll-start', 'md-toolbar-scroll-middle', 'md-toolbar-scroll-end');
    if (atStart) {
      this.container.classList.add('md-toolbar-scroll-start');
    } else if (atEnd) {
      this.container.classList.add('md-toolbar-scroll-end');
    } else {
      this.container.classList.add('md-toolbar-scroll-middle');
    }
  }
  
  private getButtonPriority(name: string): number {
    const overrides = this.options.priorityOverrides;
    if (overrides[name] !== undefined) return overrides[name];
    return DEFAULT_BUTTON_PRIORITY[name] ?? 2;
  }

  /**
   * Render a toolbar string: `|` separates groups, `||` starts a new row.
   *
   * A row break is a full-width, zero-height item in the wrapping container,
   * so the next row starts on a new line, and is hidden while the "…" toggle
   * is closed. Where the buttons are one line (narrow mode, which scrolls, and
   * the table toolbar, which does not wrap) CSS hides the break and shows the
   * separator rendered beside it instead. Empty rows, and a `||` at either
   * end, are ignored.
   */
  private renderRows(buttonsStr: string, parent: HTMLElement): void {
    const rows = buttonsStr.split('||').filter(row => row.replace(/\|/g, '').trim());

    rows.forEach((row, index) => {
      if (index > 0) {
        const separator = document.createElement('div');
        separator.className = 'md-toolbar-separator md-toolbar-row-separator';
        parent.appendChild(separator);

        const rowBreak = document.createElement('div');
        rowBreak.className = 'md-toolbar-row-break';
        rowBreak.setAttribute('aria-hidden', 'true');
        parent.appendChild(rowBreak);
      }
      this.renderGroups(row, parent);
    });
  }

  private renderGroups(buttonsStr: string, parent: HTMLElement): void {
    const groups = buttonsStr.split('|').map(g => g.trim()).filter(Boolean);

    groups.forEach((group, index) => {
      const groupEl = document.createElement('div');
      groupEl.className = 'md-toolbar-group';
      
      const buttons = group.split(' ').filter(Boolean);
      let groupMinPriority = 2;
      buttons.forEach(buttonName => {
        const buttonEl = this.createButton(buttonName);
        if (buttonEl) {
          const priority = this.getButtonPriority(buttonName);
          buttonEl.setAttribute('data-priority', String(priority));
          if (priority < groupMinPriority) groupMinPriority = priority;
          groupEl.appendChild(buttonEl);
          this.buttonElements.set(buttonName, buttonEl);
        }
      });
      
      // Mark group with its highest priority (lowest number)
      groupEl.setAttribute('data-priority', String(groupMinPriority));
      parent.appendChild(groupEl);
      
      // Add separator except after last group
      if (index < groups.length - 1) {
        const separator = document.createElement('div');
        separator.className = 'md-toolbar-separator';
        parent.appendChild(separator);
      }
    });
  }
  
  private createToggleButton(): HTMLElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'md-toolbar-btn md-toolbar-toggle-btn';
    button.setAttribute('data-button', 'togglemore');
    button.title = this.trans('More');
    button.setAttribute('aria-label', this.trans('More'));
    button.appendChild(this.iconSpan('md-toolbar-btn-icon', this.icon('togglemore')));
    
    button.addEventListener('click', (e) => {
      e.preventDefault();
      this.toggleOverflow();
    });
    
    return button;
  }
  
  private toggleOverflow(): void {
    this.setExpanded(!this.state.showMoreButtons);
  }

  /** Whether the "…" toggle is open, showing every row. */
  isExpanded(): boolean {
    return this.state.showMoreButtons;
  }

  /**
   * Open or close the "…" toggle. Calls `onExpandedChange` only when the state
   * changes. Does nothing for a toolbar without the toggle (the table toolbar).
   */
  setExpanded(expanded: boolean): void {
    // Only `true` opens, as for `toolbar_expanded`, so a JavaScript caller's
    // other values compare, and are reported, as the boolean false.
    const next = expanded === true;
    if (this.options.overflowToggle === false || this.state.showMoreButtons === next) return;
    this.state.showMoreButtons = next;
    this.applyExpanded();
    // Collapsing does not resize anything the ResizeObserver watches when every
    // button fits, so check here whether the toggle still has rows to show.
    this.updateToggleVisibility();
    // A focused button that collapsing just hid would drop focus to the page;
    // keep it in the toolbar, on the toggle that can bring the button back.
    const focused = document.activeElement;
    if (!next && focused && this.buttonsEl?.contains(focused) && focused.closest('[inert]')) {
      this.toggleBtn?.focus();
    }
    this.options.onExpandedChange?.(next);
  }

  /** Show the expanded state on the buttons container and the toggle. */
  private applyExpanded(): void {
    const expanded = this.state.showMoreButtons;
    this.buttonsEl?.classList.toggle('md-toolbar-expanded', expanded);
    this.toggleBtn?.classList.toggle('md-toolbar-btn-active', expanded);
    this.toggleBtn?.setAttribute('aria-expanded', String(expanded));
    this.updateHiddenRows();
  }

  /**
   * For each item of the buttons container, whether it is past the first line
   * of buttons: after the first `||`, or wrapped onto a later line. A wrapped
   * item starts at or below the bottom of the first line's first item; items
   * on the same line overlap it, even when centered groups differ in height by
   * a pixel or two. Works whether or not the toggle is open, as clipping does
   * not move anything.
   */
  private itemsPastFirstLine(): Array<{ el: Element; past: boolean }> {
    const items = Array.from(this.buttonsEl?.children ?? []) as HTMLElement[];
    const first = items.find((el) => el.offsetHeight > 0) ?? items[0];
    const top = first?.offsetTop ?? 0;
    const bottom = top + (first?.offsetHeight ?? 0);
    let afterBreak = false;
    return items.map((el) => {
      if (el.classList.contains('md-toolbar-row-break')) afterBreak = true;
      const wrapped = el.offsetTop > top && el.offsetTop >= bottom;
      return { el, past: afterBreak || wrapped };
    });
  }

  /**
   * While the toggle is closed, the lines after the first are clipped from
   * view, but their buttons could still be reached with Tab. Make them inert so
   * the keyboard and assistive technology skip what cannot be seen. Not in
   * narrow mode, where every button scrolls into view.
   */
  private updateHiddenRows(): void {
    if (!this.buttonsEl || this.options.overflowToggle === false) return;
    const hidden = !this.state.showMoreButtons && !this.state.isNarrow;
    this.itemsPastFirstLine().forEach(({ el, past }) => el.toggleAttribute('inert', hidden && past));
  }

  /**
   * Show the toggle while the buttons take more than one line, open or not.
   * Hidden in narrow mode, where the buttons scroll instead, and when every
   * button fits on one line, even if it is open: then it has nothing to show.
   */
  private updateToggleVisibility(): void {
    if (!this.buttonsEl || !this.toggleBtn) return;
    const moreLines = !this.state.isNarrow && this.itemsPastFirstLine().some(({ past }) => past);
    this.toggleBtn.style.display = moreLines ? '' : 'none';
  }
  
  private createButton(name: string): HTMLElement | null {
    // Check for custom button first
    const customSpec = this.options.customButtons.get(name);
    if (customSpec) {
      return this.createCustomButton(name, customSpec);
    }
    
    // Built-in buttons
    switch (name.toLowerCase()) {
      case 'bold':
        return this.createActionButton('bold', this.icon('bold'), this.trans('Bold'), () => {
          this.tiptap?.chain().focus().toggleBold().run();
        }, () => this.tiptap?.isActive('bold') ?? false);
        
      case 'italic':
        return this.createActionButton('italic', this.icon('italic'), this.trans('Italic'), () => {
          this.tiptap?.chain().focus().toggleItalic().run();
        }, () => this.tiptap?.isActive('italic') ?? false);
        
      case 'underline':
        return this.createActionButton('underline', this.icon('underline'), this.trans('Underline'), () => {
          this.tiptap?.chain().focus().toggleUnderline().run();
        }, () => this.tiptap?.isActive('underline') ?? false);
        
      case 'strikethrough':
        return this.createActionButton('strikethrough', this.icon('strikethrough'), this.trans('Strikethrough'), () => {
          this.tiptap?.chain().focus().toggleStrike().run();
        }, () => this.tiptap?.isActive('strike') ?? false);

      case 'subscript':
        return this.createActionButton('subscript', this.icon('subscript'), this.trans('Subscript'), () => {
          this.tiptap?.chain().focus().toggleSubscript().run();
        }, () => this.tiptap?.isActive('subscript') ?? false);

      case 'superscript':
        return this.createActionButton('superscript', this.icon('superscript'), this.trans('Superscript'), () => {
          this.tiptap?.chain().focus().toggleSuperscript().run();
        }, () => this.tiptap?.isActive('superscript') ?? false);

      case 'hr':
        return this.createActionButton('hr', this.icon('hr'), this.trans('Horizontal rule'), () => {
          this.tiptap?.chain().focus().setHorizontalRule().run();
        });

      case 'blocks':
      case 'formatselect':
        return this.createFormatDropdown();

      case 'styles':
        return this.createStylesDropdown();

      case 'table':
        return this.createTableDropdown();

      case 'anchor':
        return this.createActionButton('anchor', this.icon('anchor'), this.trans('Insert anchor'), () => {
          this.openAnchorDialog();
        });

      case 'unlink':
        return this.createActionButton('unlink', this.icon('unlink'), this.trans('Unlink'), () => {
          this.tiptap?.chain().focus().unsetLink().run();
        }, () => this.tiptap?.isActive('link') ?? false);

      case 'bullist':
        return this.createActionButton('bullist', this.icon('bullist'), this.trans('Bullet list'), () => {
          this.tiptap?.chain().focus().toggleBulletList().run();
        }, () => this.tiptap?.isActive('bulletList') ?? false);
        
      case 'numlist':
        return this.createActionButton('numlist', this.icon('numlist'), this.trans('Numbered list'), () => {
          this.tiptap?.chain().focus().toggleOrderedList().run();
        }, () => this.tiptap?.isActive('orderedList') ?? false);
        
      case 'outdent':
        return this.createActionButton('outdent', this.icon('outdent'), this.trans('Decrease indent'), () => {
          this.tiptap?.chain().focus().outdentSelection().run();
        });

      case 'indent':
        return this.createActionButton('indent', this.icon('indent'), this.trans('Increase indent'), () => {
          this.tiptap?.chain().focus().indentSelection().run();
        });
        
      case 'blockquote':
        return this.createActionButton('blockquote', this.icon('blockquote'), this.trans('Blockquote'), () => {
          this.tiptap?.chain().focus().toggleBlockquote().run();
        }, () => this.tiptap?.isActive('blockquote') ?? false);
        
      case 'fontfamily':
        return this.createFontFamilyDropdown();
        
      case 'fontsize':
        return this.createFontSizeDropdown();
        
      case 'lineheight':
        return this.createLineHeightDropdown();
        
      case 'alignleft':
        return this.createActionButton('alignleft', this.icon('alignleft'), this.trans('Align left'), () => {
          this.tiptap?.chain().focus().setTextAlign('left').run();
        }, () => this.tiptap?.isActive({ textAlign: 'left' }) ?? false);
        
      case 'aligncenter':
        return this.createActionButton('aligncenter', this.icon('aligncenter'), this.trans('Align center'), () => {
          this.tiptap?.chain().focus().setTextAlign('center').run();
        }, () => this.tiptap?.isActive({ textAlign: 'center' }) ?? false);
        
      case 'alignright':
        return this.createActionButton('alignright', this.icon('alignright'), this.trans('Align right'), () => {
          this.tiptap?.chain().focus().setTextAlign('right').run();
        }, () => this.tiptap?.isActive({ textAlign: 'right' }) ?? false);
        
      case 'alignjustify':
        return this.createActionButton('alignjustify', this.icon('alignjustify'), this.trans('Justify'), () => {
          this.tiptap?.chain().focus().setTextAlign('justify').run();
        }, () => this.tiptap?.isActive({ textAlign: 'justify' }) ?? false);
        
      case 'forecolor':
        return this.createColorPicker('forecolor', this.trans('Text color'), (color) => {
          this.tiptap?.chain().focus().setColor(color).run();
        }, () => {
          // The inline color, and the lines' and links' own color.
          this.tiptap?.chain().focus().unsetColor().unsetBlockColor().unsetLinkColor().run();
        });

      case 'backcolor':
        return this.createColorPicker('backcolor', this.trans('Background color'), (color) => {
          this.tiptap?.chain().focus().setHighlight({ color }).run();
        }, () => {
          this.tiptap?.chain().focus().unsetHighlight().run();
        });
        
      case 'removeformat':
        return this.createActionButton('removeformat', this.icon('removeformat'), this.trans('Remove formatting'), () => {
          this.tiptap?.chain().focus().unsetAllMarks().clearNodes().run();
        });
        
      case 'copy':
        return this.createActionButton('copy', this.icon('copy'), this.trans('Copy'), () => {
          document.execCommand('copy');
        });
        
      case 'cut':
        return this.createActionButton('cut', this.icon('cut'), this.trans('Cut'), () => {
          document.execCommand('cut');
        });
        
      case 'paste':
        return this.createActionButton('paste', this.icon('paste'), this.trans('Paste'), () => {
          void this.pasteFromClipboard();
        });
        
      case 'pastemarkdown': {
        const button = this.createActionButton(
          'pastemarkdown',
          this.icon('pastemarkdown'),
          this.pasteMarkdownTooltip(),
          () => {
            this.options.editor.setPasteMarkdown(!this.options.editor.isPasteMarkdownEnabled());
          },
          () => this.options.editor.isPasteMarkdownEnabled()
        );
        // A mode left on by mistake changes every paste, so say so to assistive
        // technology as well as visually.
        button.setAttribute('aria-pressed', String(this.options.editor.isPasteMarkdownEnabled()));
        // The tooltip states the mode, so give the button a stable name of its own.
        button.setAttribute('aria-label', this.trans('Paste Markdown'));
        return button;
      }

      case 'pastetext': {
        const on = this.options.editor.isPasteAsTextEnabled();
        const button = this.createActionButton(
          'pastetext',
          this.icon('pastetext'),
          this.pasteAsTextTooltip(on),
          () => {
            this.options.editor.execCommand('mceTogglePlainTextPaste');
          },
          () => this.options.editor.isPasteAsTextEnabled()
        );
        // As pastemarkdown: the state for assistive technology too, and a stable
        // name, since the tooltip states the mode. Pressed from the start when on.
        button.classList.toggle('md-toolbar-btn-active', on);
        button.setAttribute('aria-pressed', String(on));
        button.setAttribute('aria-label', this.trans('Paste as text'));
        return button;
      }
        
      case 'selectall':
        return this.createActionButton('selectall', this.icon('selectall'), this.trans('Select all'), () => {
          this.options.editor.execCommand('SelectAll');
        });

      case 'print':
        return this.createActionButton('print', this.icon('print'), this.trans('Print'), () => {
          this.options.editor.execCommand('mcePrint');
        });

      case 'formatpainter': {
        const button = this.createActionButton('formatpainter', this.icon('formatpainter'), this.trans('Format painter'), (event) => {
          const tiptap = this.tiptap;
          if (!tiptap) return;
          // A double-click arrives as a click and then a click with detail 2: the
          // first turns the painter on for one selection, the second keeps it on.
          // The keyboard clicks with detail 0, which counts as one click.
          if (event.detail === 2) {
            tiptap.chain().focus().startFormatPainter({ sticky: true }).run();
          } else if (event.detail < 2) {
            this.options.editor.execCommand('mceToggleFormatPainter');
          }
        }, () => (this.tiptap ? isFormatPainterActive(this.tiptap.state) : false));
        button.setAttribute('aria-pressed', 'false');
        return button;
      }

      case 'visualblocks': {
        const button = this.createActionButton('visualblocks', this.icon('visualblocks'), this.trans('Show blocks'), () => {
          this.options.editor.execCommand('mceVisualBlocks');
        }, () => this.options.editor.isVisualBlocksEnabled());
        // Pressed from the start when it starts on, not only after the next state update.
        const on = this.options.editor.isVisualBlocksEnabled();
        button.classList.toggle('md-toolbar-btn-active', on);
        button.setAttribute('aria-pressed', String(on));
        return button;
      }

      case 'undo':
        return this.createActionButton('undo', this.icon('undo'), this.trans('Undo'), () => {
          this.tiptap?.chain().focus().undo().run();
        });
        
      case 'redo':
        return this.createActionButton('redo', this.icon('redo'), this.trans('Redo'), () => {
          this.tiptap?.chain().focus().redo().run();
        });
        
      case 'image':
        // The basic editor has no images. Pressed while an image is selected,
        // which the button then edits.
        if (this.options.editor.isBasicEditor()) return null;
        return this.createActionButton('image', this.icon('image'), this.trans('Insert image'), () => {
          this.options.editor.execCommand('mceImage');
        }, () => this.imageSelected());
        
      case 'media':
        // A video goes in as a linked thumbnail, and the basic editor has no images.
        if (this.options.editor.isBasicEditor()) return null;
        return this.createActionButton('media', this.icon('media'), this.trans('Insert video'), () => {
          this.options.editor.execCommand('mceMedia');
        });

      case 'charmap':
        return this.createActionButton('charmap', this.icon('charmap'), this.trans('Special character'), () => {
          this.openCharMap();
        });
        
      case 'emoticons':
        return this.createActionButton('emoticons', this.icon('emoticons'), this.trans('Emoticons'), () => {
          this.openEmojiPicker();
        });
        
      case 'fullscreen':
        return this.createActionButton('fullscreen', this.icon('fullscreen'), this.trans('Fullscreen'), () => {
          this.toggleFullscreen();
        }, () => this.state.isFullscreen);
        
      case 'preview':
        return this.createActionButton('preview', this.icon('preview'), this.trans('Preview'), () => {
          this.openPreview();
        });
        
      case 'code':
        return this.createActionButton('code', this.icon('code'), this.trans('Source code'), () => {
          this.openSourceCode();
        });
        
      case 'link':
        return this.createActionButton('link', this.icon('link'), this.trans('Insert link'), () => {
          this.openLinkDialog();
        }, () => this.tiptap?.isActive('link') ?? false);
        
      case 'codesample':
        return this.createActionButton('codesample', this.icon('codesample'), this.trans('Code sample'), () => {
          this.tiptap?.chain().focus().toggleCodeSample().run();
        }, () => this.tiptap?.isActive('codeBlock') ?? false);
        
      case 'ltr':
        return this.createActionButton('ltr', this.icon('ltr'), this.trans('Left to right'), () => {
          this.tiptap?.chain().focus().setTextDirection('ltr').run();
        });
        
      case 'rtl':
        return this.createActionButton('rtl', this.icon('rtl'), this.trans('Right to left'), () => {
          this.tiptap?.chain().focus().setTextDirection('rtl').run();
        });
        
      case 'searchreplace':
        return this.createActionButton('searchreplace', this.icon('searchreplace'), this.trans('Find and replace'), () => {
          this.openSearchReplace();
        });
        
      case 'speechtotext': {
        if (this.options.config.speech_to_text === false) return null;
        if (!isSpeechRecognitionSupported()) {
          const btn = this.createActionButton('speechtotext', this.icon('speechtotext'), this.trans('Speech to text is not supported in this browser'), () => {});
          btn.classList.add('md-toolbar-btn-disabled');
          btn.setAttribute('aria-disabled', 'true');
          return btn;
        }
        return this.createActionButton('speechtotext', this.icon('speechtotext'), this.trans('Speech to Text'), () => {
          this.openSpeechToText();
        });
      }

      case 'dictate': {
        if (this.options.config.speech_to_text === false) return null;
        if (!isSpeechRecognitionSupported()) {
          const btn = this.createActionButton('dictate', this.icon('dictate'), this.trans('Speech to text is not supported in this browser'), () => {});
          btn.classList.add('md-toolbar-btn-disabled');
          btn.setAttribute('aria-disabled', 'true');
          return btn;
        }
        return this.createActionButton('dictate', this.icon('dictate'), this.trans('Dictate'), () => {
          this.toggleDictation();
        });
      }
        
      case 'template':
        return this.createTemplateDropdown();
        
      default: {
        const tableControl = this.createTableControl(name.toLowerCase());
        if (tableControl) return tableControl;
        console.warn(`Unknown toolbar button: ${name}`);
        return null;
      }
    }
  }

  /**
   * A table toolbar button: one of TABLE_ACTIONS, or a cell style control
   * (vertical alignment, border width, border style, background and border
   * color). Null for a name that is neither.
   */
  private createTableControl(name: string): HTMLElement | null {
    const editor = this.options.editor;
    const config = this.options.config;
    const t = this.trans;
    const applyCellStyle = (property: string, value: string) => {
      editor.execCommand('mceTableApplyCellStyle', false, { [property]: value });
    };
    let property: string;

    // Own keys only: `constructor` is not a table button.
    const action = Object.prototype.hasOwnProperty.call(TABLE_ACTIONS, name) ? TABLE_ACTIONS[name] : undefined;
    if (action) {
      const button = this.createActionButton(name, this.icon(name), t(action.label), () => runTableAction(editor, action));
      this.tableControls.push({ button: button as HTMLButtonElement, command: action.command, action });
      return button;
    }

    let control: HTMLElement;
    switch (name) {
      case 'tablecellvalign':
        property = 'vertical-align';
        control = this.createIconDropdown(name, t('Cell vertical alignment'), [
          { label: t('None'), value: '' },
          { label: t('Top'), value: 'top' },
          { label: t('Middle'), value: 'middle' },
          { label: t('Bottom'), value: 'bottom' },
        ], (value) => applyCellStyle('vertical-align', value));
        break;
      case 'tablecellborderwidth':
        property = 'border-width';
        control = this.createIconDropdown(name, t('Cell border width'), [
          { label: t('Clear'), value: '' },
          ...(config.table_border_widths ?? DEFAULT_TABLE_BORDER_WIDTHS).map(({ title, value }) => ({ label: t(title), value })),
        ], (value) => applyCellStyle('border-width', value));
        break;
      case 'tablecellborderstyle':
        property = 'border-style';
        control = this.createIconDropdown(name, t('Cell border style'), [
          { label: t('Clear'), value: '' },
          ...(config.table_border_styles ?? BORDER_STYLE_CHOICES.map(([value, title]) => ({ title, value }))).map(
            ({ title, value }) => ({ label: t(title), value })
          ),
        ], (value) => applyCellStyle('border-style', value));
        break;
      case 'tablecellbackgroundcolor':
        property = 'background-color';
        control = this.createColorPicker(name, t('Cell background color'), (color) => applyCellStyle('background-color', color), () =>
          applyCellStyle('background-color', '')
        );
        break;
      case 'tablecellbordercolor':
        property = 'border-color';
        control = this.createColorPicker(name, t('Cell border color'), (color) => applyCellStyle('border-color', color), () =>
          applyCellStyle('border-color', '')
        );
        break;
      default:
        return null;
    }
    const button = control.querySelector('button') as HTMLButtonElement;
    this.tableControls.push({ button, command: 'mceTableApplyCellStyle', probe: { [property]: '' } });
    return control;
  }

  /** A dropdown whose face is the button's icon rather than a word; the tooltip names it. */
  private createIconDropdown(
    name: string,
    tooltip: string,
    options: Array<{ label: string; value: string }>,
    onSelect: (value: string) => void
  ): HTMLElement {
    const dropdown = this.createDropdown(name, tooltip, options, (option) => onSelect(option.value));
    const label = dropdown.querySelector('.md-toolbar-dropdown-label') as HTMLElement;
    label.replaceChildren(this.iconSpan(`md-toolbar-btn-icon md-icon-${name}`, this.icon(name)));
    dropdown.querySelector('button')?.setAttribute('aria-label', tooltip);
    return dropdown;
  }
  
  private createActionButton(
    name: string,
    icon: string,
    tooltip: string,
    onClick: (event: MouseEvent) => void,
    isActive?: () => boolean
  ): HTMLElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'md-toolbar-btn';
    button.setAttribute('data-button', name);
    button.title = tooltip;
    button.appendChild(this.iconSpan(`md-toolbar-btn-icon md-icon-${name}`, icon));

    button.addEventListener('click', (e) => {
      e.preventDefault();
      onClick(e);
      this.updateButtonStates();
    });
    
    if (isActive) {
      button.setAttribute('data-has-active', 'true');
    }

    return button;
  }

  /** Whether the selection is an image, which the image button then edits. */
  private imageSelected(): boolean {
    const selection = this.tiptap?.state.selection;
    return selection instanceof NodeSelection && selection.node.type.name === 'image';
  }

  /** Tooltip for the paste-as-text toggle, which states the mode it is in. */
  private pasteAsTextTooltip(enabled: boolean): string {
    return enabled ? this.trans('Paste as text: on') : this.trans('Paste as text: off');
  }

  /** Tooltip for the Markdown-paste toggle, which states the mode it is in. */
  private pasteMarkdownTooltip(enabled = this.options.editor.isPasteMarkdownEnabled()): string {
    return enabled ? this.trans('Paste Markdown: on') : this.trans('Paste Markdown: off');
  }

  /**
   * Paste clipboard contents into the editor.
   *
   * `document.execCommand('paste')` is deprecated and blocked by every modern
   * browser (a page is not allowed to silently read the clipboard), so we use
   * the async Clipboard API instead. It prompts the user for clipboard-read
   * permission on first use. We focus the editor *before* awaiting the read —
   * the Clipboard API rejects with "Document is not focused" if the page has
   * lost focus, and focusing first also restores the editor selection so the
   * content lands where the cursor was. HTML is preferred when the clipboard
   * provides it; otherwise we fall back to plain text.
   *
   * Note: some browsers (notably Firefox) block clipboard reads from web pages
   * by default; in that case nothing can be pasted programmatically and the
   * user must use Ctrl/Cmd+V, which the engine handles directly.
   */
  private async pasteFromClipboard(): Promise<void> {
    if (!this.tiptap) {
      return;
    }

    // Restore focus/selection to the editor up front (also satisfies the
    // Clipboard API's "document must be focused" requirement).
    this.tiptap.commands.focus();

    const clipboard = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
    if (!clipboard || (typeof clipboard.read !== 'function' && typeof clipboard.readText !== 'function')) {
      console.warn('[html-editor] Paste button: the Clipboard API is unavailable. Use Ctrl/Cmd+V instead.');
      return;
    }

    let html: string | null = null;
    let text: string | null = null;

    try {
      // Prefer the richer read() so we can keep HTML formatting when present.
      if (typeof clipboard.read === 'function') {
        const items = await clipboard.read();
        for (const item of items) {
          if (item.types.includes('text/html')) {
            html = await (await item.getType('text/html')).text();
          }
          // Read the plain text too, not just when HTML is absent: Markdown mode
          // works from it, and editors put highlighted HTML beside the source.
          if (item.types.includes('text/plain') && text === null) {
            text = await (await item.getType('text/plain')).text();
          }
        }
      }
    } catch (err) {
      // read() can reject (no HTML on clipboard, or read() unsupported on this
      // browser) — fall back to readText() below. Genuine permission denials
      // are surfaced by the readText() catch.
      console.debug('[html-editor] clipboard.read() failed, falling back to readText():', err);
    }

    if (html === null && text === null) {
      try {
        if (typeof clipboard.readText === 'function') {
          text = await clipboard.readText();
        }
      } catch (err) {
        // Permission denied or unsupported — nothing we can do programmatically.
        console.warn('[html-editor] Paste button: clipboard read was blocked by the browser. Use Ctrl/Cmd+V instead.', err);
        return;
      }
    }

    // In paste-as-text mode the button behaves like Ctrl+V does: the plain text,
    // or the HTML's text when it has none (or only whitespace).
    if (this.options.editor.isPasteAsTextEnabled()) {
      const plain = text?.trim() ? text : html !== null ? clipboardHtmlText(html, this.tiptap.schema) : '';
      if (plain.trim()) pastePlainText(this.tiptap.view, plain);
      this.updateButtonStates();
      return;
    }

    // In Markdown mode the button behaves like Ctrl+V does: the plain text is
    // the Markdown, and the clipboard's HTML is ignored.
    // `text.trim()`, so whitespace-only plain text is not treated as Markdown
    // and the clipboard's HTML is still used — as it is for Ctrl+V.
    if (this.options.editor.isPasteMarkdownEnabled() && text?.trim()) {
      if (pasteMarkdownText(this.tiptap.view, text)) {
        this.updateButtonStates();
        return;
      }
      // Not converted (a code block, or too expensive): paste it as plain text.
      // ProseMirror's own path splits lines into blocks and keeps the text
      // literal, which `insertContent` would not — it reads a string as HTML.
      this.tiptap.view.pasteText(text);
      this.updateButtonStates();
      return;
    }

    // Clipboard HTML is wrapped in document scaffolding (a <meta charset> tag
    // and Start/EndFragment comments) that ProseMirror does not parse cleanly;
    // strip it down to the actual fragment before inserting.
    const content = html !== null ? this.extractClipboardFragment(html) : text;
    if (!content) {
      return;
    }

    // LINK_ESCAPE_META: as with Ctrl+V, content ending in a link must not
    // leave the caret inside it for what is typed next.
    this.tiptap.chain().focus().insertContent(content).setMeta(LINK_ESCAPE_META, true).run();
    this.updateButtonStates();
  }

  /**
   * Reduce a raw `text/html` clipboard payload to the meaningful fragment:
   * unwrap the `<html>/<body>` scaffolding browsers add and drop the
   * `<!--StartFragment-->`/`<!--EndFragment-->` markers and leading `<meta>`.
   */
  private extractClipboardFragment(html: string): string {
    const start = html.indexOf('<!--StartFragment-->');
    const end = html.indexOf('<!--EndFragment-->');
    if (start !== -1 && end !== -1) {
      return html.slice(start + '<!--StartFragment-->'.length, end).trim();
    }

    const bodyMatch = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(html);
    if (bodyMatch) {
      return bodyMatch[1].trim();
    }

    // No scaffolding — just strip any leading <meta>/<html> noise.
    return html.replace(/^\s*<meta[^>]*>/i, '').trim();
  }

  private createCustomButton(name: string, spec: ToolbarButtonSpec): HTMLElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'md-toolbar-btn md-toolbar-btn-custom';
    button.setAttribute('data-button', name);
    
    if (spec.tooltip) {
      button.title = spec.tooltip;
    }
    
    if (spec.icon) {
      const iconEl = this.customIconElement(spec.icon);
      if (iconEl) {
        button.appendChild(iconEl);
      } else {
        const img = document.createElement('img');
        img.src = spec.icon;
        img.className = 'md-toolbar-btn-icon-img';
        button.appendChild(img);
      }
    } else if (spec.text) {
      const text = document.createElement('span');
      text.className = 'md-toolbar-btn-text';
      text.textContent = spec.text;
      button.appendChild(text);
      // As wide as its label, on one line, not a square that wraps it.
      button.classList.add('md-toolbar-btn-labelled');
    }
    
    const api = {
      isEnabled: () => !button.disabled,
      setEnabled: (enabled: boolean) => { button.disabled = !enabled; },
      isActive: () => button.classList.contains('md-toolbar-btn-active'),
      setActive: (active: boolean) => {
        button.classList.toggle('md-toolbar-btn-active', active);
      },
    };
    
    if (spec.onSetup) {
      spec.onSetup(api);
    }
    
    if (spec.onAction) {
      button.addEventListener('click', (e) => {
        e.preventDefault();
        spec.onAction!(api);
      });
    }
    
    return button;
  }
  
  // Both font dropdowns go through execCommand rather than calling TipTap
  // directly, so they inherit its rule for where the font is stored: on the
  // block node when the cursor sits in an empty block (persistent), as an
  // inline mark otherwise. Calling setFontFamily/setFontSize here would leave a
  // stored mark that ProseMirror drops the moment the selection moves — i.e.
  // picking a font in an empty message body would silently do nothing.
  private createFontFamilyDropdown(): HTMLElement {
    const fonts = parseFontFormats(this.options.config.font_family_formats ?? defaultFontNames);
    return this.createDropdown('fontfamily', this.trans('Font'), fonts, (font) => {
      this.options.editor.execCommand('fontname', false, font.value);
    }, () => this.options.editor.getFontFamily(), (value) => {
      if (!value) return '';
      const normalized = normalizeFontStack(value);
      const match = fonts.find(f => normalizeFontStack(f.value) === normalized);
      // An unconfigured font (pasted from elsewhere) still has a usable name:
      // show its first family rather than falling back to the generic word.
      return match?.label ?? firstFamilyOf(value);
    });
  }

  private createFontSizeDropdown(): HTMLElement {
    const sizes = parseFontSizes(this.options.config.font_size_formats ?? '8pt 9pt 10pt 12pt 14pt 18pt 24pt 36pt');
    const options = sizes.map(s => ({ label: s, value: s }));
    return this.createDropdown('fontsize', this.trans('Font size'), options, (size) => {
      this.options.editor.execCommand('fontsize', false, size.value);
    }, () => this.options.editor.getFontSize(), (value) => value);
  }
  
  private createLineHeightDropdown(): HTMLElement {
    const heights = [
      { label: '1', value: '1' },
      { label: '1.2', value: '1.2' },
      { label: '1.4', value: '1.4' },
      { label: '1.6', value: '1.6' },
      { label: '2', value: '2' },
    ];
    return this.createDropdown('lineheight', this.trans('Line height'), heights, (height) => {
      this.tiptap?.chain().focus().setLineHeight(height.value).run();
    });
  }
  
  private createTemplateDropdown(): HTMLElement {
    const templates = this.options.config.templates ?? [];
    const options = templates.map(t => ({
      label: t.title,
      value: t.content,
      description: t.description,
    }));
    
    return this.createDropdown('template', this.trans('Templates'), options, (selected) => {
      // Go through the public insertContent() rather than the TipTap chain so
      // template HTML gets the same import pass as setContent() — tag-slash
      // repair and blank-line normalization.
      this.options.editor.focus();
      this.options.editor.insertContent(selected.value);
      const matched = templates.find(t => t.content === selected.value);
      if (matched) {
        this.options.editor.fire('templatechange', matched);
      }
    });
  }

  private createFormatDropdown(): HTMLElement {
    const spec = this.options.config.block_formats ?? DEFAULT_BLOCK_FORMATS;
    const options = spec.split(';').map(entry => {
      const [label, value] = entry.split('=');
      return { label: this.trans(label.trim()), value: (value ?? label).trim().toLowerCase() };
    }).filter(o => o.value);

    return this.createDropdown('blocks', this.trans('Format'), options, (option) => {
      const chain = this.tiptap?.chain().focus();
      if (!chain) return;
      const m = /^h([1-6])$/.exec(option.value);
      if (m) {
        chain.toggleHeading({ level: Number(m[1]) as 1 | 2 | 3 | 4 | 5 | 6 }).run();
      } else {
        chain.setParagraph().run();
      }
    }, () => {
      for (let level = 1; level <= 6; level++) {
        if (this.tiptap?.isActive('heading', { level })) return `h${level}`;
      }
      return this.tiptap?.isActive('paragraph') ? 'p' : '';
    });
  }

  private getStyleFormats(): StyleFormat[] {
    return this.options.config.style_formats ?? DEFAULT_STYLE_FORMATS;
  }

  /**
   * Palette for a color picker. `color_map_foreground` / `color_map_background`
   * override the shared `color_map`, which in turn overrides the built-in
   * default for that picker. Text and highlight have different defaults: the
   * pale tints that work as highlights are unreadable as font colors.
   */
  private getColors(name: string): ColorOption[] {
    const { color_map, color_map_foreground, color_map_background, table_background_color_map, table_border_color_map } =
      this.options.config;
    if (name === 'tablecellbackgroundcolor' || name === 'tablecellbordercolor') {
      const map = (name === 'tablecellbackgroundcolor' ? table_background_color_map : table_border_color_map) ?? color_map;
      if (map) return parseColorMap(map);
      return name === 'tablecellbordercolor' ? DEFAULT_FORECOLORS : DEFAULT_BACKCOLORS;
    }
    const specific = name === 'forecolor' ? color_map_foreground : color_map_background;
    const map = specific ?? color_map;

    if (map) return parseColorMap(map);

    return name === 'forecolor' ? DEFAULT_FORECOLORS : DEFAULT_BACKCOLORS;
  }

  private createStylesDropdown(): HTMLElement {
    const formats = this.getStyleFormats();
    const options = formats.map((f, i) => ({ label: f.title, value: String(i) }));

    return this.createDropdown('styles', this.trans('Styles'), options, (option) => {
      const fmt = formats[Number(option.value)];
      if (fmt) this.applyStyleFormat(fmt);
    });
  }

  /**
   * Apply a StyleFormat to the current selection. Block elements map to
   * heading/paragraph; color and background map to the existing Color /
   * Highlight marks; classes map to the InlineStyle textStyle class.
   * (Arbitrary element wrapping from CKEditor stylesSet is not supported.)
   */
  private applyStyleFormat(fmt: StyleFormat): void {
    const chain = this.tiptap?.chain().focus();
    if (!chain) return;

    const blockEl = fmt.block;
    if (blockEl) {
      const m = /^h([1-6])$/.exec(blockEl);
      if (m) {
        chain.setHeading({ level: Number(m[1]) as 1 | 2 | 3 | 4 | 5 | 6 });
      } else if (blockEl === 'p') {
        chain.setParagraph();
      }
    }

    if (fmt.styles) {
      if (fmt.styles.color) {
        chain.setColor(fmt.styles.color);
      }
      const bg = fmt.styles['background-color'];
      if (bg) {
        chain.setHighlight({ color: bg });
      }
    }

    if (fmt.classes) {
      chain.setInlineClass(fmt.classes);
    }

    chain.run();
  }

  /** The `table` dropdown: TinyMCE's table menu (see TableMenu). */
  private createTableDropdown(): HTMLElement {
    const { wrapper, button } = this.createDropdownShell('table', this.trans('Table'));
    const close = () => {
      menu.element.style.display = 'none';
      wrapper.classList.remove('md-toolbar-dropdown-open');
    };
    const menu = new TableMenu({ editor: this.options.editor, trans: this.trans, withInsert: true, onClose: close });
    menu.element.classList.add('md-toolbar-dropdown-menu');
    menu.element.setAttribute('data-dropdown-menu', 'table');
    menu.element.style.display = 'none';
    this.attachMenu('table', wrapper, button, menu.element, () => menu.refresh());
    return wrapper;
  }

  /**
   * Position a fixed-position menu below its trigger button.
   * Uses getBoundingClientRect so the menu escapes any overflow:hidden ancestor.
   */
  private positionMenu(button: HTMLElement, menu: HTMLElement): void {
    const rect = button.getBoundingClientRect();
    menu.style.top = `${rect.bottom}px`;
    menu.style.left = `${rect.left}px`;
  }
  
  /**
   * @param format When given, the button face shows the value at the cursor
   *   (via getCurrentValue) instead of the static `label`, which becomes the
   *   fallback for when there is no single value to show. See syncDropdownLabels.
   */
  private createDropdown(
    name: string,
    label: string,
    options: Array<{ label: string; value: string; description?: string }>,
    onSelect: (option: { label: string; value: string }) => void,
    getCurrentValue?: () => string,
    format?: (value: string) => string
  ): HTMLElement {
    const { wrapper, button } = this.createDropdownShell(name, label);

    if (format && getCurrentValue) {
      const labelEl = button.querySelector('.md-toolbar-dropdown-label') as HTMLElement;
      this.labelSyncers.push({ labelEl, button, fallback: label, getCurrentValue, format });
    }

    const menu = document.createElement('div');
    menu.className = 'md-toolbar-dropdown-menu';
    menu.setAttribute('data-dropdown-menu', name);
    menu.style.display = 'none';

    options.forEach(option => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'md-toolbar-dropdown-item';
      item.setAttribute('data-value', option.value);
      
      const itemLabel = document.createElement('span');
      itemLabel.className = 'md-toolbar-dropdown-item-label';
      itemLabel.textContent = option.label;
      item.appendChild(itemLabel);
      if (option.description) {
        const desc = document.createElement('span');
        desc.className = 'md-toolbar-dropdown-item-desc';
        desc.textContent = option.description;
        item.appendChild(desc);
      }
      
      // Apply font preview for font family dropdown
      if (name === 'fontfamily') {
        item.style.fontFamily = option.value;
      }
      
      item.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        onSelect(option);
        menu.style.display = 'none';
        wrapper.classList.remove('md-toolbar-dropdown-open');
      });
      
      menu.appendChild(item);
    });

    // Mark the value at the cursor as selected when the menu opens
    this.attachMenu(name, wrapper, button, menu, getCurrentValue && (() => {
      const currentVal = getCurrentValue();
      menu.querySelectorAll('.md-toolbar-dropdown-item').forEach(item => {
        const val = item.getAttribute('data-value');
        item.classList.toggle('md-toolbar-dropdown-item-selected', val === currentVal);
      });
    }));

    return wrapper;
  }

  /** A dropdown's wrapper and trigger button, showing `label`. */
  private createDropdownShell(name: string, label: string): { wrapper: HTMLElement; button: HTMLButtonElement } {
    const wrapper = document.createElement('div');
    wrapper.className = 'md-toolbar-dropdown';
    wrapper.setAttribute('data-dropdown', name);

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'md-toolbar-dropdown-btn';
    button.title = label;
    const labelEl = document.createElement('span');
    labelEl.className = 'md-toolbar-dropdown-label';
    labelEl.textContent = label;
    button.append(labelEl, this.dropdownArrow());
    return { wrapper, button };
  }

  /**
   * Make `button` open and close `menu`, a fixed-position menu portaled to
   * document.body so it escapes any overflow:hidden ancestor. Opening one
   * menu closes the others; `onOpen` runs each time it opens.
   */
  private attachMenu(name: string, wrapper: HTMLElement, button: HTMLElement, menu: HTMLElement, onOpen?: () => void): void {
    if (this.options.menuClassName) menu.classList.add(...this.options.menuClassName.split(/\s+/).filter(Boolean));
    button.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();

      // Close other dropdowns
      this.dropdowns.forEach((dropdown, key) => {
        if (key !== name) {
          dropdown.classList.remove('md-toolbar-dropdown-open', 'md-toolbar-colorpicker-open');
        }
      });
      this.bodyMenus.forEach(m => {
        if (m !== menu) m.style.display = 'none';
      });

      const isOpen = menu.style.display !== 'none';
      menu.style.display = isOpen ? 'none' : 'block';
      wrapper.classList.toggle('md-toolbar-dropdown-open', !isOpen);

      // Position the fixed menu below its trigger button
      if (!isOpen) {
        this.positionMenu(button, menu);
        onOpen?.();
      }
    });

    wrapper.appendChild(button);
    this.addBodyMenu(menu);

    this.dropdowns.set(name, wrapper);
  }

  /**
   * Put `menu` in document.body, inside this toolbar's skin host so the skin's
   * menu rules reach it.
   */
  private addBodyMenu(menu: HTMLElement): void {
    if (!this.menuHost) {
      this.menuHost = createSkinHost(this.options.config.skin);
      document.body.appendChild(this.menuHost);
    }
    this.menuHost.appendChild(menu);
  }

  /** The dropdown and color menus in document.body. */
  private get bodyMenus(): HTMLElement[] {
    return Array.from(this.menuHost?.children ?? []) as HTMLElement[];
  }
  
  private createColorPicker(
    name: string,
    tooltip: string,
    onSelect: (color: string) => void,
    onRemove?: () => void
  ): HTMLElement {
    const wrapper = document.createElement('div');
    wrapper.className = 'md-toolbar-colorpicker';
    wrapper.setAttribute('data-colorpicker', name);

    const defaultPreview = name === 'forecolor' || name === 'tablecellbordercolor' ? '#000' : '#ff0';
    // The text color pickers show an "A"; the table cell pickers their icon.
    const glyph = this.options.iconSet[name] ?? 'A';

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'md-toolbar-btn md-toolbar-colorpicker-btn';
    button.title = tooltip;
    const previewSwatch = document.createElement('span');
    previewSwatch.className = 'md-toolbar-colorpicker-preview';
    previewSwatch.setAttribute('style', `background-color: ${defaultPreview}`);
    button.append(
      this.iconSpan(`md-toolbar-colorpicker-icon md-icon-${name}`, glyph),
      previewSwatch,
      this.dropdownArrow(),
    );

    const menu = document.createElement('div');
    menu.className = 'md-toolbar-colorpicker-menu';
    if (this.options.menuClassName) menu.classList.add(...this.options.menuClassName.split(/\s+/).filter(Boolean));
    // The menu is portaled to document.body, so tag it to keep it addressable
    menu.setAttribute('data-colorpicker-menu', name);
    menu.style.display = 'none';

    const closeMenu = () => {
      menu.style.display = 'none';
      wrapper.classList.remove('md-toolbar-colorpicker-open');
    };

    const setPreview = (color: string) => {
      const preview = button.querySelector('.md-toolbar-colorpicker-preview') as HTMLElement;
      if (preview) {
        preview.style.backgroundColor = color;
      }
    };

    // "Remove color" clears just this mark, unlike removeformat which strips all
    if (onRemove) {
      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'md-toolbar-colorpicker-remove';
      removeBtn.textContent = this.trans('Remove color');

      removeBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        onRemove();
        setPreview(defaultPreview);
        closeMenu();
      });

      menu.appendChild(removeBtn);
    }

    const grid = document.createElement('div');
    grid.className = 'md-toolbar-colorpicker-grid';

    this.getColors(name).forEach(color => {
      const swatch = document.createElement('button');
      swatch.type = 'button';
      swatch.className = 'md-toolbar-colorpicker-swatch';
      swatch.title = color.label ?? color.value;
      swatch.style.backgroundColor = color.value;
      swatch.setAttribute('data-color', color.value);
      
      swatch.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        onSelect(color.value);
        setPreview(color.value);
        closeMenu();
      });

      grid.appendChild(swatch);
    });
    
    // Custom color input
    const customRow = document.createElement('div');
    customRow.className = 'md-toolbar-colorpicker-custom';
    const colorInput = document.createElement('input');
    colorInput.type = 'color';
    colorInput.className = 'md-toolbar-colorpicker-input';
    colorInput.value = '#000000';
    const applyBtn = document.createElement('button');
    applyBtn.type = 'button';
    applyBtn.className = 'md-toolbar-colorpicker-apply';
    applyBtn.textContent = this.trans('Apply');
    customRow.append(colorInput, applyBtn);

    applyBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      onSelect(colorInput.value);
      setPreview(colorInput.value);
      closeMenu();
    });
    
    menu.appendChild(grid);
    menu.appendChild(customRow);
    
    button.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      
      // Close other dropdowns
      this.dropdowns.forEach((dropdown, key) => {
        if (key !== name) {
          dropdown.classList.remove('md-toolbar-dropdown-open', 'md-toolbar-colorpicker-open');
        }
      });
      this.bodyMenus.forEach(m => {
        if (m !== menu) m.style.display = 'none';
      });
      
      const isOpen = menu.style.display !== 'none';
      menu.style.display = isOpen ? 'none' : 'block';
      wrapper.classList.toggle('md-toolbar-colorpicker-open', !isOpen);

      // Position the fixed menu below its trigger button
      if (!isOpen) {
        this.positionMenu(button, menu);
      }
    });
    
    wrapper.appendChild(button);
    this.addBodyMenu(menu);

    this.dropdowns.set(name, wrapper);
    
    return wrapper;
  }
  
  private bindEvents(): void {
    // Remove any previously bound handlers
    this.unbindEvents();

    // Close dropdowns when clicking outside
    this.boundClickHandler = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      const inDropdown = target.closest('.md-toolbar-dropdown, .md-toolbar-colorpicker');
      const inBodyMenu = !!this.menuHost?.contains(target);
      if (!inDropdown && !inBodyMenu) {
        this.closeAllDropdowns();
      }
    };
    document.addEventListener('click', this.boundClickHandler);

    if (this.options.shortcuts === false) return;
    
    // Keyboard shortcuts.
    //
    // Only bind shortcuts that TipTap does NOT already provide. Bold (Mod-b),
    // Italic (Mod-i), Underline (Mod-u) and History (Mod-z / Mod-y) are bound
    // natively by their TipTap extensions on the editor DOM. ProseMirror calls
    // preventDefault on those keys but does NOT stopPropagation, so the event
    // still bubbles up to this document-level listener. Re-running the command
    // here therefore applied it a *second* time — toggling the mark TipTap had
    // just applied straight back off (net no-op for Ctrl+B/I/U), and undoing
    // twice for Ctrl+Z. Delegating to TipTap is the fix. Search/Replace has no
    // native binding, so Mod-f stays here.
    this.boundKeydownHandler = (e: KeyboardEvent) => {
      if (!this.tiptap?.isFocused) return;

      const isMod = e.ctrlKey || e.metaKey;

      if (isMod && e.key === 'f') {
        e.preventDefault();
        this.openSearchReplace();
      }

      // Ctrl+P (Cmd+P on macOS, where Ctrl+P moves the cursor up a line)
      // prints the content rather than the whole page, as TinyMCE's Meta+P
      // does. Only with a print button, so a toolbar without one keeps the
      // browser's own print. The P key by its position as well as its letter,
      // as the browser's shortcut is, for layouts where it types another
      // letter. Not when the host already handled the key, nor on auto-repeat.
      const printMod = isMacOS() ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
      const isP = e.key.toLowerCase() === 'p' || e.code === 'KeyP';
      if (printMod && isP && !e.shiftKey && !e.altKey && !e.repeat && !e.defaultPrevented && this.buttonElements.has('print')) {
        e.preventDefault();
        this.options.editor.execCommand('mcePrint');
      }
    };
    document.addEventListener('keydown', this.boundKeydownHandler);
  }

  private unbindEvents(): void {
    if (this.boundClickHandler) {
      document.removeEventListener('click', this.boundClickHandler);
      this.boundClickHandler = null;
    }
    if (this.boundKeydownHandler) {
      document.removeEventListener('keydown', this.boundKeydownHandler);
      this.boundKeydownHandler = null;
    }
  }
  
  /** Close every open dropdown and color menu. */
  closeMenus(): void {
    this.closeAllDropdowns();
  }

  /** Bring the buttons' active and enabled states up to date now, rather than on the next tick. */
  refreshState(): void {
    this.updateButtonStates();
  }

  private closeAllDropdowns(): void {
    this.dropdowns.forEach(dropdown => {
      dropdown.classList.remove('md-toolbar-dropdown-open', 'md-toolbar-colorpicker-open');
    });
    this.bodyMenus.forEach(menu => {
      menu.style.display = 'none';
    });
  }
  
  private startStateUpdates(): void {
    // Update button states periodically
    this.updateInterval = setInterval(() => {
      this.updateButtonStates();
    }, 100);
  }
  
  private updateButtonStates(): void {
    if (this.options.isVisible && !this.options.isVisible()) return;
    this.buttonElements.forEach((button, name) => {
      if (button.getAttribute('data-has-active') !== 'true') return;
      
      let isActive = false;
      
      switch (name) {
        case 'bold':
          isActive = this.tiptap?.isActive('bold') ?? false;
          break;
        case 'italic':
          isActive = this.tiptap?.isActive('italic') ?? false;
          break;
        case 'underline':
          isActive = this.tiptap?.isActive('underline') ?? false;
          break;
        case 'strikethrough':
          isActive = this.tiptap?.isActive('strike') ?? false;
          break;
        case 'subscript':
          isActive = this.tiptap?.isActive('subscript') ?? false;
          break;
        case 'superscript':
          isActive = this.tiptap?.isActive('superscript') ?? false;
          break;
        case 'unlink':
          isActive = this.tiptap?.isActive('link') ?? false;
          break;
        case 'bullist':
          isActive = this.tiptap?.isActive('bulletList') ?? false;
          break;
        case 'numlist':
          isActive = this.tiptap?.isActive('orderedList') ?? false;
          break;
        case 'blockquote':
          isActive = this.tiptap?.isActive('blockquote') ?? false;
          break;
        case 'alignleft':
          isActive = this.tiptap?.isActive({ textAlign: 'left' }) ?? false;
          break;
        case 'aligncenter':
          isActive = this.tiptap?.isActive({ textAlign: 'center' }) ?? false;
          break;
        case 'alignright':
          isActive = this.tiptap?.isActive({ textAlign: 'right' }) ?? false;
          break;
        case 'alignjustify':
          isActive = this.tiptap?.isActive({ textAlign: 'justify' }) ?? false;
          break;
        case 'link':
          isActive = this.tiptap?.isActive('link') ?? false;
          break;
        case 'image':
          isActive = this.imageSelected();
          break;
        case 'codesample':
          isActive = this.tiptap?.isActive('codeBlock') ?? false;
          break;
        case 'fullscreen':
          isActive = this.state.isFullscreen;
          break;
        case 'formatpainter':
          isActive = this.tiptap ? isFormatPainterActive(this.tiptap.state) : false;
          if (button.getAttribute('aria-pressed') !== String(isActive)) {
            button.setAttribute('aria-pressed', String(isActive));
          }
          break;
        case 'visualblocks':
          isActive = this.options.editor.isVisualBlocksEnabled();
          if (button.getAttribute('aria-pressed') !== String(isActive)) {
            button.setAttribute('aria-pressed', String(isActive));
          }
          break;
        case 'pastetext':
          isActive = this.options.editor.isPasteAsTextEnabled();
          if (button.getAttribute('aria-pressed') !== String(isActive)) {
            button.setAttribute('aria-pressed', String(isActive));
            button.title = this.pasteAsTextTooltip(isActive);
          }
          break;
        case 'pastemarkdown':
          isActive = this.options.editor.isPasteMarkdownEnabled();
          // This runs on a timer, so only touch the DOM when it actually moved.
          if (button.getAttribute('aria-pressed') !== String(isActive)) {
            button.setAttribute('aria-pressed', String(isActive));
            button.title = this.pasteMarkdownTooltip(isActive);
          }
          break;
      }
      
      button.classList.toggle('md-toolbar-btn-active', isActive);
    });

    this.syncTableControls();
    this.syncDropdownLabels();
  }

  /**
   * Enable each table control only where its command would apply (in a table,
   * and for a paste, after a copy), and press a toggle that is on. Touches
   * the DOM only when a state actually changed, as this runs on a timer.
   */
  private syncTableControls(): void {
    if (!this.tableControls.length) return;
    const editor = this.options.editor;
    // Outside a table only Insert table can run, so the rest need no dry run.
    const state = this.tiptap?.state;
    const inTable = !!state && isInTable(state);
    this.tableControls.forEach(({ button, command, action, probe }) => {
      const enabled =
        inTable || command === 'mceInsertTableDialog'
          ? editor.isTableCommandEnabled(command, action ? action.value?.(editor) : probe)
          : false;
      if (button.disabled === enabled) button.disabled = !enabled;
      if (action?.isActive) {
        const active = enabled && action.isActive(editor);
        if (button.classList.contains('md-toolbar-btn-active') !== active) {
          button.classList.toggle('md-toolbar-btn-active', active);
          button.setAttribute('aria-pressed', String(active));
        }
      }
    });
  }

  /**
   * Point the font/size dropdown faces at whatever is in effect at the cursor,
   * so the toolbar reads "Times New Roman" / "12pt" rather than "Font" / "Font
   * size". An empty formatted value (no single value applies — e.g. a selection
   * spanning two sizes) falls back to the generic word.
   *
   * The label is width-constrained in CSS so the toolbar does not reflow as the
   * caret moves; the button title carries the untruncated text.
   */
  private syncDropdownLabels(): void {
    this.labelSyncers.forEach(({ labelEl, button, fallback, getCurrentValue, format }) => {
      const text = format(getCurrentValue()) || fallback;
      if (labelEl.textContent === text) return;
      labelEl.textContent = text;
      button.title = text;
    });
  }

  // Dialog methods
  
  private openLinkDialog(): void {
    if (!this.linkEditor) {
      this.linkEditor = new LinkEditor({
        editor: this.options.editor,
        trans: this.trans,
      });
    }
    this.linkEditor.open();
  }
  
  private openAnchorDialog(): void {
    if (!this.anchorDialog) {
      this.anchorDialog = new AnchorDialog({
        editor: this.options.editor,
        trans: this.trans,
      });
    }
    this.anchorDialog.open();
  }

  /**
   * Enable or disable the whole toolbar (used for read-only mode).
   * Blocks pointer interaction and dims the toolbar via CSS.
   */
  setEnabled(enabled: boolean): void {
    this.container.classList.toggle('md-toolbar-disabled', !enabled);
    if (!enabled) {
      this.closeAllDropdowns();
    }
  }

  private openCharMap(): void {
    if (!this.charMap) {
      this.charMap = new CharacterMap({
        onSelect: (char) => {
          this.tiptap?.chain().focus().insertContent(char).run();
        },
        trans: this.trans,
        skin: this.options.config.skin,
      });
    }
    this.charMap.open();
  }
  
  private openEmojiPicker(): void {
    if (!this.emojiPicker) {
      this.emojiPicker = new EmojiPicker({
        onSelect: (emoji) => {
          this.tiptap?.chain().focus().insertContent(emoji).run();
        },
        trans: this.trans,
        skin: this.options.config.skin,
      });
    }
    this.emojiPicker.open();
  }
  
  private openSearchReplace(): void {
    if (!this.searchReplace) {
      this.searchReplace = new SearchReplace({
        editor: this.options.editor,
        trans: this.trans,
      });
    }
    this.searchReplace.open();
  }
  
  private openSpeechToText(): void {
    if (!this.speechToText) {
      this.speechToText = new SpeechToText({
        editor: this.options.editor,
        trans: this.trans,
      });
    }
    this.speechToText.open();
  }

  private toggleDictation(): void {
    if (!this.dictation) {
      this.dictation = new Dictation({
        editor: this.options.editor,
        trans: this.trans,
        onStateChange: (isActive) => {
          const btn = this.buttonElements.get('dictate');
          if (btn) {
            btn.classList.toggle('md-toolbar-btn-active', isActive);
            btn.classList.toggle('md-toolbar-btn-dictating', isActive);
          }
        },
      });
    }
    this.dictation.toggle();
  }
  
  private openSourceCode(): void {
    if (!this.sourceEditor) {
      this.sourceEditor = new SourceEditor({
        editor: this.options.editor,
        trans: this.trans,
      });
    }
    this.sourceEditor.open();
  }
  
  private openPreview(): void {
    // Preview renders outside the editor, which is exactly the case
    // format_empty_lines exists for — use the serialized output, not the raw doc.
    const html = this.options.editor.getContent();
    const previewWindow = window.open('', '_blank', 'width=800,height=600');
    if (previewWindow) {
      // The content is getContent()'s output, and the document carries PREVIEW_CSP
      // (default-src 'none'), so nothing in it can run.
      // eslint-disable-next-line no-unsanitized/method -- see above
      previewWindow.document.write(
        buildPreviewDocument(html, this.trans('Preview'), this.options.config.directionality ?? 'ltr')
      );
      previewWindow.document.close();
    }
  }
  
  private toggleFullscreen(): void {
    this.state.isFullscreen = !this.state.isFullscreen;
    
    const editorWrapper = this.container.closest('.md-editor');
    if (editorWrapper) {
      editorWrapper.classList.toggle('md-editor-fullscreen', this.state.isFullscreen);
    }
    
    if (this.state.isFullscreen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    
    this.updateButtonStates();
  }
  
  rebuild(): void {
    this.charMap?.destroy();
    this.charMap = null;
    this.emojiPicker?.destroy();
    this.emojiPicker = null;
    this.searchReplace?.destroy();
    this.searchReplace = null;
    this.speechToText?.destroy();
    this.speechToText = null;
    this.dictation?.destroy();
    this.dictation = null;
    this.anchorDialog?.destroy();
    this.anchorDialog = null;
    this.linkEditor?.destroy();
    this.linkEditor = null;
    this.sourceEditor?.destroy();
    this.sourceEditor = null;
    this.buttonElements.clear();
    this.dropdowns.clear();
    this.labelSyncers = [];
    this.tableControls = [];
    this.removeBodyMenus();
    this.buttonsEl = null;
    this.toggleBtn = null;
    this.render();
    this.bindEvents();
  }

  destroy(): void {
    if (this.updateInterval) {
      clearInterval(this.updateInterval);
    }
    
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    
    this.unbindScrollIndicators();
    this.unbindEvents();
    this.charMap?.destroy();
    this.emojiPicker?.destroy();
    this.searchReplace?.destroy();
    this.speechToText?.destroy();
    this.dictation?.destroy();
    this.anchorDialog?.destroy();
    this.linkEditor?.destroy();
    this.sourceEditor?.destroy();

    this.buttonElements.clear();
    this.dropdowns.clear();
    this.labelSyncers = [];
    this.tableControls = [];
    this.removeBodyMenus();
    this.container.innerHTML = '';
  }

  private removeBodyMenus(): void {
    this.menuHost?.remove();
    this.menuHost = null;
  }
}
