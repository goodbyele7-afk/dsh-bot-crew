// Line-level LCS diff (trimmed/capped to keep CPU bounded on large files)
export function diffLines(oldText = '', newText = '') {
  const cap = (s) => String(s ?? '').slice(0, 200 * 1024).replace(/\r\n/g, '\n').split('\n');
  const a = cap(oldText);
  const b = cap(newText);
  // Strip common prefix & suffix for speed
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }

  const pre = a.slice(0, start).map((text) => ({ kind: 'same', text }));
  const suf = a.slice(endA).map((text) => ({ kind: 'same', text }));
  const midA = a.slice(start, endA);
  const midB = b.slice(start, endB);

  // Simple DP LCS when sizes are modest, else fall back to line-by-line replacement chunks
  let mid = [];
  if (midA.length * midB.length <= 250000) {
    const m = midA.length, n = midB.length;
    const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        dp[i][j] = midA[i] === midB[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    let i = 0, j = 0;
    while (i < m && j < n) {
      if (midA[i] === midB[j]) { mid.push({ kind: 'same', text: midA[i] }); i++; j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) { mid.push({ kind: 'del', text: midA[i] }); i++; }
      else { mid.push({ kind: 'add', text: midB[j] }); j++; }
    }
    while (i < m) mid.push({ kind: 'del', text: midA[i++] });
    while (j < n) mid.push({ kind: 'add', text: midB[j++] });
  } else {
    const max = Math.max(midA.length, midB.length);
    for (let k = 0; k < max; k++) {
      if (k < midA.length) mid.push({ kind: 'del', text: midA[k] });
      if (k < midB.length) mid.push({ kind: 'add', text: midB[k] });
    }
  }
  return [...pre, ...mid, ...suf].slice(0, 4000);
}
