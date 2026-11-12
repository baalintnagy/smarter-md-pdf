import { DOCUMENT_CSS } from './document-style.js';
import { installMathStyles } from './print-extensions.js';

/** Build the isolated print document independently of application controls. */
export function initializePreviewFrame(frame) {
    const document = frame.contentDocument;
    const canvas = getComputedStyle(frame.ownerDocument.documentElement).getPropertyValue(
        '--canvas',
    );
    document.documentElement.style.cssText = `--preview-canvas:${canvas};transition:background-color 800ms ease;scrollbar-gutter:stable;`;
    const base = document.createElement('style');
    base.textContent = DOCUMENT_CSS;
    document.head.append(base);
    installMathStyles(document);
    const htmlStyle = document.createElement('style');
    htmlStyle.textContent = `
        #html-preview { padding:24px; min-height:100vh; }
        html[data-preview-mode="html"] #pages { display:none; }
        html[data-preview-mode="print"] #html-preview { display:none; }
        @media screen {
            html[data-preview-mode="print"] { background:var(--preview-canvas); }
        }
    `;
    document.head.append(htmlStyle);
    document.documentElement.dataset.previewMode = 'print';
    for (const id of ['custom-style', 'print-style']) {
        const style = document.createElement('style');
        style.id = id;
        document.head.append(style);
    }
    const staging = document.createElement('div');
    staging.id = 'staging';
    staging.className = 'document';
    staging.style.cssText = 'position:absolute;left:-100000px;top:0;visibility:hidden;';
    document.body.append(staging);
    const root = document.createElement('div');
    root.id = 'pages';
    document.body.append(root);
    const html = document.createElement('main');
    html.id = 'html-preview';
    html.className = 'document';
    document.body.append(html);
    return document;
}

/** Inherit application colors without overriding the document's custom CSS. */
export function updatePreviewTheme(frame) {
    const doc = frame.contentDocument;
    const style = getComputedStyle(frame.ownerDocument.documentElement);
    doc.documentElement.style.setProperty('--preview-canvas', style.getPropertyValue('--canvas'));
    const html = doc.getElementById('html-preview');
    for (const [name, source] of Object.entries({
        ink: 'text',
        heading: 'text',
        accent: 'accent',
        tint: 'surface',
        border: 'border',
    })) {
        doc.body.style.setProperty(`--doc-${name}`, style.getPropertyValue(`--${source}`));
    }
    // Keep inherited HTML colors out of the print document.
    if (doc.documentElement.dataset.previewMode !== 'html') {
        doc.body.removeAttribute('style');
    }
    html.style.colorScheme = frame.ownerDocument.documentElement.dataset.theme;
}

export function updatePreviewZoom(frame, pages, mode, syncPreviewZoom) {
    if (!pages.length) {
        return;
    }
    // The inner viewport excludes the reserved vertical scrollbar gutter.
    const available = Math.max(1, frame.contentDocument.documentElement.clientWidth - 48);
    const pageWidth = pages[0].sheet.offsetWidth;
    const requestedScale =
        mode === 'fit-height'
            ? Math.max(1, frame.clientHeight - 62) / pages[0].sheet.offsetHeight
            : mode === 'fit-width' || mode === 'fit'
              ? available / pageWidth
              : Number(mode);
    const scale = Math.min(3, Math.max(0.05, requestedScale));
    frame.contentDocument
        .getElementById('pages')
        .style.setProperty('--preview-page-width', `${pageWidth * scale}px`);
    syncPreviewZoom?.(scale);
    for (const page of pages) {
        page.sheet.style.transformOrigin = 'top left';
        page.sheet.style.transform = `scale(${scale})`;
        page.slot.style.width = `${page.sheet.offsetWidth * scale}px`;
        page.slot.style.height = `${page.sheet.offsetHeight * scale + 24}px`;
        page.slot.querySelector('.page-caption').style.cssText =
            `position:absolute;top:${page.sheet.offsetHeight * scale}px;width:100%`;
    }
}
