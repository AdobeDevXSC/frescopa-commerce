import { readBlockConfig } from '../../scripts/aem.js';
import { getProductSku, fetchIndex } from '../../scripts/commerce.js';
import { loadFragment } from '../fragment/fragment.js';

function parseList(value) {
  // The index serves multi-value properties as arrays; older output was a JSON string
  if (Array.isArray(value)) return value;
  try {
    const list = JSON.parse(value);
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

export default async function decorate(block) {
  const { type, position } = readBlockConfig(block);

  try {
    const filters = {};
    if (!type) {
      throw new Error('No type found in enrichment block configuration');
    }

    if (type === 'product') {
      const productSku = getProductSku();
      if (!productSku) {
        throw new Error('No product SKU found in URL');
      }
      filters.products = productSku;
    }

    if (type === 'category') {
      const plpBlock = document.querySelector('.product-list-page');
      if (!plpBlock) {
        throw new Error('No product list page block found');
      }

      const category = plpBlock.dataset?.urlpath || readBlockConfig(plpBlock).urlpath;
      if (!category) {
        throw new Error('No category ID found in product list page block');
      }
      filters.categories = category;
    }

    if (position) {
      filters.positions = position;
    }

    const index = await fetchIndex('enrichment/enrichment');
    const matchingFragments = index.data
      .filter((fragment) => Object.keys(filters)
        .every((filterKey) => parseList(fragment[filterKey]).includes(filters[filterKey])))
      .map((fragment) => fragment.path);

    (await Promise.all(matchingFragments.map((path) => loadFragment(path))))
      .filter((fragment) => fragment)
      .forEach((fragment) => {
        const sections = fragment.querySelectorAll(':scope .section');
        const blockSection = block.closest('.section');

        if (sections.length === 1) {
          // Single section: replace the block with the section content
          blockSection.classList.add(...sections[0].classList);
          const wrapper = block.closest('.enrichment-wrapper');
          Array.from(sections[0].children)
            .forEach((child) => wrapper.parentNode.insertBefore(child, wrapper));
        } else if (sections.length > 1) {
          // Multiple sections: insert them after the block's section
          Array.from(sections)
            .reverse()
            .forEach((section) => blockSection.parentNode
              .insertBefore(section, blockSection.nextSibling));
        }
      });
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error(error);
  } finally {
    block.closest('.enrichment-wrapper')?.remove();
  }
}
