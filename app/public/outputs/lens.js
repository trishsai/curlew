// The display extension point. An answer is spoken first; a display shows a short, paged copy of it.
// Today that display is the 600 by 600 lens. Another one (a small LCD, a single line of text) supplies
// its own page size and `draw` function, and nothing else in the app changes. See docs/architecture.md.
import { paginate } from '../core/pages.js';

/**
 * @param {object} display
 * @param {number} display.pageSize  how many characters fit on one screen
 * @param {(view: {text: string, page: number, pages: number}) => void} display.draw
 */
export function createPagedDisplay({ pageSize, draw }) {
  let pages = [''];
  let page = 0;
  const at = (n) => {
    page = (n + pages.length) % pages.length;
    const view = { text: pages[page], page: page + 1, pages: pages.length };
    draw(view);
    return view;
  };
  return {
    show(answer) {
      pages = paginate(answer, pageSize);
      return at(0);
    },
    /** The next page, wrapping round to the first. */
    next: () => at(page + 1),
  };
}
