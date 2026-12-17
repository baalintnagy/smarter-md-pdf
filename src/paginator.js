import { ContentSplitter } from './content-splitter.js';
import { heading, manualBreak, empty } from './layout-nodes.js';
import { automaticScaleRange, readableFloor } from './scaling.js';
import { DEFAULT_PAGE_NUMBER_FORMAT, formatPageNumber } from './page-numbers.js';
import { appendPageSnippet } from './page-snippets.js';

const MM = 96 / 25.4;
const scalable = (node) =>
    /^(P|TABLE|PRE|UL|OL|BLOCKQUOTE|FIGURE|IMG|DIV|SECTION)$/.test(node?.tagName) &&
    !node.querySelector('h1,h2,h3,h4,h5,h6');

/** Measure candidate block adjustments without changing surrounding typography. */
export class Paginator {
    constructor(document) {
        this.document = document;
        this.splitter = new ContentSplitter(document);
    }

    paginate(fragment, settings, snippets = []) {
        const doc = this.document;
        const root = doc.getElementById('pages');
        root.replaceChildren();
        const [headerMargin, footerMargin] = ['header', 'footer'].map((region) => {
            const snippet = snippets.find((item) => item.region === region);
            const minimum = region === 'footer' && settings.pageNumbers ? 12 : 0;
            return Math.max(
                settings.margin,
                snippet ? snippet.edge + snippet.height / MM + 2 : minimum,
            );
        });
        const bodyHeight = settings.height - headerMargin - footerMargin;
        if (bodyHeight < 10) {
            throw new Error(
                'Shorten the header or footer to leave at least 10 mm for the document.',
            );
        }
        const queue = [...fragment.childNodes];
        const probe = doc.createElement('div');
        probe.className = 'document';
        probe.style.cssText = `position:absolute;visibility:hidden;left:-100000px;width:${settings.width - 2 * settings.margin}mm`;
        root.append(probe);
        probe.append(...queue);
        const range =
            settings.scaleMode === 'auto'
                ? automaticScaleRange(queue, doc)
                : { minScale: settings.minScale, maxScale: settings.maxScale };
        const floors = new WeakMap();
        for (const node of queue) {
            if (node.nodeType === 1) {
                floors.set(node, readableFloor(node, doc));
            }
        }
        probe.replaceChildren();
        probe.remove();
        const width = (settings.width - 2 * settings.margin) * MM;
        const height = bodyHeight * MM;
        const base = range.maxScale / 100;
        const pages = [];
        const warnings = new Set();
        let page;
        const createPage = () => {
            const slot = doc.createElement('div');
            slot.className = 'page-slot';
            const sheet = doc.createElement('article');
            sheet.className = 'sheet';
            sheet.style.width = `${settings.width}mm`;
            sheet.style.height = `${settings.height}mm`;
            const body = doc.createElement('div');
            body.className = 'page-body';
            body.style.left = `${settings.margin}mm`;
            body.style.top = `${headerMargin}mm`;
            const content = doc.createElement('div');
            content.className = 'document';
            content.style.width = `${width / base}px`;
            content.style.transformOrigin = 'top left';
            content.style.transform = `scale(${base})`;
            body.append(content);
            sheet.append(body);
            slot.append(sheet);
            root.append(slot);
            page = { slot, sheet, content, scale: base };
            pages.push(page);
        };
        const fits = () =>
            page.content.getBoundingClientRect().height <= height + 0.25 &&
            page.content.scrollWidth * base <= width + 1;
        const reset = (node) => {
            if (node.nodeType === 1) {
                node.style.removeProperty('zoom');
                delete node.dataset.layoutScale;
            }
        };
        const minimum = (node) => {
            if (!settings.smart) {
                return 1;
            }
            const legible =
                settings.scaleMode === 'auto' ? (floors.get(node) ?? readableFloor(node, doc)) : 0;
            return Math.min(1, Math.max(range.minScale / 100, legible) / base);
        };
        const applyScale = (node, scale) => {
            node.style.zoom = String(scale);
            node.dataset.layoutScale = String(Math.round(scale * base * 100));
        };
        const fitGroup = (group) => {
            group.forEach(reset);
            if (fits()) {
                return true;
            }
            if (!settings.smart) {
                return false;
            }
            const candidates = group
                .filter(scalable)
                .sort(
                    (a, b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height,
                );
            // Try individual elements before combinations. Existing content never shrinks to fit a new block.
            for (const combination of [
                ...candidates.map((node) => [node]),
                ...(candidates.length > 1 ? [candidates] : []),
            ]) {
                for (
                    let percent = 99;
                    percent >= Math.floor(Math.min(...combination.map(minimum)) * 100);
                    percent--
                ) {
                    for (const node of combination) {
                        applyScale(node, Math.max(percent / 100, minimum(node)));
                    }
                    if (fits()) {
                        return true;
                    }
                }
                combination.forEach(reset);
            }
            return false;
        };
        const freshHeight = (group) => {
            const probe = page.content.cloneNode(false);
            probe.style.position = 'absolute';
            probe.style.visibility = 'hidden';
            probe.style.left = '-100000px';
            probe.append(...group.map((node) => node.cloneNode(true)));
            page.sheet.append(probe);
            const measured = probe.getBoundingClientRect().height;
            probe.remove();
            return measured;
        };
        const splitCollection = (container, group, count, parts, minimumCount = 3) => {
            if (count < 2) {
                return null;
            }
            const before = [...page.content.childNodes].slice(0, -group.length);
            const fresh = before.length === 0;
            // Relax the configured minimum only when a fresh page cannot accommodate it.
            const rowFloors = settings.smart
                ? fresh
                    ? Array.from({ length: minimumCount }, (_, index) => minimumCount - index)
                    : [minimumCount]
                : [1];
            for (const rowFloor of rowFloors) {
                if (count < rowFloor * 2) {
                    continue;
                }
                // Prefer a natural-size split over shrinking a fragment just to squeeze in one more row.
                // Targeted shrinking is worthwhile when it avoids an otherwise orphaned heading/table.
                for (const allowShrink of settings.smart ? [false, true] : [false]) {
                    let low = rowFloor,
                        high = count - rowFloor,
                        best = 0;
                    let shown = container;
                    while (low <= high) {
                        const cut = Math.floor((low + high) / 2);
                        const [first] = parts(container, cut);
                        shown.replaceWith(first);
                        shown = first;
                        const fitsHere = allowShrink
                            ? fitGroup([...group.slice(0, -1), first])
                            : fits();
                        if (fitsHere) {
                            best = cut;
                            low = cut + 1;
                        } else {
                            high = cut - 1;
                        }
                    }
                    shown.replaceWith(container);
                    if (best) {
                        const [first, rest] = parts(container, best);
                        container.replaceWith(first);
                        if (allowShrink) {
                            fitGroup([...group.slice(0, -1), first]);
                        }
                        return rest;
                    }
                }
            }
            return null;
        };
        createPage();
        let operations = 0;
        while (queue.length) {
            if (++operations > 20000) {
                throw new Error(
                    'Document is too complex to paginate. Reduce its size or simplify the CSS.',
                );
            }
            const node = queue.shift();
            if (manualBreak(node)) {
                if (page.content.childNodes.length) {
                    createPage();
                }
                continue;
            }
            const group = [node];
            if (settings.smart) {
                while (
                    (heading(group.at(-1)) || empty(group.at(-1))) &&
                    queue.length &&
                    !manualBreak(queue[0])
                ) {
                    group.push(queue.shift());
                }
            }
            // A compact subsection should travel as a unit, not just its heading and first item.
            // Stop at any following heading or explicit break; larger sections remain splittable.
            let shortSection = false;
            if (settings.smart && heading(node)) {
                const following = [];
                for (const candidate of queue) {
                    if (heading(candidate) || manualBreak(candidate)) {
                        break;
                    }
                    following.push(candidate);
                }
                if (freshHeight([...group, ...following]) <= height / 3) {
                    group.push(...queue.splice(0, following.length));
                    shortSection = true;
                }
            }
            const previousCount = page.content.childNodes.length;
            page.content.append(...group);
            if (fitGroup(group)) {
                continue;
            }
            if (shortSection && previousCount) {
                group.forEach((item) => item.remove());
                group.forEach(reset);
                queue.unshift(...group);
                createPage();
                continue;
            }
            const tail = group.at(-1);
            if (tail.tagName === 'TABLE') {
                const rest = splitCollection(
                    tail,
                    group,
                    this.tableRows(tail).length,
                    (table, cut) => this.tableParts(table, cut),
                    settings.minTableRows ?? 3,
                );
                if (rest) {
                    queue.unshift(rest);
                    createPage();
                    continue;
                }
            }
            if (['UL', 'OL'].includes(tail.tagName)) {
                const rest = splitCollection(tail, group, tail.children.length, (list, cut) =>
                    this.listParts(list, cut),
                );
                if (rest) {
                    queue.unshift(rest);
                    createPage();
                    continue;
                }
                // Never degrade to one-item wrappers in the remaining space at a page bottom.
                if (previousCount) {
                    group.forEach((item) => item.remove());
                    group.forEach(reset);
                    queue.unshift(...group);
                    createPage();
                    continue;
                }
            }
            const pieces = this.splitContainer(tail, settings.smart);
            if (pieces) {
                group.forEach((item) => item.remove());
                queue.unshift(...group.slice(0, -1), ...pieces);
                continue;
            }
            if (tail.tagName === 'P') {
                reset(tail);
                const remainder = this.splitText(
                    tail,
                    fits,
                    settings.smart,
                    settings.minTableRows ?? 3,
                    !previousCount,
                );
                if (remainder) {
                    queue.unshift(remainder);
                    createPage();
                    continue;
                }
            }
            if (previousCount) {
                group.forEach((item) => item.remove());
                group.forEach(reset);
                queue.unshift(...group);
                createPage();
                continue;
            }
            // On an empty page, split oversized text beneath its heading rather than stranding the heading.
            reset(tail);
            const remainder = this.splitText(
                tail,
                fits,
                settings.smart,
                settings.minTableRows ?? 3,
            );
            if (remainder) {
                queue.unshift(remainder);
                createPage();
                continue;
            }
            warnings.add(
                'A block exceeds the printable area at the minimum scale. Increase paper size, reduce margins/scale, or adjust its CSS.',
            );
            fitGroup(group);
            page.sheet.style.overflow = 'visible';
            if (queue.length) {
                createPage();
            }
        }
        if (pages.length > 1 && !pages.at(-1).content.childNodes.length) {
            pages.pop().slot.remove();
        }
        const pageNumberInk = settings.pageNumbers
            ? doc.defaultView.getComputedStyle(pages[0].content).color
            : '';
        pages.forEach((item, index) => {
            for (const snippet of snippets) {
                if (!appendPageSnippet(item.sheet, snippet, index + 1, pages.length)) {
                    warnings.add(
                        `A page ${snippet.region} overflows. Shorten it or adjust its CSS.`,
                    );
                }
            }
            if (settings.pageNumbers) {
                const number = doc.createElement('div');
                number.className = 'page-number';
                number.style.setProperty('--page-number-ink', pageNumberInk);
                number.textContent = formatPageNumber(
                    settings.pageNumberFormat ?? DEFAULT_PAGE_NUMBER_FORMAT,
                    index + 1,
                    pages.length,
                );
                item.sheet.append(number);
            }
            const scales = [...item.content.querySelectorAll('[data-layout-scale]')].map((node) =>
                Number(node.dataset.layoutScale),
            );
            item.minScale = scales.length ? Math.min(range.maxScale, ...scales) : range.maxScale;
            const caption = doc.createElement('div');
            caption.className = 'page-caption';
            caption.textContent = `PAGE ${index + 1} / ${pages.length} · ${item.minScale < range.maxScale ? `${item.minScale}–${range.maxScale}%` : `${range.maxScale}%`}`;
            item.slot.append(caption);
        });
        return { pages, warnings: [...warnings], scaleRange: range };
    }

    tableRows(table) {
        return this.splitter.tableRows(table);
    }

    tableParts(table, cut) {
        return this.splitter.tableParts(table, cut);
    }

    listParts(list, cut) {
        return this.splitter.listParts(list, cut);
    }

    splitContainer(node, smart = true) {
        return this.splitter.splitContainer(node, smart);
    }

    splitText(node, fits, smart = true, minimumLines = 3, fresh = true) {
        return this.splitter.splitText(node, fits, smart, minimumLines, fresh);
    }
}
