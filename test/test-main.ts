import { HTMLEditor, setTranslate, resetTranslate, getTranslate } from '../src/core/HTMLEditor';
import { EmojiPicker } from '../src/extensions/Emoji';
import '../src/styles/editor.scss';

// ── Helpers ─────────────────────────────────────────
const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const log = (type: string, msg: string) => {
  const el = $('#event-log');
  const div = document.createElement('div');
  div.className = `log-${type}`;
  div.textContent = `[${new Date().toLocaleTimeString()}] ${type}: ${msg}`;
  el.prepend(div);
};

// ── Custom-button APIs (used for sidebar enable/disable controls) ──
let customButtonApis: { name: string; api: { setEnabled: (v: boolean) => void } }[] = [];

// ── Create editor ───────────────────────────────────
const container = $('#editor-container');

// SVG for the timestamp button icon. It is registered with addIcon and drawn
// inline, so its currentColor follows the skin's text color.
const clockSvg =
  '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" ' +
  'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
  '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>';

// ── Shared editor config & factory ──────────────────
let currentSkin: 'oxide' | 'oxide-dark' | 'confab' | 'confab-dark' = 'oxide';
let currentNarrowBreakpoint = 768;
let currentPriorityOverrides: Record<string, number> = {};
let currentForcedRootBlock: 'p' | 'div' = 'p';

// User choices remembered the way a host would: saved from the editor's change
// event, passed back as the matching option when the editor is created.
// Whether the toolbar's More (…) rows are open: toolbarexpandedchange → toolbar_expanded.
const TOOLBAR_EXPANDED_KEY = 'md-demo-toolbar-expanded';
// Whether Show blocks is on: visualblocks → visualblocks_default_state.
const VISUAL_BLOCKS_KEY = 'md-demo-visualblocks';
function loadFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === 'true';
  } catch {
    return false;
  }
}
function saveFlag(key: string, value: boolean): void {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    // Storage blocked: the choice lasts until the editor is recreated.
  }
}
// When on, the text picker uses a custom palette instead of the 40-color default
// (the highlight picker keeps its own default, showing the keys are independent).
let useCustomTextPalette = false;

// TinyMCE flat form: alternating value and label
const CUSTOM_TEXT_PALETTE = [
  '#000000', 'Black',
  '#1155CC', 'Brand Blue',
  '#38761D', 'Brand Green',
  '#990000', 'Brand Red',
  '#7F6000', 'Brand Gold',
];

function getContentCss(skin: string): 'default' | 'dark' | 'confab' | 'confab-dark' {
  if (skin === 'oxide-dark') return 'dark';
  if (skin === 'confab') return 'confab';
  if (skin === 'confab-dark') return 'confab-dark';
  return 'default';
}

// The class this demo uses to mark a reply's quoted original (quote_marker_class).
const QUOTE_MARKER = 'quoted-original';

function createEditorInstance(skin: typeof currentSkin) {
  return new HTMLEditor(container, {
  height: 400,
  skin: skin,
  content_css: getContentCss(skin),
  directionality: 'ltr',
  browser_spellcheck: true,
  toolbar_narrow_breakpoint: currentNarrowBreakpoint,
  toolbar_priority: currentPriorityOverrides,
  // The rows after the toolbar string's `||` start open if the user left them open.
  toolbar_expanded: loadFlag(TOOLBAR_EXPANDED_KEY),
  // Show blocks starts on if the user left it on.
  visualblocks_default_state: loadFlag(VISUAL_BLOCKS_KEY),
  // Insert video asks this about each video. A host could fetch a title or a
  // thumbnail through its own server here; the demo logs the call and keeps
  // the defaults (null).
  media_url_resolver: async (video) => {
    log('info', `media_url_resolver: ${video.provider} ${video.id} → defaults`);
    return null;
  },
  // The image dialog with every field: the Advanced tab (style, spacing,
  // border, direction, language), Title on the General tab, and "Image is
  // decorative".
  image_advtab: true,
  image_title: true,
  a11y_advanced_options: true,

  // CKEditor-parity: Enter produces <p> or <div>
  forced_root_block: currentForcedRootBlock,

  // A <blockquote>/<div> with exactly this class keeps it (see "Quoted original
  // of a reply" below); every other class is still dropped.
  quote_marker_class: QUOTE_MARKER,

  // Right-click in a table for the table menu (Ctrl+right-click for the
  // browser's). The table context toolbar (table_toolbar) is on by default.
  contextmenu: 'table',

  // Default font inlined on every block element of the exported HTML (check the
  // "HTML Output" panel — each <p>/<div> carries font-family/font-size). Picking
  // a font/size from the toolbar still creates inline <span> overrides.
  fontName: 'Arial, Helvetica, sans-serif',
  fontSize: '12pt',

  // Text and highlight pickers have separate default palettes (40 readable text
  // colors vs 26 marker colors). Overriding one leaves the other on its default.
  color_map_foreground: useCustomTextPalette ? CUSTOM_TEXT_PALETTE : undefined,

  // CKEditor-parity image guard (no upload URL → base64; guard still applies)
  images_file_types: 'jpg,jpeg,png,gif,bmp',
  images_upload_validate: (file: File) =>
    file.size === 0 ? 'Empty files are not allowed' : null,
  images_upload_error: (message: string) => {
    log('info', `image rejected: ${message}`);
    alert(message);
  },
  // Words a failed upload from the server's reply. This demo has no upload URL
  // (images become base64), so it never runs here; with images_upload_url set,
  // a 200 reply of {"error":"ContentBlocked"} would show this message.
  // images_upload_url: '/api/upload',
  // images_upload_error_message: (response: unknown) =>
  //   (response as { error?: string } | null)?.error === 'ContentBlocked'
  //     ? 'Files of this type are blocked.'
  //     : null,

  // Templates
  includeTemplates: true,
  templates: [
    {
      id: 1,
      title: 'Greeting',
      description: 'A simple greeting message',
      content: '<h2>Hello!</h2><p><img src="https://picsum.photos/seed/greeting/300/120" alt="Greeting banner" style="max-width:100%;" /></p><p>Thank you for reaching out. We appreciate your message and will get back to you shortly.</p>',
    },
    {
      id: 2,
      title: 'Meeting Notes',
      description: 'Template for meeting minutes',
      content: '<h2>Meeting Notes</h2><p><strong>Date:</strong> [date]</p><p><strong>Attendees:</strong> [names]</p><h3>Agenda</h3><ol><li>Item 1</li><li>Item 2</li></ol><h3>Action Items</h3><ul><li>Action 1</li><li>Action 2</li></ul>',
    },
    {
      id: 3,
      title: 'Status Update',
      description: 'Weekly status update template',
      content: '<h2>Status Update</h2><h3>Completed</h3><ul><li>Task 1</li></ul><h3>In Progress</h3><ul><li>Task 2</li></ul><h3>Blocked</h3><ul><li>None</li></ul>',
    },
    {
      // Titles and descriptions are text: this one shows its <b> and & as written.
      id: 'labels-as-text',
      title: 'Q&A <b>draft</b>',
      description: 'Markup in a title shows as written, not as bold',
      content: '<h2>Q&amp;A</h2><p>Question:</p><p>Answer:</p>',
    },
    {
      // Demonstrates the <\/tag> repair: this body's closing-tag slashes are
      // backslash-escaped (as a PHP json_encode host would emit). Without the
      // fix these would show as literal "</p>"/"</li>" text; the editor now
      // parses them as real tags. With a well-formed list, Tab / Shift+Tab
      // indent the second and later items (the first item at a level does not
      // nest).
      id: 4,
      title: 'Escaped Status (repair demo)',
      description: 'Body with backslash-escaped closing tags + nested list',
      content: '<p>Last Week<\\/p><ul><li>Completed the following<\\/li>' +
        '<li>Fixed the following<ul><li>sub task<\\/li><\\/ul><\\/li><\\/ul>' +
        '<p>This Week<\\/p><ul><li>Ship the release<\\/li><\\/ul>',
    },
    {
      // Lists that state their own numbering style. Each keeps its letters /
      // numerals instead of being renumbered 1, 2, 3, and Increase/Decrease
      // indent shift the items (margin on the <li>, so the marker moves too).
      id: 5,
      title: 'Numbered list styles',
      description: 'Lettered, roman and offset lists + indent behavior',
      content: '<p>Lettered:</p><ol type="A"><li>Alpha</li><li>Bravo</li></ol>' +
        '<p>Roman:</p><ol type="i"><li>First</li><li>Second</li></ol>' +
        '<p>Starting at 5:</p><ol start="5"><li>Five</li><li>Six</li></ol>' +
        '<p>Already indented (use Decrease indent to pull it back):</p>' +
        '<ol><li style="margin-left: 40px">Indented item</li></ol>',
    },
    {
      // A pretty-printed body, the shape a template arrives in when it was
      // stored as authored rather than minified: real newlines and tabs between
      // the blocks, including as direct children of the <ul>. That whitespace is
      // insignificant and must collapse on import. Before the fix this inserted
      // as FOUR bullets (each whitespace run became an empty list item), with
      // empty divs between the blocks and literal tabs showing in the text; the
      // trailing &nbsp; line also picked up a <br> and rendered double-height.
      id: 6,
      title: 'Pretty-printed Status (whitespace demo)',
      description: 'Indented source with tabs/newlines + an &nbsp; blank line',
      content: '<div style="font-family:arial, helvetica, sans-serif;font-size:12pt">Last Week</div>\n\n' +
        '<ul>\n\t<li>\n\t<div style="font-family:arial, helvetica, sans-serif;font-size:12pt">Completed the following</div>\n\t</li>\n' +
        '\t<li>\n\t<div style="font-family:arial, helvetica, sans-serif;font-size:12pt">Fixed the following</div>\n\t</li>\n</ul>\n\n' +
        '<div style="font-family:arial, helvetica, sans-serif;font-size:12pt">&nbsp;</div>\n',
    },
    {
      // The other shape a stored template arrives in: swaddled in container
      // <div>s by the mail client that wrote it, with placeholder <a href="">
      // links whose targets the author never filled in.
      //
      // Before the fix this inserted with FOUR blank lines above it (a block
      // cannot contain a block, so each wrapper was left behind as an empty
      // paragraph) and with every anchor deleted down to bare text (an empty
      // href short-circuited TipTap's link parse rule to "not a link"). The
      // wrapper's Georgia/10pt font was stranded on the first blank line while
      // the real lines fell back to the editor default.
      //
      // The javascript: link at the end must still lose its anchor — the
      // empty-href allowance is not a hole in URI validation.
      id: 7,
      title: 'Wrapped template (synthetic edge cases)',
      description: 'Nested container divs, empty-href links, a wrapper font and a rejected URI',
      content: '<div style="font-family:Georgia;font-size:10pt"><div><div><div>' +
        '<div>Lorem ipsum dolor sit amet,</div>' +
        '<div>&nbsp;</div>' +
        '<div><span>Consectetur adipiscing elit at </span>' +
        '<a href="">https://example.com/elit</a>' +
        '<span> sed do eiusmod tempor incididunt.</span></div>' +
        '<div>&nbsp;</div>' +
        '<div><span>Ut enim ad <a href="">lorem@example.com</a> minim veniam, ' +
        'quis nostrud <a href="">exercitation ullamco</a>.</span></div>' +
        '<div>Rejected target (stays plain text): <a href="javascript:alert(1)">do not click</a></div>' +
        '</div></div></div></div>',
    },
    {
      // A full-length body in the exact shape a stored standard response
      // arrives in — the structure of the one that was reported mangled, with
      // lorem ipsum in place of its (private) text. It stacks every import
      // hazard at once: five nested container <div>s, eight placeholder
      // <a href=""> links (four of them inside a <span>), four &nbsp;-only
      // spacer lines, blank lines between the top-level blocks, and a run of
      // unmatched closing tags at the end that the HTML parser discards.
      //
      // Before the fixes a body like this inserted with FOUR blank lines above
      // it and with ALL EIGHT anchors deleted down to bare text, so every link
      // in the mail was silently lost on the way out. Insert it and read the
      // HTML Output panel: eight <a> elements, nine lines, no leading blank
      // lines, the &nbsp; spacers still bare (no filler <br>).
      id: 8,
      title: 'Long wrapped body (full-scale shape)',
      description: 'Lorem ipsum in the reported shape — 5 wrappers, 8 placeholder links',
      content: `<div>
<div>
<div>
<div>
<div>Lorem ipsum dolor sit amet,</div>

<div>&nbsp;</div>

<div>consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.</div>

<div>&nbsp;</div>

<div><span>Duis aute irure dolor in reprehenderit in </span><a href="">https://example.com/voluptate</a><span> velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum, aut </span><a href="">https://example.com/laborum</a><span> perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. </span></div>

<div>&nbsp;</div>

<div><span>Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugit, scribe ad <a href="">lorem@example.com</a> sed quia consequuntur magni dolores eos qui ratione voluptatem sequi nesciunt, neque porro quisquam est <a href="">qui dolorem ipsum</a>.</span></div>

<div>&nbsp;</div>

<div>At vero eos et accusamus et iusto odio dignissimos ducimus (<a href="">qui blanditiis praesentium</a>). Voluptatum deleniti atque corrupti quos dolores et quas molestias excepturi sint <a href="">occaecati cupiditate</a> non provident, similique sunt in culpa qui officia deserunt mollitia animi, <a href="">id est laborum</a>. Et harum quidem rerum facilis est et expedita distinctio, nam libero tempore <a href="">cum soluta nobis</a>.</div>
</div>
</div>
</div>
</div>
</a></a></a></a></div></div></a></a></span></div></div></span></a></span></a></span></div></div></div></div></div></div></div></div></div>`,
    },
  ],

  // Include custom button names in the toolbar string
  toolbar:
    'bold italic underline strikethrough subscript superscript | blocks styles | bullist numlist outdent indent blockquote | fontfamily fontsize ' +
    '|| lineheight alignleft aligncenter alignright alignjustify | forecolor backcolor | removeformat copy cut paste ' +
    '| undo redo selectall | image table charmap emoticons hr | fullscreen preview print visualblocks formatpainter | media code link unlink anchor codesample | ltr rtl | searchreplace ' +
    '| template | pastetext pastemarkdown | dictate speechtotext | wordcount timestamp markpen ' +
    '| tablecellprops tablemergecells tablesplitcells tablerowheader tablecaption tablecellvalign tablecellborderstyle tablecellbackgroundcolor tablecellbordercolor',

  setup: (ed) => {
    // ── Custom button 1: Word Count (text label) ──────────
    ed.ui.registry.addButton('wordcount', {
      text: '💬 Words',
      tooltip: 'Show word count',
      onAction: () => {
        const html = ed.getContent();
        const tmp = document.createElement('div');
        tmp.innerHTML = html;
        const text = tmp.textContent || '';
        const words = text.trim().split(/\s+/).filter(Boolean).length;
        const chars = text.length;
        alert(`Words: ${words}\nCharacters: ${chars}`);
        log('info', `word count: ${words} words, ${chars} chars`);
      },
    });

    // ── Custom button 2: Timestamp (icon registered with addIcon) ────
    ed.ui.registry.addIcon('clock', clockSvg);
    ed.ui.registry.addButton('timestamp', {
      icon: 'clock',
      tooltip: 'Insert timestamp',
      onAction: () => {
        const ts = new Date().toLocaleString();
        ed.insertContent(`<em>${ts}</em>&nbsp;`);
        log('info', `inserted timestamp: ${ts}`);
      },
    });

    // ── Custom button 3: Mark Pen toggle (active state) ───
    ed.ui.registry.addButton('markpen', {
      text: '🖍️',
      tooltip: 'Toggle mark-pen highlight on selection',
      onSetup: (api) => {
        customButtonApis.push({ name: 'markpen', api });
        api.setActive(false);
      },
      onAction: (api) => {
        const isActive = !api.isActive();
        api.setActive(isActive);

        if (isActive) {
          // Apply a bright-yellow mark to current selection
          const tiptap = ed.getTipTap();
          tiptap?.chain().focus().setHighlight({ color: '#ffe066' }).run();
          log('info', 'mark-pen ON – highlighting selection');
        } else {
          const tiptap = ed.getTipTap();
          tiptap?.chain().focus().unsetHighlight().run();
          log('info', 'mark-pen OFF');
        }
      },
    });

    // ── Standard event wiring ─────────────────────────────
    ed.on('init', () => {
      log('init', 'Editor initialized (id=' + ed.id + ')');
      ed.setContent(
        '<h2>Welcome to the Test Page</h2>' +
        '<p>Start typing or use the sidebar controls to test features.</p>' +
        '<p>Try <strong>bold</strong>, <em>italic</em>, <u>underline</u>, <s>strikethrough</s>, ' +
        'H<sub>2</sub>O and E=mc<sup>2</sup>.</p>' +
        // Click through this paragraph and watch the toolbar's font dropdowns:
        // they show the family/size at the cursor. Selecting across two of these
        // spans is the "mixed" case, where they fall back to "Font"/"Font size".
        '<p>Mixed fonts: <span style="font-family: times new roman, times; font-size: 18pt;">Times New Roman 18pt</span>, ' +
        '<span style="font-family: georgia, palatino; font-size: 24pt;">Georgia 24pt</span>, ' +
        '<span style="font-family: Calibri, sans-serif;">and Calibri, which is not in the font list</span>.</p>' +
        '<p>A named anchor target: <a id="welcome"></a> (insert more with the anchor button).</p>' +
        // Tab with the cursor in a line types a tab there (a white-space: pre
        // span), and one Backspace removes it. Select text first and Tab /
        // Shift+Tab indent and outdent the paragraph (margin-left), as the
        // indent/outdent toolbar buttons do; Backspace at the start of an
        // indented paragraph outdents it. Tab never moves focus out of the editor.
        '<p>Name:<span style="white-space: pre;">\t</span>Ada. Click after a word and press Tab, then Backspace.</p>' +
        '<p>Select this paragraph and press Tab to indent it.</p>' +
        '<ul><li>Bullet one</li><li>Bullet two</li></ul>' +
        '<blockquote><p>A block quote for testing.</p></blockquote>' +
        '<table><tbody><tr><th>Feature</th><th>Status</th></tr>' +
        '<tr><td>Tables</td><td>✓</td></tr><tr><td>Anchors</td><td>✓</td></tr></tbody></table>'
      );
      refreshHtml();
    });

    ed.on('change', (html) => {
      // The payload must be byte-identical to getContent() — a host that saves
      // the event's HTML and one that polls getContent() have to agree, blank
      // lines and all. The log calls that out so a regression is visible here.
      const matches = html === ed.getContent();
      log('change', `length=${html.length} · matches getContent(): ${matches ? 'yes' : 'NO — MISMATCH'}`);
      refreshHtml();
    });

    ed.on('dirty', (dirty) => {
      log('dirty', String(dirty));
      $('#state-dirty').textContent = String(dirty);
    });

    ed.on('focus', () => {
      log('focus', 'editor focused');
      $('#state-focus').textContent = 'true';
    });

    ed.on('blur', () => {
      log('focus', 'editor blurred');
      $('#state-focus').textContent = 'false';
    });

    ed.on('languagechange', (code) => {
      log('info', `language changed to: ${code}`);
    });

    ed.on('templatechange', (template) => {
      log('info', `template applied: "${template.title}" (id=${template.id})`);
    });

    $('#state-toolbar-expanded').textContent = String(ed.isToolbarExpanded());
    ed.on('toolbarexpandedchange', (expanded) => {
      saveFlag(TOOLBAR_EXPANDED_KEY, expanded);
      $('#state-toolbar-expanded').textContent = String(expanded);
      log('info', `toolbarexpandedchange: ${expanded ? 'open' : 'closed'} (saved)`);
    });

    ed.on('visualblocks', ({ state }) => {
      saveFlag(VISUAL_BLOCKS_KEY, state);
      log('info', `visualblocks: ${state ? 'on' : 'off'} (saved)`);
    });

    ed.on('pasteplaintexttoggle', ({ state }) => {
      log('info', `pasteplaintexttoggle: ${state ? 'on' : 'off'}`);
    });

    ed.on('pastemarkdownchange', (enabled) => {
      log('info', `paste markdown: ${enabled ? 'on' : 'off'}`);
      const state = document.querySelector('#state-paste-markdown');
      if (state) state.textContent = enabled ? 'on' : 'off';
    });

    ed.on('objectresizestart', ({ width, height, handle }) => {
      log('info', `objectresizestart: ${width} × ${height} (${handle} handle)`);
    });

    ed.on('objectresized', ({ width, height, handle }) => {
      log('info', `objectresized: ${width} × ${height} (${handle} handle)`);
    });

    ed.on('tablemodified', ({ structure, style }) => {
      log('info', `tablemodified: structure=${structure}, style=${style}`);
    });

    ed.on('newrow', () => log('info', 'newrow'));
    ed.on('newcell', () => log('info', 'newcell'));
  },
});
}

let editor = createEditorInstance(currentSkin);

// ── HTML output ──────────────────────────────────────
const htmlOutput = $<HTMLTextAreaElement>('#html-output');

function refreshHtml() {
  htmlOutput.value = editor.getContent();
  refreshFontAtCursor();
}

// ── Font at cursor ───────────────────────────────────
// Reports the font actually in effect where the caret is: an inline <span>
// override if there is one, else the block's own font, else the configured
// default. Pick a font with the body empty, click away, click back, type — the
// readout (and the typed text) keep it.
const fontAtCursor = $('#font-at-cursor');

function refreshFontAtCursor() {
  const size = editor.getFontSize();
  fontAtCursor.textContent = `${editor.getFontFamily()} · ${size || '(heading)'}`;
}

document.addEventListener('selectionchange', refreshFontAtCursor);

$('#btn-refresh-html').addEventListener('click', refreshHtml);
$('#btn-copy-html').addEventListener('click', () => {
  navigator.clipboard.writeText(editor.getContent());
  log('info', 'HTML copied to clipboard');
});

// ── Paste Markdown ───────────────────────────────────
// Copy the sample, turn the mode on from the toolbar (or here), and paste into
// the editor: the raw Markdown arrives as formatting. With the mode off the same
// paste stays literal.
$('#btn-copy-markdown').addEventListener('click', () => {
  const sample = $<HTMLTextAreaElement>('#markdown-sample').value;
  navigator.clipboard.writeText(sample);
  log('info', 'sample Markdown copied — now paste into the editor');
});

$('#btn-toggle-markdown').addEventListener('click', () => {
  editor.setPasteMarkdown(!editor.isPasteMarkdownEnabled());
});

// ── Paste from Excel ─────────────────────────────────
// Excel's clipboard HTML keeps a cell's formatting as class rules in a <style>
// block. Set through a copy event, not navigator.clipboard, which may
// sanitize the HTML and drop that block.
const EXCEL_SAMPLE_HTML = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta name=ProgId content=Excel.Sheet><style><!--
td {color:black; font-size:11.0pt; font-weight:400; font-family:Calibri, sans-serif; mso-number-format:General; text-align:general; vertical-align:bottom; border:none; white-space:nowrap;}
.xl65 {font-weight:700; text-align:center; border:.5pt solid windowtext; background:#92D050; mso-pattern:black none;}
.xl66 {color:white; font-style:italic; border:.5pt solid windowtext; background:#0070C0; mso-pattern:black none;}
.xl67 {color:windowtext; border:.5pt solid windowtext;}
.font5 {color:#FF0000; font-weight:700; font-family:Calibri, sans-serif;}
--></style></head>
<body><table border=0 cellpadding=0 cellspacing=0 width=192 style='border-collapse:collapse;width:144pt'><!--StartFragment-->
<col width=96 span=2 style='width:72pt'>
<tr height=20 style='height:15.0pt'><td height=20 class=xl65 width=96 style='height:15.0pt;width:72pt'>Item</td><td class=xl65 width=96 style='border-left:none;width:72pt'>Total</td></tr>
<tr height=20 style='height:15.0pt'><td height=20 class=xl66 style='height:15.0pt;border-top:none'>Widgets</td><td class=xl67 align=right style='border-top:none;border-left:none' x:num>42</td></tr>
<tr height=20 style='height:15.0pt'><td height=20 class=xl67 style='height:15.0pt;border-top:none'>Amount <font class="font5">due</font></td><td class=xl67 align=right style='border-top:none;border-left:none;background:yellow' x:num>7</td></tr>
<!--EndFragment--></table></body></html>`;

$('#btn-copy-excel').addEventListener('click', () => {
  const onCopy = (e: ClipboardEvent) => {
    e.clipboardData?.setData('text/html', EXCEL_SAMPLE_HTML);
    e.clipboardData?.setData('text/plain', 'Item\tTotal\r\nWidgets\t42\r\nAmount due\t7\r\n');
    e.preventDefault();
  };
  document.addEventListener('copy', onCopy, { once: true });
  document.execCommand('copy');
  log('info', 'Excel sample copied — now paste into the editor');
});

// ── Code sample ──────────────────────────────────────
// One paragraph of lines separated by <br>, caret on the last line. The Code
// sample button (or Ctrl+Alt+C) converts only the caret's line.
$('#btn-load-br-lines').addEventListener('click', () => {
  editor.setContent('<p>Hi team,<br>Please run:<br>npm install</p>');
  editor.getTipTap()?.commands.focus('end');
  refreshHtml();
  log('info', 'loaded lines separated by <br> — now click Code sample');
});

// ── Image resizing ───────────────────────────────────
// A natural-size image and one stored stretched, to resize with the handles.
$('#btn-load-images').addEventListener('click', () => {
  editor.setContent(
    '<p>Click an image, then drag a corner or side handle.</p>' +
    '<img src="https://picsum.photos/seed/resize/400/240" alt="Landscape" width="400" height="240">' +
    '<p>Stored stretched (300 × 80):</p>' +
    '<img src="https://picsum.photos/seed/resize/400/240" alt="Stretched landscape" width="300" height="80">'
  );
  refreshHtml();
  log('info', 'loaded images — click one and drag a handle');
});

// ── Links on images ──────────────────────────────────
// Images are inline, so a link around one is kept and an image between words
// stays in its line; a javascript: link is still dropped, keeping the image.
$('#btn-load-image-links').addEventListener('click', () => {
  editor.setContent(
    '<p>Linked logo: <a href="https://www.example.com/">' +
    '<img src="https://picsum.photos/seed/logo/120/40" alt="Logo" width="120" height="40"></a></p>' +
    '<p>An image <img src="https://picsum.photos/seed/inline/24/24" alt="Icon" width="24" height="24"> between words.</p>' +
    '<p>Rejected link: <a href="javascript:alert(1)">' +
    '<img src="https://picsum.photos/seed/rejected/60/30" alt="Rejected" width="60" height="30"></a></p>'
  );
  refreshHtml();
  log('info', 'loaded linked images — check the links in the HTML Output panel');
});

// ── Application links ────────────────────────────────
// Links to an application's own URL scheme are kept, a dot in the scheme
// included; javascript:, vbscript:, mhtml:, data:, file: and blob: links lose
// their link and keep their text.
$('#btn-load-app-links').addEventListener('click', () => {
  editor.setContent(
    '<p>Document: <a href="example.dms:1|&lt;ABC&gt;">125</a></p>' +
    '<p>Database: <a href="notes://server.example.com/db">Notes database</a></p>' +
    '<p>Mail item: <a href="outlook:00000000ABC">Open in the mail app</a></p>' +
    '<p>App: <a href="x-example-app:open?id=42">Open record 42</a></p>' +
    '<p>Rejected (stay plain text): <a href="javascript:alert(1)">script</a>, ' +
    '<a href="data:text/html,x">data</a>, <a href="file:///c:/x">file</a></p>'
  );
  refreshHtml();
  log('info', 'loaded application links — four kept, three plain text in the HTML Output panel');
});

// ── Image properties ─────────────────────────────────
// Images whose float, spacing, border and link the image dialog edits:
// double-click one (or select it and use the image button) to open it. The
// second image uses the older align/hspace/vspace/border attributes, which
// load as the same CSS.
$('#btn-load-image-properties').addEventListener('click', () => {
  editor.setContent(
    '<p><a href="https://www.example.com/" target="_blank">' +
    '<img src="https://picsum.photos/seed/float/160/100" alt="Floated, bordered and linked" width="160" height="100" ' +
    'style="float: left; margin: 4px 12px 4px 0; border: 2px solid #2271b2"></a>' +
    'This image floats left with space around it and a border, and links to example.com. ' +
    'Double-click it to change its size, alignment, spacing, border or link in the image dialog.</p>' +
    '<p><img src="https://picsum.photos/seed/legacy/120/80" alt="Older attributes" width="120" height="80" ' +
    'align="right" hspace="10" vspace="4" border="1">' +
    'This one is written with the older align, hspace, vspace and border attributes, which the HTML Output shows as CSS.</p>'
  );
  refreshHtml();
  log('info', 'loaded images with float, spacing and border — double-click one to edit it');
});

// ── Image maps ───────────────────────────────────────
// The image keeps usemap and the map keeps its areas; the javascript: area
// keeps its shape but loses its href. In the editor the map is a marker whose
// tooltip says the hotspots only work in the saved content.
$('#btn-load-image-map').addEventListener('click', () => {
  editor.setContent(
    '<p>Hover the marker after the image:</p>' +
    '<img src="https://picsum.photos/seed/office/400/240" alt="Office" width="400" height="240" usemap="#office">' +
    '<map name="office">' +
    '<area shape="rect" coords="20,20,180,220" href="https://www.example.com/desk" alt="Desk" target="_blank">' +
    '<area shape="circle" coords="300,120,60" href="mailto:info@example.com" alt="Contact">' +
    '<area shape="rect" coords="0,0,10,10" href="javascript:alert(1)" alt="Rejected">' +
    '</map>'
  );
  refreshHtml();
  log('info', 'loaded an image map — the <map> and its areas are in the HTML Output panel');
});

// ── Tables ───────────────────────────────────────────
// A table with the formatting the editor keeps (border, cellpadding, a caption,
// a centered width, a header row, row and cell shading, a merged cell) and
// some it drops (a class, a data-* attribute, a background image, a fixed
// position). Edit it from the table menu, the floating table toolbar, a
// right-click, or the table buttons at the end of the toolbar, and watch the
// HTML Output panel and the log.
$('#btn-load-table').addEventListener('click', () => {
  editor.setContent(
    '<p>Click in the table, or right-click a cell:</p>' +
    '<table class="data-grid" data-sort="1" border="1" cellpadding="6" ' +
    'style="width: 80%; margin-left: auto; margin-right: auto; border-collapse: collapse; position: fixed">' +
    '<caption>Quarterly orders</caption>' +
    '<tbody>' +
    '<tr style="background-color: #e8eef7"><th scope="col">Region</th><th scope="col">Q1</th><th scope="col">Q2</th></tr>' +
    '<tr><td>North</td><td style="text-align: right">120</td><td style="text-align: right">135</td></tr>' +
    '<tr><td>South</td><td bgcolor="#fff2cc" style="text-align: right">98</td>' +
    '<td style="text-align: right; background-image: url(https://example.test/x.png)">104</td></tr>' +
    '<tr><td colspan="3" style="vertical-align: top; border-style: dashed">Totals are provisional.</td></tr>' +
    '</tbody></table>'
  );
  refreshHtml();
  log('info', 'loaded a styled table — the class, data-*, position and background image are dropped');
});

$('#btn-table-command').addEventListener('click', () => {
  const command = $<HTMLSelectElement>('#cmd-table-command').value;
  const done = editor.execCommand(command, false, command === 'mceInsertTable' ? { rows: 3, columns: 4, options: { headerRows: 1 } } : undefined);
  log('info', `execCommand('${command}') → ${done}`);
  refreshHtml();
});

$('#btn-table-query').addEventListener('click', () => {
  log(
    'info',
    `row type: ${editor.queryCommandValue('mceTableRowType') || '—'}, column type: ${editor.queryCommandValue('mceTableColType') || '—'}, cell type: ${editor.queryCommandValue('mceTableCellType') || '—'}`
  );
});

// ── Quoted original of a reply ───────────────────────
// A reply: a signature, then the quoted original with the marker class
// (nested for an earlier reply), then the indented div form.
// Only the marker and its box style are kept; the id, data-* and the other
// declarations are dropped.
$('#btn-load-quote').addEventListener('click', () => {
  editor.setContent(
    '<p>Thanks, see below.</p>' +
    '<div style="font-size:10pt;font-family:Arial" id="signature"><p>-- <br>Jane</p></div>' +
    `<BR><BLOCKQUOTE class="${QUOTE_MARKER}" id="quote" data-x="1" style="PADDING-RIGHT: 0px; PADDING-LEFT: 5px; ` +
    'MARGIN-LEFT: 5px; BORDER-LEFT: #000000 2px solid; MARGIN-RIGHT: 0px; background: url(https://example.com/x.gif); position: fixed">' +
    'From: a@b.test<BR>To: c@d.test<BR><p>The original message.</p>' +
    `<BLOCKQUOTE class="${QUOTE_MARKER}" style="PADDING-LEFT: 5px; BORDER-LEFT: #000000 2px solid">` +
    'From: c@d.test<BR><p>An earlier message.</p></BLOCKQUOTE></BLOCKQUOTE>' +
    `<BR><div class="${QUOTE_MARKER}" style="MARGIN-LEFT: 15px;">From: e@f.test<BR><p>An indented original.</p></div>`
  );
  refreshHtml();
  log('info', 'loaded a reply — the quote markers are in the HTML Output panel');
});

// ── Styled signature ─────────────────────────────────
// A signature laid out in a table, as mail clients write them. Its lines take
// the font of the signature, table or cell around them instead of the editor's
// default; the <font> lines become styled spans; the divider cell stays 1px;
// the link keeps its color and loses its underline; the disclaimer keeps its
// color and margin; font-weight 500 is not made bold; the short last row
// stays 8px tall; and the photo, wider than its cell, keeps its size. In the
// editor the table, which sets border="0" and cellpadding="0", is drawn as in
// mail: no gridlines or added padding, only a faint dashed outline on its cells.
const STYLED_SIGNATURE =
  '<div>Best regards,</div>' +
  '<div id="signature" style="font-family: Arial; color: #333333">' +
  '<table border="0" cellpadding="0" cellspacing="0" style="margin-top: 6px; font-size: 1px; line-height: 0; border-collapse: collapse"><tbody>' +
  '<tr>' +
  // A photo wider than its cell: the column widens for it, as in mail.
  '<td rowspan="3" width="64" style="padding: 0 12px 0 0; vertical-align: top"><img src="https://example.com/photo.png" width="96" height="96" alt="Photo"></td>' +
  '<td width="84" style="padding: 0 12px 0 0; vertical-align: top; font-size: 9pt; line-height: 1.3">' +
  '<span style="font-weight: bold">Jane Doe</span><br><span style="font-weight: 500">Support lead</span></td>' +
  '<td style="width: 1px; background-color: #9b9b9b">&nbsp;</td>' +
  '<td style="padding: 0 0 0 12px; font-family: Verdana; font-size: 8pt; line-height: 1.4">' +
  '<font face="Verdana" size="1" color="#808080">Tel. +1 555 0100</font><br>' +
  '<a href="https://example.com" style="color: #1a73e8; text-decoration: none">www.example.com</a></td>' +
  '</tr>' +
  '<tr><td>&nbsp;</td><td style="width: 1px; background-color: #9b9b9b">&nbsp;</td><td>&nbsp;</td></tr>' +
  // A short row: one cell where the others have three. The cells the editor
  // adds take the table's 1px size, so the row stays 8px tall.
  '<tr><td style="padding-bottom: 8px">&nbsp;</td></tr>' +
  '</tbody></table>' +
  '<p style="margin: 6pt 0 0; font-size: 7pt; color: #A6A6A6; font-style: italic">This message is for its addressee only.</p>' +
  '</div>';

$('#btn-load-signature').addEventListener('click', () => {
  editor.setContent(STYLED_SIGNATURE);
  refreshHtml();
  log('info', 'loaded a styled signature: its lines carry its fonts in the HTML Output panel');
});

// ── Round-trip: setContent(getContent()) ─────────────
// Exercises the format_empty_lines symmetry: getContent() fills blank lines
// with <br>, setContent() strips it back out, so blank lines stay put instead
// of doubling. Add blank lines, click this a few times, and watch them hold.
$('#btn-roundtrip').addEventListener('click', () => {
  editor.setContent(editor.getContent());
  refreshHtml();
  log('info', 'round-tripped: setContent(getContent())');
});

// ── Content controls ─────────────────────────────────
$('#btn-set-content').addEventListener('click', () => {
  const val = $<HTMLTextAreaElement>('#set-content-input').value;
  editor.setContent(val);
  refreshHtml();
});

// insertContent() runs the same import pass as setContent(), so pasting the
// "Current HTML" panel's output back in here re-imports its blank lines as one
// line each rather than doubling them.
$('#btn-insert-content').addEventListener('click', () => {
  const val = $<HTMLTextAreaElement>('#set-content-input').value;
  editor.insertContent(val);
  refreshHtml();
});

$('#btn-clear').addEventListener('click', () => {
  editor.setContent('');
  refreshHtml();
});

// ── execCommand buttons ──────────────────────────────
document.querySelectorAll<HTMLButtonElement>('[data-cmd]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const cmd = btn.dataset.cmd!;
    editor.execCommand(cmd);
    log('cmd', cmd);
    refreshHtml();
  });
});

$<HTMLSelectElement>('#cmd-fontname').addEventListener('change', (e) => {
  const val = (e.target as HTMLSelectElement).value;
  if (val) {
    editor.execCommand('fontname', false, val);
    log('cmd', `fontname → ${val}`);
    refreshFontAtCursor();
  }
});

$<HTMLSelectElement>('#cmd-fontsize').addEventListener('change', (e) => {
  const val = (e.target as HTMLSelectElement).value;
  if (val) {
    editor.execCommand('fontsize', false, val);
    log('cmd', `fontsize → ${val}`);
    refreshFontAtCursor();
  }
});

$<HTMLSelectElement>('#cmd-lineheight').addEventListener('change', (e) => {
  const val = (e.target as HTMLSelectElement).value;
  if (val) {
    editor.execCommand('lineheight', false, val);
    log('cmd', `lineheight → ${val}`);
  }
});

$<HTMLInputElement>('#cmd-forecolor').addEventListener('input', (e) => {
  const val = (e.target as HTMLInputElement).value;
  editor.execCommand('forecolor', false, val);
  log('cmd', `forecolor → ${val}`);
});

$<HTMLInputElement>('#cmd-backcolor').addEventListener('input', (e) => {
  const val = (e.target as HTMLInputElement).value;
  editor.execCommand('hilitecolor', false, val);
  log('cmd', `backcolor → ${val}`);
});

// An empty value clears the color without disturbing other marks, the same as
// the "Remove color" entry in each picker's dropdown.
$('#btn-clear-forecolor').addEventListener('click', () => {
  editor.execCommand('forecolor', false, '');
  log('cmd', 'forecolor → cleared');
});

$('#btn-clear-backcolor').addEventListener('click', () => {
  editor.execCommand('hilitecolor', false, '');
  log('cmd', 'backcolor → cleared');
});

$<HTMLInputElement>('#cmd-custom-text-palette').addEventListener('change', (e) => {
  useCustomTextPalette = (e.target as HTMLInputElement).checked;

  const content = editor.getContent();
  editor.destroy();
  editor = createEditorInstance(currentSkin);
  setTimeout(() => {
    editor.setContent(content);
    refreshHtml();
    log('info', `text palette: ${useCustomTextPalette ? 'custom (5 colors)' : 'default (40 colors)'}`);
  }, 50);
});

// ── State controls ───────────────────────────────────
$('#btn-reset-dirty').addEventListener('click', () => {
  editor.setDirty(false);
  $('#state-dirty').textContent = 'false';
  log('dirty', 'reset to false');
});

$('#btn-focus').addEventListener('click', () => {
  editor.focus();
});

// ── Event log ────────────────────────────────────────
$('#btn-clear-log').addEventListener('click', () => {
  $('#event-log').innerHTML = '';
});

// ── Language selector ────────────────────────────────
$<HTMLSelectElement>('#cmd-language').addEventListener('change', (e) => {
  const val = (e.target as HTMLSelectElement).value;
  if (val) {
    editor.setLanguage(val);
    log('info', `language → ${val}`);
  }
});

// Custom translate that only knows a few keys; returning undefined falls back to the built-in locale
const customStrings = new Map([
  ['Bold', 'Bold (custom)'],
  ['Italic', 'Italic (custom)'],
  ['Underline', 'Underline (custom)'],
]);
let customTranslateOn = false;
$('#btn-toggle-custom-translate').addEventListener('click', () => {
  customTranslateOn = !customTranslateOn;
  if (customTranslateOn) {
    setTranslate((key) => customStrings.get(key));
  } else {
    resetTranslate();
  }
  // Re-apply the current language to redraw the toolbar
  editor.setLanguage(editor.getConfig().language ?? 'en');
  $('#state-custom-translate').textContent = String(customTranslateOn);
  log('info', `custom translate → ${customTranslateOn}`);
});

// ── Custom button sidebar controls ───────────────────
$('#btn-disable-custom').addEventListener('click', () => {
  document.querySelectorAll<HTMLButtonElement>('.md-toolbar-btn-custom').forEach((btn) => {
    btn.disabled = true;
  });
  log('info', 'all custom buttons disabled');
});

$('#btn-enable-custom').addEventListener('click', () => {
  document.querySelectorAll<HTMLButtonElement>('.md-toolbar-btn-custom').forEach((btn) => {
    btn.disabled = false;
  });
  log('info', 'all custom buttons enabled');
});

// ── Responsive toolbar controls ──────────────────────
$('#btn-apply-responsive').addEventListener('click', () => {
  const bp = parseInt($<HTMLInputElement>('#cmd-narrow-breakpoint').value, 10);
  currentNarrowBreakpoint = isNaN(bp) ? 768 : bp;

  // Parse tier-1 button names into priority overrides
  const tier1Input = $<HTMLInputElement>('#cmd-tier1-buttons').value;
  const tier1Names = tier1Input.split(',').map(s => s.trim()).filter(Boolean);
  currentPriorityOverrides = {};
  tier1Names.forEach(name => { currentPriorityOverrides[name] = 1; });

  // Recreate editor with new settings
  const content = editor.getContent();
  editor.destroy();
  editor = createEditorInstance(currentSkin);
  setTimeout(() => {
    editor.setContent(content);
    refreshHtml();
    log('info', `responsive: breakpoint=${currentNarrowBreakpoint}, tier1=[${tier1Names.join(', ')}]`);
  }, 50);
});

// Update container width display periodically
setInterval(() => {
  const editorEl = container.querySelector('.md-editor');
  if (editorEl) {
    $('#state-container-width').textContent = String((editorEl as HTMLElement).offsetWidth);
    $('#state-narrow-mode').textContent = editorEl.classList.contains('md-editor-narrow') ? 'YES' : 'no';
  }
}, 500);

// ── More (…) rows, from code ─────────────────────────
$('#btn-toggle-toolbar-expanded').addEventListener('click', () => {
  editor.setToolbarExpanded(!editor.isToolbarExpanded());
});

// ── Read-only toggle ─────────────────────────────────
$('#btn-toggle-readonly').addEventListener('click', () => {
  const next = !editor.isReadOnly();
  editor.setReadOnly(next);
  $('#state-readonly').textContent = String(next);
  log('info', `readonly → ${next}`);
});

// ── forced_root_block (Enter mode) ───────────────────
$<HTMLSelectElement>('#cmd-root-block').addEventListener('change', (e) => {
  currentForcedRootBlock = (e.target as HTMLSelectElement).value as 'p' | 'div';
  const content = editor.getContent();
  editor.destroy();
  editor = createEditorInstance(currentSkin);
  setTimeout(() => {
    editor.setContent(content);
    refreshHtml();
    log('info', `forced_root_block → ${currentForcedRootBlock}`);
  }, 50);
});

// ── Skin selector ────────────────────────────────────
$<HTMLSelectElement>('#cmd-skin').addEventListener('change', (e) => {
  const val = (e.target as HTMLSelectElement).value as typeof currentSkin;
  const content = editor.getContent();
  editor.destroy();
  currentSkin = val;
  editor = createEditorInstance(currentSkin);
  // Restore content after re-init (slight delay for TipTap to mount)
  setTimeout(() => {
    editor.setContent(content);
    refreshHtml();
    log('info', `skin → ${val}`);
  }, 50);
});

// An EmojiPicker built outside the toolbar takes the skin through its `skin`
// option; the toolbar's own menus and dialogs follow the editor's skin.
let standaloneEmoji: EmojiPicker | null = null;
$('#btn-standalone-emoji').addEventListener('click', () => {
  standaloneEmoji?.destroy();
  standaloneEmoji = new EmojiPicker({
    onSelect: (emoji) => {
      editor.insertContent(emoji);
      refreshHtml();
    },
    trans: getTranslate(),
    skin: currentSkin,
  });
  standaloneEmoji.open();
  log('info', `standalone EmojiPicker opened (skin: ${currentSkin})`);
});
