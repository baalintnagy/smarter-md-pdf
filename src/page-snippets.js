import { formatPageNumber } from './page-numbers.js';

/** Stage snippets with the same width and styles used on the printed page. */
export function stagePageSnippets(staging, renderer, assets, settings) {
    const doc = staging.ownerDocument;
    const width = settings.width - 2 * Math.max(settings.margin, 3);
    const snippets = [];
    for (const [region, source, edge] of [
        ['header', settings.pageHeader, 6],
        ['footer', settings.pageFooter, settings.pageNumbers ? 12 : 6],
    ]) {
        if (!source.trim()) {
            continue;
        }
        const { fragment, missingImages } = renderer.render(source, doc, assets);
        if (!fragment.hasChildNodes()) {
            continue;
        }
        const element = doc.createElement(region);
        element.className = `document page-${region}`;
        element.style.width = `${width}mm`;
        element.append(fragment);
        staging.append(element);
        snippets.push({ region, element, edge, missingImages });
    }
    return snippets;
}

export function appendPageSnippet(sheet, snippet, page, pages) {
    const { element, region, edge, height } = snippet;
    const copy = element.cloneNode(true);
    copy.style[region === 'header' ? 'top' : 'bottom'] = `${edge}mm`;
    const doc = sheet.ownerDocument;
    const text = doc.createTreeWalker(copy, doc.defaultView.NodeFilter.SHOW_TEXT);
    while (text.nextNode()) {
        text.currentNode.data = formatPageNumber(text.currentNode.data, page, pages);
    }
    sheet.append(copy);
    return copy.offsetHeight <= height + 1 && copy.scrollWidth <= copy.clientWidth + 1;
}
