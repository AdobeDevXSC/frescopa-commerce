// Product Discovery Dropins
import SearchResults from '@dropins/storefront-product-discovery/containers/SearchResults.js';
import Facets from '@dropins/storefront-product-discovery/containers/Facets.js';
import SortBy from '@dropins/storefront-product-discovery/containers/SortBy.js';
import Pagination from '@dropins/storefront-product-discovery/containers/Pagination.js';
import { render as provider } from '@dropins/storefront-product-discovery/render.js';
import { Button, Icon, provider as UI } from '@dropins/tools/components.js';
import { search } from '@dropins/storefront-product-discovery/api.js';
import { tryRenderAemAssetsImage } from '@dropins/tools/lib/aem/assets.js';
// Event Bus
import { events } from '@dropins/tools/event-bus.js';
// AEM
import { readBlockConfig } from '../../scripts/aem.js';
import { fetchPlaceholders, getProductLink } from '../../scripts/commerce.js';
import { getSearchStateFromUrl, applySearchStateToUrl, parseFilter } from './search-url.js';

// Initializers
import '../../scripts/initializers/search.js';

export default async function decorate(block) {
  const labels = await fetchPlaceholders();

  const config = readBlockConfig(block);
  const pageSize = parseInt(config.pagesize, 10) || 9;

  const fragment = document.createRange().createContextualFragment(`
    <div class="search__wrapper">
      <div class="search__result-info" role="status" aria-live="polite"></div>
      <div class="search__view-facets"></div>
      <div class="search__facets"></div>
      <div class="search__product-sort"></div>
      <div class="search__product-list"></div>
      <div class="search__pagination"></div>
    </div>
  `);

  const $resultInfo = fragment.querySelector('.search__result-info');
  const $viewFacets = fragment.querySelector('.search__view-facets');
  const $facets = fragment.querySelector('.search__facets');
  const $productSort = fragment.querySelector('.search__product-sort');
  const $productList = fragment.querySelector('.search__product-list');
  const $pagination = fragment.querySelector('.search__pagination');

  block.innerHTML = '';
  block.appendChild(fragment);

  // Add url path back to the block for enrichment, incase enrichment block is
  // executed after the plp block and block config is not available
  if (config.urlpath) {
    block.dataset.urlpath = config.urlpath;
  }

  const searchState = getSearchStateFromUrl(new URL(window.location.href));

  // Default visibility filter for all of our requests
  const visibilityFilter = { attribute: 'visibility', in: ['Search', 'Catalog, Search'] };
  const userFilters = searchState.filter.filter((f) => f.attribute !== 'visibility');
  // Fixed filters authored on the page, same syntax as the URL `filter` param
  // (e.g. `roast_level:Dark|certifications:Organic,Fair trade`)
  const pageFilters = parseFilter(config.filter);

  // Normalize URL (e.g. pipe-separated filter values)
  const normalizedUrl = new URL(window.location.href);
  applySearchStateToUrl(normalizedUrl, searchState);
  window.history.replaceState({}, '', normalizedUrl.toString());

  // Request search based on the page type on block load
  if (config.urlpath || config.category) {
    // Category page: `urlpath` filters on the ACO category path, `category` on the
    // catalog "category" attribute (the demo catalog is categorised by attribute)
    const categoryFilter = config.category
      ? { attribute: 'category', eq: config.category }
      : { attribute: 'categoryPath', eq: config.urlpath };
    await search({
      phrase: '', // search all products in the category
      currentPage: searchState.currentPage,
      pageSize,
      sort: searchState?.sort?.length ? searchState.sort : [{ attribute: 'position', direction: 'DESC' }],
      filter: [
        categoryFilter,
        ...pageFilters,
        // Always add visibility filter to the request
        visibilityFilter,
        ...userFilters,
      ],
    }).catch(() => {
      console.error('Error searching for products');
    });
  } else {
    // Search page: dropin uses only the request (no URL parsing).
    await search({
      phrase: searchState.phrase,
      currentPage: searchState.currentPage,
      pageSize,
      sort: searchState.sort,
      // Always add visibility filter to the request
      filter: [visibilityFilter, ...pageFilters, ...userFilters],
    }).catch((e) => {
      console.error('Error searching for products', e);
    });
  }

  // Badge: a catalog "badge" attribute wins, then Sale (price drop), then Sold out
  const getBadge = (product) => {
    const custom = product.attributes?.find((a) => a.name === 'badge')?.value;
    if (custom) return { type: 'custom', label: String(custom) };
    const price = product.price || product.priceRange?.minimum;
    const regular = Number(price?.regular?.amount?.value);
    const final = Number(price?.final?.amount?.value);
    if (regular && final && final < regular) return { type: 'sale', label: 'Sale' };
    if (product.inStock === false) return { type: 'out', label: 'Sold out' };
    return null;
  };

  await Promise.all([
    // Sort By
    provider.render(SortBy, {})($productSort),

    // Pagination
    provider.render(Pagination, {
      onPageChange: () => {
        // scroll to the top of the page
        window.scrollTo({ top: 0, behavior: 'smooth' });
      },
    })($pagination),

    // View Facets Button
    UI.render(Button, {
      children: labels.Global?.Filters || 'Filters',
      icon: Icon({ source: 'Burger' }),
      variant: 'secondary',
      onClick: () => {
        $facets.classList.toggle('search__facets--visible');
      },
    })($viewFacets),

    // Facets
    provider.render(Facets, {})($facets),
    // Product List
    provider.render(SearchResults, {
      routeProduct: (product) => getProductLink(product.urlKey, product.sku),
      slots: {
        ProductImage: (ctx) => {
          const { product, defaultImageProps } = ctx;
          const anchorWrapper = document.createElement('a');
          anchorWrapper.href = getProductLink(product.urlKey, product.sku);
          // The product name link below the image is the single accessible link
          anchorWrapper.setAttribute('aria-hidden', 'true');
          anchorWrapper.tabIndex = -1;

          const badge = getBadge(product);
          // The dropin re-renders the link's contents, so a badge sits beside the link
          // inside a frame; the frame replaces the slot in one step.
          const target = badge ? { replaceWith: () => {} } : ctx;

          tryRenderAemAssetsImage(target, {
            alias: product.sku,
            imageProps: defaultImageProps,
            wrapper: anchorWrapper,
            params: {
              width: defaultImageProps.width,
              height: defaultImageProps.height,
            },
          });

          if (badge) {
            const frame = document.createElement('div');
            frame.className = 'plp-image-link';
            const tag = document.createElement('span');
            tag.className = `plp-badge plp-badge--${badge.type}`;
            tag.textContent = badge.label;
            frame.append(anchorWrapper, tag);
            ctx.replaceWith(frame);
          }
        },
        // Browse-only: no cart or wishlist (buy flow stays on frescopa.coffee)
        ProductActions: (ctx) => ctx.replaceWith(document.createElement('div')),
      },
    })($productList),
  ]);

  // Card links wrapping visible text (price) must be named by that text (label-in-name)
  const fixCardLinks = () => {
    $productList.querySelectorAll('.dropin-product-item-card a[aria-label]').forEach((a) => {
      if (a.textContent.trim()) a.removeAttribute('aria-label');
    });
  };
  new MutationObserver(fixCardLinks).observe($productList, { childList: true, subtree: true });

  // Collapsible facets: click (or Enter/Space) on a facet title to fold it
  const toggleFacet = (header) => {
    const facet = header.closest('.product-discovery-facet');
    if (!facet) return;
    const collapsed = facet.classList.toggle('is-collapsed');
    header.setAttribute('aria-expanded', String(!collapsed));
  };
  $facets.addEventListener('click', (e) => {
    const header = e.target.closest('.product-discovery-facet__header');
    if (header) toggleFacet(header);
  });
  $facets.addEventListener('keydown', (e) => {
    const header = e.target.closest('.product-discovery-facet__header');
    if (header && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      toggleFacet(header);
    }
  });
  new MutationObserver(() => {
    $facets.querySelectorAll('.product-discovery-facet__header:not([role])').forEach((header) => {
      header.setAttribute('role', 'button');
      header.setAttribute('tabindex', '0');
      const facet = header.closest('.product-discovery-facet');
      header.setAttribute('aria-expanded', String(!facet?.classList.contains('is-collapsed')));
    });
  }).observe($facets, { childList: true, subtree: true });

  // Listen for search results (event is fired before the block is rendered; eager: true)
  events.on('search/result', (payload) => {
    const totalCount = payload.result?.totalCount || 0;

    block.classList.toggle('product-list-page--empty', totalCount === 0);

    // Results Info
    $resultInfo.innerHTML = payload.request?.phrase
      ? `${totalCount} results found for <strong>"${payload.request.phrase}"</strong>.`
      : `${totalCount} results found.`;

    // Update the view facets button with the number of filters
    if (payload.request.filter.length > 0) {
      $viewFacets.querySelector('button').setAttribute('data-count', payload.request.filter.length);
    } else {
      $viewFacets.querySelector('button').removeAttribute('data-count');
    }
  }, { eager: true });

  // Listen for search results (event is fired after the block is rendered; eager: false)
  // URL is owned by this project; update it when search state changes.
  events.on('search/result', (payload) => {
    const url = new URL(window.location.href);
    applySearchStateToUrl(url, payload.request);
    window.history.pushState({}, '', url.toString());
  }, { eager: false });
}
