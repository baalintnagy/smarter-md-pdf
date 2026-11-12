import { heading, empty } from './layout-nodes.js';

/** Split DOM content while retaining markup, numbering, and heading constraints. */
export class ContentSplitter {
    constructor(document) {
        this.document = document;
    }

    tableRows(table) {
        return [...table.querySelectorAll(':scope > tbody > tr')];
    }

    tableParts(table, cut) {
        const first = table.cloneNode(true),
            rest = table.cloneNode(true);
        for (const part of [first, rest]) {
            part.style.removeProperty('zoom');
            delete part.dataset.layoutScale;
        }
        this.tableRows(first)
            .slice(cut)
            .forEach((row) => row.remove());
        this.tableRows(rest)
            .slice(0, cut)
            .forEach((row) => row.remove());
        first.querySelectorAll(':scope > tfoot').forEach((footer) => footer.remove());
        rest.querySelectorAll(':scope > caption').forEach((caption) => caption.remove());
        return [first, rest];
    }

    listParts(list, cut) {
        const first = list.cloneNode(true),
            rest = list.cloneNode(true);
        for (const part of [first, rest]) {
            part.style.removeProperty('zoom');
            delete part.dataset.layoutScale;
        }
        [...first.children].slice(cut).forEach((item) => item.remove());
        [...rest.children].slice(0, cut).forEach((item) => item.remove());
        if (list.tagName === 'OL') {
            const direction = list.reversed ? -1 : 1;
            const start = list.hasAttribute('start')
                ? list.start
                : list.reversed
                  ? list.children.length
                  : 1;
            first.start = start;
            let next = start;
            for (const item of [...list.children].slice(0, cut)) {
                next = (item.hasAttribute('value') ? item.value : next) + direction;
            }
            rest.start = next;
        }
        return [first, rest];
    }

    splitContainer(node, smart = true) {
        if (
            node.nodeType !== 1 ||
            !['UL', 'OL', 'BLOCKQUOTE', 'DIV', 'SECTION'].includes(node.tagName) ||
            node.children.length <= 1
        ) {
            return null;
        }
        let itemIndex = 0;
        const groups = [];
        for (const child of node.childNodes) {
            if (child.nodeType === 3 && !child.textContent.trim()) {
                continue;
            }
            const previous = groups.at(-1);
            if (smart && previous && (heading(previous.at(-1)) || empty(previous.at(-1)))) {
                previous.push(child);
            } else {
                groups.push([child]);
            }
        }
        // A heading chain and its first content block are indivisible at this level.
        // Text splitting below can still divide an oversized paragraph inside that wrapper.
        if (groups.length <= 1) {
            return null;
        }
        return groups.map((children) => {
            const wrapper = node.cloneNode(false);
            wrapper.style.removeProperty('zoom');
            delete wrapper.dataset.layoutScale;
            if (node.tagName === 'OL') {
                wrapper.start = (node.start || 1) + itemIndex;
            }
            itemIndex += children.filter((child) => child.nodeName === 'LI').length;
            wrapper.append(...children.map((child) => child.cloneNode(true)));
            return wrapper;
        });
    }

    splitText(node, fits, smart = true, minimumLines = 3, fresh = true) {
        if (
            node.nodeType === 1 &&
            (node.matches('.math-source,.diagram') || node.querySelector('.katex'))
        ) {
            return null;
        }
        if (
            node.nodeType !== 1 ||
            heading(node) ||
            /^(TABLE|IMG)$/.test(node.tagName) ||
            node.querySelector('img,table,input') ||
            node.textContent.length < 2
        ) {
            return null;
        }
        const original = node.cloneNode(true);
        const text = original.textContent;
        // Never cut inside a nested heading or leave it without following text.
        let protectedEnd = 0;
        if (smart) {
            const walker = this.document.createTreeWalker(original, 4);
            let current;
            let offset = 0;
            while ((current = walker.nextNode())) {
                offset += current.length;
                if (current.parentElement.closest('h1,h2,h3,h4,h5,h6')) {
                    protectedEnd = offset;
                }
            }
        }
        const boundaries = [...text.matchAll(/\s+/g)]
            .map((match) => match.index + match[0].length)
            .filter((position) => !protectedEnd || text.slice(protectedEnd, position).trim());
        if (!boundaries.length) {
            for (let i = 1; i < text.length; i++) {
                if (i > protectedEnd) {
                    boundaries.push(i);
                }
            }
        }
        const rangePart = (start, end) => {
            const walker = this.document.createTreeWalker(original, 4);
            let current;
            let offset = 0;
            let startNode;
            let endNode;
            let startOffset;
            let endOffset;
            while ((current = walker.nextNode())) {
                const next = offset + current.length;
                if (!startNode && start <= next) {
                    startNode = current;
                    startOffset = start - offset;
                }
                if (end <= next) {
                    endNode = current;
                    endOffset = end - offset;
                    break;
                }
                offset = next;
            }
            const range = this.document.createRange();
            range.setStart(startNode, startOffset);
            range.setEnd(endNode, endOffset);
            return range.cloneContents();
        };
        let low = 0;
        let high = boundaries.length - 1;
        let best = 0;
        while (low <= high) {
            const middle = Math.floor((low + high) / 2);
            const position = boundaries[middle];
            node.replaceChildren(rangePart(0, position));
            if (fits()) {
                best = position;
                low = middle + 1;
            } else {
                high = middle - 1;
            }
        }
        if (!best || best >= text.length) {
            node.replaceChildren(...original.childNodes);
            return null;
        }
        if (smart) {
            // Measure wrapped text lines at the fragment's actual width, preserving inline markup.
            const lineCount = (start, end) => {
                node.replaceChildren(rangePart(start, end));
                const range = this.document.createRange();
                const walker = this.document.createTreeWalker(node, 4);
                const rects = [];
                let current;
                while ((current = walker.nextNode())) {
                    range.selectNodeContents(current);
                    rects.push(...range.getClientRects());
                }
                rects.sort((a, b) => a.top - b.top);
                let lines = 0;
                let center = -Infinity;
                for (const rect of rects) {
                    if (rect.width && rect.height && rect.top > center) {
                        lines++;
                        center = rect.top + rect.height / 2;
                    }
                }
                return lines;
            };
            const candidates = boundaries.filter((position) => position <= best).reverse();
            let selected = 0;
            let bestFloor = 0;
            for (const position of candidates) {
                const floor = Math.min(lineCount(0, position), lineCount(position, text.length));
                if (floor >= minimumLines) {
                    selected = position;
                    break;
                }
                if (fresh && floor > bestFloor) {
                    selected = position;
                    bestFloor = floor;
                }
            }
            if (!selected) {
                node.replaceChildren(...original.childNodes);
                return null;
            }
            best = selected;
        }
        node.replaceChildren(rangePart(0, best));
        const rest = original.cloneNode(false);
        rest.append(rangePart(best, text.length));
        return rest;
    }
}
