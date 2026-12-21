import { getSession, priceBookFor, SESSION_EVENT } from '../../scripts/account.js';
import { audienceMatches, currentAudience, parseRows } from './audience.js';

/**
 * Shows its content only to the configured audience (member, guest or all).
 * @param {Element} block The targeted-block element
 */
export default async function decorate(block) {
  const { audience, fragment, content } = parseRows([...block.children]);
  const holder = document.createElement('div');
  holder.className = 'targeted-block-content';
  if (content) holder.append(...content.children);
  block.replaceChildren(holder);

  let fragmentLoaded = false;
  const update = async () => {
    const show = audienceMatches(audience, currentAudience(getSession(), priceBookFor));
    block.hidden = !show;
    if (show && fragment && !fragmentLoaded) {
      fragmentLoaded = true;
      const { loadFragment } = await import('../fragment/fragment.js');
      const main = await loadFragment(fragment);
      if (main) {
        holder.replaceChildren(...main.querySelectorAll(':scope > .section > *'));
      } else {
        fragmentLoaded = false;
      }
    }
  };

  window.addEventListener(SESSION_EVENT, update);
  window.addEventListener('storage', update);
  window.addEventListener('pageshow', update);
  await update();
}
