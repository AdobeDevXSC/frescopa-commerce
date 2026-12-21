function getSlides(block) {
  return [...block.querySelectorAll('.carousel-slide')];
}

function setActive(block, index) {
  const slides = getSlides(block);
  block.dataset.activeSlide = index;
  slides.forEach((slide, i) => {
    const active = i === index;
    slide.setAttribute('aria-hidden', !active);
    if (active) slide.removeAttribute('inert');
    else slide.setAttribute('inert', '');
  });
  block.querySelectorAll('.carousel-slide-indicator button').forEach((btn, i) => {
    if (i === index) btn.setAttribute('aria-current', 'true');
    else btn.removeAttribute('aria-current');
  });
}

export function showSlide(block, slideIndex = 0, focus = false) {
  const slides = getSlides(block);
  const index = (slideIndex + slides.length) % slides.length;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  block.querySelector('.carousel-slides').scrollTo({
    top: 0,
    left: slides[index].offsetLeft,
    behavior: reduce ? 'auto' : 'smooth',
  });
  setActive(block, index);
  if (focus) block.querySelectorAll('.carousel-slide-indicator button')[index]?.focus();
}

function bindEvents(block) {
  const active = () => parseInt(block.dataset.activeSlide || '0', 10);
  block.querySelector('.slide-prev').addEventListener('click', () => showSlide(block, active() - 1));
  block.querySelector('.slide-next').addEventListener('click', () => showSlide(block, active() + 1));
  block.querySelectorAll('.carousel-slide-indicator button').forEach((button, i) => {
    button.addEventListener('click', () => showSlide(block, i));
  });
  block.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') showSlide(block, active() + 1, e.target.closest('.carousel-slide-indicators') !== null);
    else if (e.key === 'ArrowLeft') showSlide(block, active() - 1, e.target.closest('.carousel-slide-indicators') !== null);
    else if (e.key === 'Home') showSlide(block, 0, e.target.closest('.carousel-slide-indicators') !== null);
    else if (e.key === 'End') showSlide(block, getSlides(block).length - 1, e.target.closest('.carousel-slide-indicators') !== null);
    else return;
    e.preventDefault();
  });

  // keep state in sync when the user swipes or scrolls the track
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) setActive(block, parseInt(entry.target.dataset.slideIndex, 10));
    });
  }, { root: block.querySelector('.carousel-slides'), threshold: 0.6 });
  getSlides(block).forEach((slide) => observer.observe(slide));
}

function createButton(cls, label) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = cls;
  button.setAttribute('aria-label', label);
  return button;
}

let carouselId = 0;
export default function decorate(block) {
  carouselId += 1;
  const id = `carousel-${carouselId}`;
  const rows = [...block.children];
  const multiple = rows.length > 1;

  block.setAttribute('role', 'region');
  block.setAttribute('aria-roledescription', 'carousel');
  if (!block.getAttribute('aria-label')) block.setAttribute('aria-label', 'Carousel');

  const slidesWrapper = document.createElement('ul');
  slidesWrapper.className = 'carousel-slides';

  const indicators = document.createElement('ol');
  indicators.className = 'carousel-slide-indicators';

  rows.forEach((row, idx) => {
    const slide = document.createElement('li');
    slide.className = 'carousel-slide';
    slide.id = `${id}-slide-${idx}`;
    slide.dataset.slideIndex = idx;
    slide.setAttribute('role', 'group');
    slide.setAttribute('aria-roledescription', 'slide');
    slide.setAttribute('aria-label', `${idx + 1} of ${rows.length}`);
    [...row.children].forEach((cell, col) => {
      cell.classList.add(col === 0 ? 'carousel-slide-image' : 'carousel-slide-content');
      slide.append(cell);
    });
    slidesWrapper.append(slide);

    const li = document.createElement('li');
    li.className = 'carousel-slide-indicator';
    const btn = createButton('', `Show slide ${idx + 1} of ${rows.length}`);
    li.append(btn);
    indicators.append(li);
  });

  block.replaceChildren(slidesWrapper);
  if (!multiple) {
    setActive(block, 0);
    return;
  }

  const controls = document.createElement('div');
  controls.className = 'carousel-navigation-buttons';
  controls.append(createButton('slide-prev', 'Previous slide'), createButton('slide-next', 'Next slide'));
  const nav = document.createElement('nav');
  nav.setAttribute('aria-label', 'Carousel slide controls');
  nav.append(indicators);
  block.append(controls, nav);
  setActive(block, 0);
  bindEvents(block);
}
