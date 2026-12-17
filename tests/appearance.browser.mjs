import { pathToFileURL } from 'node:url';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { server } from '../scripts/serve.mjs';
const { chromium } = await import(
    process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright'
);
const browser = await chromium.launch({
    headless: true,
    ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {}),
});
const page = await browser.newPage({ viewport: { width: 1500, height: 1100 } });
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
const rich = page.locator('#visual-editor .ProseMirror');
const preview = page.frameLocator('#preview');
const ready = () => page.waitForFunction(() => !document.getElementById('print').disabled);
const source = async (value) => {
    await page.locator('#mode-markdown').click();
    await page.locator('#markdown').fill(value);
    await ready();
};
async function checkPageNumbers() {
    assert.equal(await preview.locator('.sheet .page-number').count(), 0);
    assert.equal(await page.locator('#page-number-format').isDisabled(), true);
    await page.getByRole('switch', { name: 'Generate page numbers' }).check();
    await page.locator('#page-number-format').fill('Page {page} of {pages}');
    await ready();
    const numberedPages = await preview.locator('.sheet').count();
    assert.deepEqual(
        await preview.locator('.sheet .page-number').allTextContents(),
        Array.from(
            { length: numberedPages },
            (_, index) => `Page ${index + 1} of ${numberedPages}`,
        ),
    );
    const originalMargin = await page.locator('#margin').inputValue();
    await page.locator('#margin').fill('0');
    await ready();
    assert.ok(
        await preview
            .locator('.sheet')
            .evaluateAll((sheets) =>
                sheets.every(
                    (sheet) =>
                        sheet.querySelector('.document').getBoundingClientRect().bottom <=
                        sheet.querySelector('.page-number').getBoundingClientRect().top,
                ),
            ),
        'Numbered footers have space even with zero page margins',
    );
    await page.locator('#margin').fill(originalMargin);
    await ready();
    await page.locator('#page-number-format').fill('<b>{page}</b> / {pages}');
    await ready();
    assert.equal(await preview.locator('.page-number b').count(), 0);
    assert.equal(
        await preview.locator('.page-number').first().textContent(),
        `<b>1</b> / ${numberedPages}`,
    );
    await page.locator('#page-number-format').fill('Page {page} of {pages}');
    await page.waitForFunction(
        () => document.getElementById('save-state').textContent === 'Saved on this device',
    );
    await page.reload();
    await page.locator('#visual-editor[data-state=ready]').waitFor();
    await ready();
    assert.equal(await page.locator('#page-numbers').isChecked(), true);
    assert.equal(await page.locator('#page-number-format').inputValue(), 'Page {page} of {pages}');
    assert.equal(await page.locator('#page-number-format').isDisabled(), false);
    await page.locator('#page-numbers').uncheck();
    await ready();
    assert.equal(await preview.locator('.page-number').count(), 0);
    assert.equal(await page.locator('#page-number-format').isDisabled(), true);
    await page.evaluate(() => window.scrollTo(0, 0));
}
try {
    await page.goto(`http://127.0.0.1:${process.env.PORT || 4173}${process.env.SITE_BASE || ''}/`);
    await page.locator('#visual-editor[data-state=ready]').waitFor();
    await ready();
    const originalCSS = await page.locator('#css').inputValue();
    const originalTemplate = await page.locator('#css-template').inputValue();
    assert.deepEqual(
        await page
            .locator('#css-template optgroup')
            .evaluateAll((groups) => groups.map((group) => group.label)),
        ['Dark themes', 'Light themes'],
    );
    assert.equal(
        await page
            .locator('#css-template optgroup')
            .first()
            .locator('option[value="forest"]')
            .count(),
        1,
    );
    assert.equal(
        await page
            .locator('#css-template optgroup')
            .first()
            .locator('option[value="terminal"]')
            .count(),
        1,
    );
    const originalSource = await page.locator('#markdown').inputValue();
    const pageContent = () =>
        preview.locator('#pages').evaluate((node) => {
            const copy = node.cloneNode(true);
            for (const element of copy.querySelectorAll('[style=""]')) {
                element.removeAttribute('style');
            }
            return copy.innerHTML;
        });
    const originalPages = await pageContent();
    await page.locator('#preview-html').click();
    await page.locator('#mode-markdown').click();
    await page.locator('#markdown').fill('# Fast HTML\n\nEditing without pagination.');
    await page.getByRole('textbox', { name: 'Document CSS', exact: true }).fill('');
    await page.waitForFunction(() => {
        const doc = document.getElementById('preview').contentDocument;
        return (
            doc.getElementById('html-preview').textContent.includes('Fast HTML') &&
            doc.getElementById('custom-style').textContent === ''
        );
    });
    assert.equal(await preview.locator('#pages').isVisible(), false);
    assert.equal(await pageContent(), originalPages);
    assert.equal(await page.locator('#print').isDisabled(), true);
    const colorCSS =
        '/* #fff and red are comments */\n#abc { content: "#fff"; }\n' +
        '.document { --doc-ink: #336699; color: rgb(10 20 30 / 50%); ' +
        'background: navy; border-color: hsl(120 40% 50%); }';
    await page.getByRole('textbox', { name: 'Document CSS', exact: true }).fill(colorCSS);
    await page.waitForFunction(() => document.querySelectorAll('.css-color-swatch').length === 4);
    const colorButton = page.getByRole('button', { name: 'Change CSS color #336699', exact: true });
    const checkSwatchGeometry = async () => {
        const geometry = await colorButton.evaluate((button) => {
            const editor = button.closest('.code-editor');
            const mirror = editor.querySelector('.cm-content');
            const bounds = mirror.getBoundingClientRect();
            const zoom = bounds.width / mirror.offsetWidth;
            const walker = document.createTreeWalker(mirror, NodeFilter.SHOW_TEXT);
            while (walker.nextNode()) {
                const offset = walker.currentNode.textContent.indexOf('#336699');
                if (offset < 0) {
                    continue;
                }
                const range = document.createRange();
                range.setStart(walker.currentNode, offset);
                range.setEnd(walker.currentNode, offset + 1);
                const text = range.getBoundingClientRect();
                const swatch = button.getBoundingClientRect();
                return {
                    width: swatch.width / zoom,
                    height: swatch.height / zoom,
                    centerDelta: Math.abs(swatch.y + swatch.height / 2 - text.y - text.height / 2),
                    gap: (text.left - swatch.right) / zoom,
                    insideLine: button.closest('.cm-line') !== null,
                };
            }
        });
        assert.ok(Math.abs(geometry.width - 14) < 0.1);
        assert.ok(Math.abs(geometry.height - 14) < 0.1);
        assert.ok(geometry.centerDelta < 4);
        assert.ok(geometry.gap >= 4 && geometry.gap <= 6);
        assert.ok(geometry.insideLine);
    };
    await checkSwatchGeometry();
    const initialZoom = await page
        .getByRole('slider', { name: 'CSS zoom', exact: true })
        .inputValue();
    await page.getByRole('slider', { name: 'CSS zoom', exact: true }).fill('800');
    await checkSwatchGeometry();
    await page
        .locator('#css')
        .locator('..')
        .screenshot({ path: 'test-results/css-color-swatches.png' });
    await page.getByRole('slider', { name: 'CSS zoom', exact: true }).fill(initialZoom);
    await colorButton.click();
    await page.getByRole('textbox', { name: 'Selected color' }).fill('#abcdef');
    await page.getByRole('button', { name: 'Apply', exact: true }).click();
    assert.equal(await page.locator('#css').inputValue(), colorCSS.replace('#336699', '#abcdef'));
    await page.keyboard.press('Control+z');
    assert.equal(await page.locator('#css').inputValue(), colorCSS);
    await page.keyboard.press('Control+Shift+Z');
    assert.equal(await page.locator('#css').inputValue(), colorCSS.replace('#336699', '#abcdef'));
    assert.equal(await page.locator('#css-template').inputValue(), 'custom');
    await page.getByRole('button', { name: 'Change CSS color navy', exact: true }).click();
    await page.getByRole('textbox', { name: 'Selected color' }).fill('#112233');
    await page.keyboard.press('Escape');
    assert.ok((await page.locator('#css').inputValue()).includes('background: navy;'));
    await page
        .getByRole('button', { name: 'Change CSS color rgb(10 20 30 / 50%)', exact: true })
        .click();
    await page.getByRole('textbox', { name: 'Selected color' }).fill('#112233');
    await page.keyboard.press('Enter');
    assert.equal(
        await page.locator('#css').inputValue(),
        colorCSS.replace('#336699', '#abcdef').replace('rgb(10 20 30 / 50%)', '#11223380'),
    );
    await page.waitForFunction(() =>
        document
            .getElementById('preview')
            .contentDocument.getElementById('custom-style')
            .textContent.includes('#11223380'),
    );
    await page.getByRole('textbox', { name: 'Document CSS', exact: true }).fill('');
    await page.waitForFunction(() => document.querySelectorAll('.css-color-swatch').length === 0);
    const cssZoom = page.getByRole('slider', { name: 'CSS zoom', exact: true });
    const originalCSSZoom = await cssZoom.inputValue();
    await cssZoom.fill('800');
    await page
        .getByRole('textbox', { name: 'Document CSS', exact: true })
        .fill(`${'/* Scroll test */\n'.repeat(50)}.document { color: #123456; }`);
    await page.locator('.css-code-editor .cm-scroller').evaluate((node) => {
        node.scrollTop = node.scrollHeight;
        node.dispatchEvent(new Event('scroll'));
    });
    await page.getByRole('button', { name: 'Change CSS color #123456', exact: true }).click();
    await page.getByRole('textbox', { name: 'Selected color' }).fill('#654321');
    await page.getByRole('button', { name: 'Apply', exact: true }).click();
    assert.ok((await page.locator('#css').inputValue()).endsWith('.document { color: #654321; }'));
    await cssZoom.fill(originalCSSZoom);
    await page.getByRole('textbox', { name: 'Document CSS', exact: true }).fill('');
    assert.equal(await page.getByRole('button', { name: 'Fit horizontally' }).isVisible(), false);
    assert.equal(await page.getByRole('button', { name: 'Fit vertically' }).isVisible(), false);
    await page.getByRole('slider', { name: 'HTML preview zoom' }).fill('800');
    const htmlScale = await preview
        .locator('#html-preview')
        .evaluate((node) => Number(getComputedStyle(node).zoom));
    assert.ok(htmlScale > 1);
    assert.equal(await pageContent(), originalPages);
    const paletteSample = '# Heading\n\nBody text with a [link](https://example.com).';
    await page.locator('#markdown').fill(paletteSample);
    for (const region of ['header', 'footer']) {
        await page.locator(`#page-${region}`).check();
        await page.locator(`#${region}-mode-markdown`).click();
        await page.locator(`#page-${region}-text`).fill(paletteSample);
    }
    await page.locator('#page-numbers').check();
    for (const [id, background] of [
        ['grayscale', 'rgb(255, 255, 255)'],
        ['editorial', 'rgb(255, 255, 255)'],
        ['technical', 'rgb(255, 255, 255)'],
        ['ocean', 'rgb(255, 255, 255)'],
        ['indigo', 'rgb(255, 255, 255)'],
        ['terracotta', 'rgb(255, 255, 255)'],
        ['midnight', 'rgb(18, 28, 43)'],
        ['charcoal', 'rgb(28, 30, 29)'],
        ['ember', 'rgb(36, 28, 25)'],
        ['parchment', 'rgb(250, 245, 233)'],
        ['botanical', 'rgb(244, 248, 241)'],
        ['plum', 'rgb(33, 26, 41)'],
        ['forest', 'rgb(19, 39, 30)'],
        ['terminal', 'rgb(33, 30, 23)'],
    ]) {
        await page.locator('#css-template').selectOption(id);
        await page.waitForFunction(
            (color) =>
                getComputedStyle(
                    document
                        .getElementById('preview')
                        .contentDocument.getElementById('html-preview'),
                ).backgroundColor === color,
            background,
        );
        await page.waitForFunction(
            (color) =>
                getComputedStyle(document.getElementById('preview').contentDocument.documentElement)
                    .backgroundColor === color,
            background,
        );
        await page.locator('#preview-print').click();
        await ready();
        const checkCanvasTheme = () =>
            page.waitForFunction(() => {
                const host = getComputedStyle(document.documentElement).getPropertyValue(
                    '--canvas',
                );
                const doc = document.getElementById('preview').contentDocument;
                const probe = document.createElement('div');
                probe.style.color = host;
                document.body.append(probe);
                const expected = getComputedStyle(probe).color;
                probe.remove();
                return getComputedStyle(doc.documentElement).backgroundColor === expected;
            });
        await checkCanvasTheme();
        if (id === 'midnight') {
            await page.locator('#theme').click();
            await checkCanvasTheme();
            await page.locator('#theme').click();
            await checkCanvasTheme();
        }
        assert.equal(
            await preview
                .locator('.sheet')
                .first()
                .evaluate((node) => getComputedStyle(node).backgroundColor),
            background,
        );
        await page.emulateMedia({ media: 'print' });
        const colors = await preview
            .locator('.sheet')
            .first()
            .evaluate((sheet) => {
                const color = (selector) => getComputedStyle(sheet.querySelector(selector)).color;
                const palette = (selector) =>
                    ['', ' h1', ' a'].map((suffix) => color(`${selector}${suffix}`));
                return {
                    body: palette('.page-body .document'),
                    header: palette('.page-header'),
                    footer: palette('.page-footer'),
                    number: color('.page-number'),
                };
            });
        assert.deepEqual(colors.header, colors.body, `${id} header colors`);
        assert.deepEqual(colors.footer, colors.body, `${id} footer colors`);
        assert.equal(colors.number, colors.body[0], `${id} page number color`);
        assert.equal(
            await preview
                .locator('.sheet')
                .first()
                .evaluate((node) => getComputedStyle(node).backgroundColor),
            background,
        );
        await page.emulateMedia({ media: 'screen' });
        await page.locator('#preview-html').click();
        await page.waitForFunction(() =>
            document.getElementById('status').textContent.startsWith('HTML preview ·'),
        );
        if (id === 'midnight') {
            const wasDark = (await page.locator('html').getAttribute('data-theme')) === 'dark';
            if (!wasDark) {
                await page.locator('#theme').click();
            }
            await page.getByRole('slider', { name: 'CSS zoom', exact: true }).fill('800');
            await page.locator('.css-code-editor').screenshot({
                path: 'test-results/css-colors-midnight.png',
                animations: 'disabled',
            });
            await page.getByRole('slider', { name: 'CSS zoom', exact: true }).fill(originalCSSZoom);
            if (!wasDark) {
                await page.locator('#theme').click();
            }
        }
    }
    for (const region of ['header', 'footer']) {
        await page.locator(`#page-${region}`).uncheck();
    }
    await page.locator('#page-numbers').uncheck();
    await page.getByRole('textbox', { name: 'Document CSS', exact: true }).fill('');
    await page.waitForFunction(
        () =>
            document.getElementById('preview').contentDocument.getElementById('custom-style')
                .textContent === '',
    );
    const htmlColor = () =>
        preview.locator('#html-preview').evaluate((node) => getComputedStyle(node).color);
    assert.equal(
        await htmlColor(),
        await page.locator('body').evaluate((node) => getComputedStyle(node).color),
    );
    await page.locator('#theme').click();
    await page.waitForFunction(() => {
        const html = document
            .getElementById('preview')
            .contentDocument.getElementById('html-preview');
        return getComputedStyle(html).color === getComputedStyle(document.body).color;
    });
    assert.equal(
        await htmlColor(),
        await page.locator('body').evaluate((node) => getComputedStyle(node).color),
    );
    await page.locator('#theme').click();
    await page
        .getByRole('textbox', { name: 'Document CSS', exact: true })
        .fill('.document { color: rgb(123, 45, 67); }');
    await page.waitForFunction(
        () =>
            getComputedStyle(
                document.getElementById('preview').contentDocument.getElementById('html-preview'),
            ).color === 'rgb(123, 45, 67)',
    );
    await page.getByRole('textbox', { name: 'Document CSS', exact: true }).fill(originalCSS);
    await page.locator('#css-template').selectOption(originalTemplate);
    await page.locator('#markdown').fill(originalSource);
    await page.locator('#preview-print').click();
    await ready();
    assert.equal(await preview.locator('#html-preview').isVisible(), false);
    assert.equal(await preview.locator('#pages').isVisible(), true);
    assert.equal(await page.getByRole('button', { name: 'Fit horizontally' }).isVisible(), true);
    assert.equal(await page.getByRole('button', { name: 'Fit vertically' }).isVisible(), true);
    assert.equal(await page.locator('#zoom').inputValue(), 'fit-height');
    await page.locator('#preview-html').click();
    assert.equal(await page.locator('#zoom').inputValue(), String(htmlScale));
    await page.locator('#preview-print').click();
    await ready();
    await checkPageNumbers();
    const anchoredPreview = await page.locator('.preview-panel').boundingBox();
    for (const offset of [500, null]) {
        await page.evaluate((target) => {
            window.scrollTo(0, typeof target === 'number' ? target : document.body.scrollHeight);
        }, offset);
        assert.equal(
            (await page.locator('.preview-panel').boundingBox()).y,
            anchoredPreview.y,
            'Outside scrolling leaves the desktop preview anchored, including at the page bottom',
        );
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    assert.equal(
        await page
            .locator('.app-header')
            .evaluate((header) => getComputedStyle(header).backdropFilter),
        'blur(18px)',
        'Production CSS preserves the standard header backdrop blur',
    );
    const editorWidth = (await page.locator('.controls').boundingBox()).width;
    const previewWidth = (await page.locator('.preview-panel').boundingBox()).width;
    assert.ok(
        editorWidth > previewWidth && Math.abs(editorWidth / previewWidth - 1.1 / 0.9) < 0.05,
        'Editor and preview proportions are swapped',
    );
    assert.ok(
        (await page.locator('main').boundingBox()).width === 1275,
        'Desktop workspace uses 85% of the viewport width',
    );
    assert.ok(
        Math.abs((await page.locator('main').boundingBox()).x - 112.5) < 1,
        'Narrower workspace stays centered',
    );
    const splitter = page.getByRole('separator', { name: 'Resize editor and preview' });
    const handle = await splitter.boundingBox();
    const work = await page.locator('.workspace').boundingBox();
    const originalScroll = await page.evaluate(() => scrollY);
    await page.mouse.move(handle.x + handle.width / 2, handle.y + 40);
    await page.mouse.down();
    assert.equal(
        await page.evaluate(() => scrollY),
        originalScroll,
        'Grabbing the splitter does not scroll the page',
    );
    let previousEditorWidth = editorWidth;
    for (let step = 1; step <= 24; step++) {
        const start = handle.x + handle.width / 2;
        const end = work.x + work.width + 150;
        await page.mouse.move(start + ((end - start) * step) / 24, handle.y + 40);
        await page.evaluate(() => new Promise(requestAnimationFrame));
        const editor = await page.locator('.controls').boundingBox();
        const panelWidths = await page
            .locator('.controls > .panel')
            .evaluateAll((panels) => panels.map((panel) => panel.getBoundingClientRect().width));
        assert.ok(
            editor.width >= previousEditorWidth - 0.5,
            `Editor does not jump backward while dragging right: ${previousEditorWidth} → ${editor.width}`,
        );
        assert.ok(
            panelWidths.every((width) => Math.abs(width - editor.width) < 1),
            'Editor cards keep the column width throughout the drag',
        );
        assert.ok(
            Math.abs(editor.x - work.x) < 1,
            'Editor stays anchored to the workspace left edge',
        );
        previousEditorWidth = editor.width;
    }
    const rightLimit = await page.locator('.preview-panel').boundingBox();
    assert.ok(
        rightLimit.width >= 299 && rightLimit.width <= 301,
        'Dragging beyond the right edge keeps a stable preview minimum',
    );
    assert.equal(
        await page.evaluate(() => scrollY),
        originalScroll,
        'Dragging to the right limit does not jump vertically',
    );
    assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        'Dragging to the right limit does not overflow the workspace',
    );
    await page.mouse.move(work.x + work.width * 0.68, handle.y + 40, { steps: 8 });
    await page.mouse.up();
    assert.ok(
        (await page.locator('.controls').boundingBox()).width > editorWidth + 100,
        'Dragging widens the editor',
    );
    assert.equal(
        await page.locator('body').evaluate((node) => node.classList.contains('resizing-columns')),
        false,
    );
    const savedShare = await splitter.getAttribute('aria-valuenow');
    await page.reload();
    await page.locator('#visual-editor[data-state=ready]').waitFor();
    await ready();
    assert.equal(
        await splitter.getAttribute('aria-valuenow'),
        savedShare,
        'Column preference survives reload',
    );
    await splitter.focus();
    await page.keyboard.press('ArrowLeft');
    assert.ok(
        Number(await splitter.getAttribute('aria-valuenow')) < Number(savedShare),
        'Keyboard resizes columns',
    );
    await page.keyboard.press('End');
    assert.ok(
        (await page.locator('.preview-panel').boundingBox()).width >= 299,
        'Preview minimum width is enforced',
    );
    await page.keyboard.press('Enter');
    assert.equal(await splitter.getAttribute('aria-valuenow'), '55', 'Enter resets proportions');
    await page.locator('#library-toggle').click();
    const openWork = await page.locator('.workspace').boundingBox();
    const openHandle = await splitter.boundingBox();
    let openWidth = (await page.locator('.controls').boundingBox()).width;
    await page.mouse.move(openHandle.x + openHandle.width / 2, openHandle.y + 40);
    await page.mouse.down();
    for (let step = 1; step <= 16; step++) {
        const start = openHandle.x + openHandle.width / 2;
        await page.mouse.move(
            start + ((openWork.x + openWork.width + 100 - start) * step) / 16,
            openHandle.y + 40,
        );
        await page.evaluate(() => new Promise(requestAnimationFrame));
        const width = (await page.locator('.controls').boundingBox()).width;
        assert.ok(
            width >= openWidth - 0.5,
            'Right-edge drag stays monotonic with the library open',
        );
        openWidth = width;
    }
    await page.mouse.up();
    await page.locator('#library-toggle').click();
    await splitter.focus();
    await page.keyboard.press('Enter');
    assert.ok(
        (await rich.evaluate((node) => getComputedStyle(node).fontFamily)).includes('Consolas'),
    );
    assert.equal(await page.locator('#css-template').inputValue(), 'grayscale');
    for (const selector of ['h1', 'p', 'a', 'blockquote', 'th']) {
        const color = await preview
            .locator(selector)
            .first()
            .evaluate((node) => getComputedStyle(node).color);
        const channels = color.match(/\d+/g).map(Number);
        assert.ok(
            channels[0] === channels[1] && channels[1] === channels[2],
            `${selector} uses neutral grayscale`,
        );
    }
    assert.ok(
        await page.locator('.css-code-editor .syntax-name').count(),
        'CSS source has highlighted selectors',
    );
    await source(
        '# Markers\n\n**Bold** and *italic* and ~~gone~~ and `code` and [link](https://example.com).\n\n> Quote\n\n- Item\n\n```javascript\nconst answer = 42; // comment\n```',
    );
    assert.ok(
        await page.locator('#markdown').locator('xpath=..').locator('.hljs-section').count(),
        'Markdown source is highlighted',
    );
    await page.locator('#mode-visual').click();
    const markers = await rich.locator('.markdown-marker').allTextContents();
    for (const marker of [
        '# ',
        '**',
        '*',
        '~~',
        '`',
        '[',
        '](https://example.com)',
        '> ',
        '- ',
        '```javascript',
        '```',
    ]) {
        assert.ok(markers.includes(marker), `Visible Markdown marker: ${marker}`);
    }
    await rich.locator('.cm-content .syntax-keyword').first().waitFor();
    assert.ok(
        await rich.locator('.cm-content .syntax-number').count(),
        'Visual fenced editor highlights numbers',
    );
    assert.ok(
        await preview.locator('pre code .hljs-keyword').count(),
        'Printed code has syntax token spans',
    );
    assert.equal(
        await preview.locator('.markdown-marker').count(),
        0,
        'Visual delimiters stay out of print',
    );
    await rich.locator('h1').click();
    await page.keyboard.press('End');
    await page.keyboard.type(' edited');
    await ready();
    const markdown = await page.locator('#markdown').inputValue();
    assert.ok(
        markdown.startsWith('# Markers edited') && !markdown.includes('## Markers'),
        'Decorations do not become duplicate source tokens',
    );
    await page.locator('#css-template').selectOption('ocean');
    await ready();
    assert.equal(
        await preview.locator('h1').evaluate((node) => getComputedStyle(node).color),
        'rgb(21, 60, 98)',
    );
    assert.ok(
        (
            await preview
                .locator('.sheet .document')
                .first()
                .evaluate((node) => getComputedStyle(node).fontFamily)
        ).includes('Georgia'),
    );
    await page.locator('#css-template').selectOption('technical');
    await ready();
    assert.ok(
        (
            await preview
                .locator('.sheet .document')
                .first()
                .evaluate((node) => getComputedStyle(node).fontFamily)
        ).includes('Consolas'),
    );
    await page
        .getByRole('textbox', { name: 'Document CSS', exact: true })
        .fill('.document h1 { color: #123456; }');
    await ready();
    assert.equal(await page.locator('#css-template').inputValue(), 'custom');
    assert.equal(
        await preview.locator('h1').evaluate((node) => getComputedStyle(node).color),
        'rgb(18, 52, 86)',
    );
    await page.locator('#css-template').selectOption('grayscale');
    await ready();
    await page.locator('#library-toggle').click();
    await page.locator('#library-example').click();
    await page.locator('#library-close').click();
    await ready();
    await page.evaluate(() => window.scrollTo(0, 0));
    await mkdir('test-results', { recursive: true });
    await page.screenshot({ path: 'test-results/blue-studio.png', fullPage: true });
    await page.locator('#theme').click();
    await page.waitForFunction(
        () => getComputedStyle(document.body).backgroundColor === 'rgb(9, 15, 25)',
    );
    await page.waitForFunction(
        () =>
            getComputedStyle(document.querySelector('#visual-editor .ProseMirror')).color ===
            'rgb(213, 222, 235)',
    );
    await page.screenshot({ path: 'test-results/blue-studio-dark.png', fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(
        await splitter.isVisible(),
        false,
        'Mobile keeps stacked panels without a splitter',
    );
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: 'test-results/blue-studio-mobile.png', fullPage: true });
    assert.deepEqual(errors, []);
    console.log(
        'Appearance checks passed: widths, monospace, visible syntax markers, source/fence highlighting, grayscale default, CSS templates/customization, dark/mobile layout.',
    );
} finally {
    await browser.close();
    server.close();
}
