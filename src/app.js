import { initializePanelZoom } from './panel-zoom.js';
import { renderPrintExtensions } from './print-extensions.js';
import { createPageSettings } from './page-settings.js';
import { initializeWorkspaceLayout } from './workspace-layout.js';
import { MarkdownRenderer } from './markdown.js';
import { Paginator } from './paginator.js';
import { initializePreviewFrame, updatePreviewZoom, updatePreviewTheme } from './preview-frame.js';
import { waitForImages } from './preview-images.js';
import { initializeTheme } from './theme.js';
import { resolveEditorImage } from './image-assets.js';
import { FileLibrary } from './files.js';
import { SAMPLE } from './sample.js';
import { EditorController } from './editor-controller.js';
import { CSS_TEMPLATES, DEFAULT_TEMPLATE } from './css-templates.js';
import { HighlightedSource } from './code-highlighting.js';
import { CSSEditor } from './css-editor.js';
import './code-editors.css';
import { initializeColumnSplitter } from './column-splitter.js';
import { DocumentLibrary } from './document-library.js';
import { initializeSnippetEditors } from './snippet-editor.js';
import { stagePageSnippets } from './page-snippets.js';

const $ = (id) => document.getElementById(id);
const frame = $('preview');
const pageSettings = createPageSettings(document);
const library = new FileLibrary();
const renderer = new MarkdownRenderer();
initializeColumnSplitter(document.querySelector('.workspace'), $('column-splitter'));
let activeDocument = { name: 'example.md', source: SAMPLE };
let revision = 0;
let timer;
let previewDocument;
let pages = [];
let rendering = false;
let rerender = false;
let importing = false;
let documentLibrary;
let syncPreviewZoom;
let previewMode = 'print';
const previewZoom = { print: 'fit-height', html: '1' };

initializeTheme($('theme'), () => {
    if (previewDocument) {
        updatePreviewTheme(frame);
    }
});

function status(message, error = false) {
    $('status').textContent = message;
    $('status').classList.toggle('error', error);
}
function schedule() {
    codeEditors.forEach((editor) => editor.sync());
    documentLibrary?.changed();
    revision++;
    $('print').disabled = true;
    status(previewMode === 'html' ? 'Updating HTML…' : 'Updating pages…');
    clearTimeout(timer);
    timer = setTimeout(render, 220);
}
async function render() {
    if (!previewDocument || importing) {
        return;
    }
    if (rendering) {
        rerender = true;
        return;
    }
    rendering = true;
    const version = revision;
    $('print').disabled = true;
    try {
        const doc = previewDocument;
        const mode = previewMode;
        doc.documentElement.dataset.previewMode = mode;
        updatePreviewTheme(frame);
        doc.getElementById('custom-style').textContent = $('css').value;
        if (mode === 'html') {
            const { fragment, missingImages } = renderer.render(
                $('markdown').value,
                doc,
                documentLibrary?.imageAssets() || library.assets,
            );
            const html = doc.getElementById('html-preview');
            html.replaceChildren(fragment);
            updateZoom();
            const warnings = await renderPrintExtensions(html);
            if (version !== revision) {
                return;
            }
            if (missingImages) {
                warnings.push(`${missingImages} image(s) unavailable.`);
            }
            $('page-count').textContent = 'HTML';
            $('word-count').textContent =
                `${$('markdown').value.trim().split(/\s+/).filter(Boolean).length} words`;
            activeDocument.source = $('markdown').value;
            status(
                warnings.length
                    ? warnings.join(' ')
                    : 'HTML preview · Switch to Print preview to calculate pages and print.',
                warnings.length > 0,
            );
            return;
        }
        const options = pageSettings.read();
        doc.getElementById('print-style').textContent =
            `@page { size:${options.width}mm ${options.height}mm; margin:0; }`;
        const assets = documentLibrary?.imageAssets() || library.assets;
        const { fragment, missingImages } = renderer.render($('markdown').value, doc, assets);
        // Measure in the frame, after fonts and local/remote images settle.
        const staging = doc.getElementById('staging');
        staging.style.width = `${options.width - 2 * options.margin}mm`;
        staging.replaceChildren(fragment);
        const snippets = stagePageSnippets(staging, renderer, assets, options);
        const extensionWarnings = await renderPrintExtensions(staging);
        await doc.fonts.ready;
        const failedImages = await waitForImages(staging);
        if (version !== revision) {
            return;
        }
        for (const snippet of snippets) {
            snippet.height = snippet.element.offsetHeight;
            snippet.element.remove();
        }
        const content = doc.createDocumentFragment();
        content.append(...staging.childNodes);
        const result = new Paginator(doc).paginate(content, options, snippets);
        if (options.scaleMode === 'auto') {
            $('min-scale').value = result.scaleRange.minScale;
            $('max-scale').value = result.scaleRange.maxScale;
        }
        $('scale-help').textContent =
            `${options.scaleMode === 'auto' ? 'Calculated readable range' : 'Custom range'}: ${result.scaleRange.minScale}–${result.scaleRange.maxScale}%. Selected blocks shrink only when needed.`;
        await waitForImages(doc.getElementById('pages'));
        if (version !== revision) {
            return;
        }
        pages = result.pages;
        updateZoom();
        $('page-count').textContent = `${pages.length} ${pages.length === 1 ? 'page' : 'pages'}`;
        const warnings = [...result.warnings, ...extensionWarnings];
        const unavailableImages = snippets.reduce(
            (total, snippet) => total + snippet.missingImages,
            missingImages + failedImages,
        );
        if (unavailableImages) {
            warnings.push(
                `${unavailableImages} image(s) unavailable. Import matching image files or check their URLs.`,
            );
        }
        status(
            warnings.length
                ? warnings.join(' ')
                : `${options.width} × ${options.height} mm · ${options.margin} mm margins · Ready to print`,
            warnings.length > 0,
        );
        // Impossible layouts require a correction before printing, preventing silent content loss.
        $('print').disabled = result.warnings.length > 0;
        activeDocument.source = $('markdown').value;
        $('word-count').textContent =
            `${$('markdown').value.trim().split(/\s+/).filter(Boolean).length} words`;
    } catch (error) {
        status(error.message, true);
        $('page-count').textContent = 'Check settings';
    } finally {
        rendering = false;
        if (rerender || version !== revision) {
            rerender = false;
            clearTimeout(timer);
            timer = setTimeout(render, 0);
        }
    }
}

function updateZoom() {
    if (previewMode === 'html') {
        if (!previewDocument) {
            return;
        }
        const scale = Math.min(3, Math.max(0.05, Number($('zoom').value) || 1));
        previewDocument.getElementById('html-preview').style.zoom = scale;
        syncPreviewZoom?.(scale);
        return;
    }
    updatePreviewZoom(frame, pages, $('zoom').value, syncPreviewZoom);
}

for (const mode of ['print', 'html']) {
    $(`preview-${mode}`).addEventListener('click', () => {
        if (previewMode === mode) {
            return;
        }
        previewZoom[previewMode] = $('zoom').value;
        previewMode = mode;
        $('zoom').value = previewZoom[mode];
        for (const name of ['print', 'html']) {
            $(`preview-${name}`).setAttribute('aria-pressed', String(name === mode));
        }
        if (mode === 'html') {
            updateZoom();
        } else {
            syncPreviewZoom?.(Number(previewZoom.print) || 1);
        }
        schedule();
    });
}

frame.addEventListener('load', () => {
    previewDocument = initializePreviewFrame(frame);
    render();
});
frame.srcdoc =
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Markdown document</title></head><body></body></html>';

$('markdown').value = SAMPLE;
$('css').value = DEFAULT_TEMPLATE.css;
$('filename').textContent = activeDocument.name;
$('filename').title = activeDocument.name;
for (const tone of ['dark', 'light']) {
    const group = document.createElement('optgroup');
    group.label = tone === 'dark' ? 'Dark themes' : 'Light themes';
    for (const template of CSS_TEMPLATES.filter((item) => item.tone === tone)) {
        const option = document.createElement('option');
        option.value = template.id;
        option.textContent = template.name;
        group.append(option);
    }
    $('css-template').append(group);
}
const customStyle = document.createElement('option');
customStyle.value = 'custom';
customStyle.textContent = 'Custom CSS';
$('css-template').append(customStyle);
$('css-template').value = DEFAULT_TEMPLATE.id;
const codeEditors = [new HighlightedSource($('markdown'), 'markdown'), new CSSEditor($('css'))];
$('css-template').addEventListener('change', () => {
    const template = CSS_TEMPLATES.find((item) => item.id === $('css-template').value);
    if (template) {
        $('css').value = template.css;
        schedule();
    }
});
$('css').addEventListener('input', () => {
    $('css-template').value = 'custom';
});
const editorOptions = {
    onChange: schedule,
    onUpload: async (file) => {
        if (!file.type.startsWith('image/') || /svg/i.test(file.type)) {
            throw new Error('Choose a raster image such as PNG, JPEG, or WebP.');
        }
        await library.import([file], documentLibrary.assetPrefix());
        schedule();
        return file.name;
    },
    resolveImage: (url) =>
        resolveEditorImage(url, documentLibrary?.imageAssets() || library.assets),
};
const editor = new EditorController({
    source: $('markdown'),
    root: $('visual-editor'),
    ...editorOptions,
});
const restoreSnippetEditors = initializeSnippetEditors(document, editorOptions);
const captureDocument = () => ({
    source: $('markdown').value,
    css: $('css').value,
    template: $('css-template').value,
    settings: pageSettings.capture(),
});
documentLibrary = new DocumentLibrary({
    assets: library,
    initial: { name: 'example.md', ...captureDocument() },
    capture: captureDocument,
    onTreeChange: (model) => {
        library.documents = library.documents.filter((item) => model.get(item.id));
        $('documents').replaceChildren();
        library.documents.forEach((item, index) => {
            const option = document.createElement('option');
            option.value = index;
            option.textContent = model.get(item.id).name;
            $('documents').append(option);
        });
        $('documents').hidden = library.documents.length < 2;
        const selected = library.documents.findIndex((item) => item.id === model.activeId);
        $('documents').value = selected < 0 ? '' : String(selected);
    },
    onOpen: (file) => {
        activeDocument = file;
        editor.setSource(file.source);
        $('css').value = file.css ?? DEFAULT_TEMPLATE.css;
        $('css-template').value = CSS_TEMPLATES.some((template) => template.id === file.template)
            ? file.template
            : 'custom';
        pageSettings.restore(file.settings);
        restoreSnippetEditors();
        $('filename').textContent = file.name;
        $('filename').title = file.name;
        const importedIndex = library.documents.findIndex((item) => item.id === file.id);
        $('documents').value = importedIndex < 0 ? '' : String(importedIndex);
        schedule();
    },
});
for (const id of ['markdown', 'css']) {
    $(id).addEventListener('input', schedule);
}
pageSettings.initialize(schedule);
$('zoom').addEventListener('change', updateZoom);
new ResizeObserver(updateZoom).observe(frame);
const loadExample = async () => {
    await documentLibrary.initialized;
    documentLibrary.addDocument('example.md', SAMPLE);
};
$('library-example').addEventListener('click', loadExample);
async function importFiles(files) {
    importing = true;
    revision++;
    clearTimeout(timer);
    $('print').disabled = true;
    status('Reading local files…');
    try {
        await documentLibrary.initialized;
        activeDocument.source = $('markdown').value;
        const imported = await library.import(
            files,
            documentLibrary.assetPrefix(documentLibrary.destination()),
        );
        for (const item of imported) {
            const saved = documentLibrary.model.create(
                'document',
                item.name,
                documentLibrary.destination(),
                { ...captureDocument(), source: item.source },
            );
            Object.assign(item, saved);
        }
        $('documents').replaceChildren();
        library.documents.forEach((item, index) => {
            const option = document.createElement('option');
            option.value = index;
            option.textContent = item.name;
            $('documents').append(option);
        });
        $('documents').hidden = library.documents.length < 2;
        if (imported.length) {
            documentLibrary.activate(imported[0].id);
        }
        schedule();
    } catch (error) {
        status(`Could not read files: ${error.message}`, true);
    } finally {
        importing = false;
    }
}
$('files').addEventListener('change', async (event) => {
    await importFiles(event.target.files);
    event.target.value = '';
});
$('documents').addEventListener('change', () => {
    const item = library.documents[Number($('documents').value)];
    if (item) {
        documentLibrary.activate(item.id);
    }
});
$('css-file').addEventListener('change', async (event) => {
    try {
        if (event.target.files[0]) {
            $('css').value = await event.target.files[0].text();
            $('css-template').value = 'custom';
            schedule();
        }
    } catch (error) {
        status(error.message, true);
    }
    event.target.value = '';
});
document.addEventListener('dragover', (event) => {
    if (
        event.defaultPrevented ||
        !event.dataTransfer.types.includes('Files') ||
        event.target.closest('#visual-editor')
    ) {
        return;
    }
    event.preventDefault();
    document.body.classList.add('dragging');
});
document.addEventListener('dragleave', (event) => {
    if (!event.relatedTarget) {
        document.body.classList.remove('dragging');
    }
});
document.addEventListener('drop', (event) => {
    document.body.classList.remove('dragging');
    if (event.defaultPrevented || !event.dataTransfer.types.includes('Files')) {
        return;
    }
    if (
        event.target.closest('#visual-editor') &&
        ![...event.dataTransfer.files].some((file) => /\.(md|markdown|txt)$/i.test(file.name))
    ) {
        return;
    }
    event.preventDefault();
    importFiles(event.dataTransfer.files);
});
$('print').addEventListener('click', () => {
    const previousTitle = document.title;
    const previousFrameTitle = previewDocument.title;
    const name = activeDocument.name.replace(/\.(md|markdown|txt|pdf)$/i, '') || 'document';
    // Chromium can use the top-level title even when printing an iframe.
    document.title = previewDocument.title = `${name}.pdf`;
    const restoreTitle = () => {
        document.title = previousTitle;
        previewDocument.title = previousFrameTitle;
        frame.contentWindow.removeEventListener('afterprint', restoreTitle);
    };
    frame.contentWindow.addEventListener('afterprint', restoreTitle, { once: true });
    status(
        'Choose Save as PDF, use the matching paper size, 100% scale, and disable browser headers and footers.',
    );
    frame.contentWindow.focus();
    try {
        frame.contentWindow.print();
    } catch (error) {
        restoreTitle();
        status(error.message, true);
    }
});
window.addEventListener('pagehide', () => library.dispose());

syncPreviewZoom = initializePanelZoom(updateZoom);

initializeWorkspaceLayout(document, window);
