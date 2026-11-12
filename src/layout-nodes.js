export const heading = (node) => /^H[1-6]$/.test(node?.tagName);
export const manualBreak = (node) => node?.classList?.contains('page-break');
export const empty = (node) =>
    !node.textContent.trim() &&
    !(node.nodeType === 1 && node.matches('img,table,input,hr,.diagram,.math-display')) &&
    !node.querySelector?.('img,table,input,hr,.diagram,.math-display');
