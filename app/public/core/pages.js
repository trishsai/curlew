// Split an answer into screens that fit a small display, on word boundaries.
export function paginate(text, size = 140) {
  const pages = [];
  let page = '';
  for (let word of text.trim().split(/\s+/)) {
    while (word.length > size) {
      if (page) { pages.push(page); page = ''; }
      pages.push(word.slice(0, size));
      word = word.slice(size);
    }
    if (page && page.length + 1 + word.length > size) { pages.push(page); page = ''; }
    page = page ? `${page} ${word}` : word;
  }
  if (page) pages.push(page);
  return pages.length ? pages : [''];
}
