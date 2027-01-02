// The menu: its sections, and their pages.
const SECTIONS = {
  '': { index: 'Introduction' },
  'How to play': { controls: 'Controls', intelligence: 'Collective intelligence', combat: 'Combat' },
  'Ant species': { 'dark-ant': 'Dark ant', 'amazon-ant': 'Amazon ant', 'thief-ant': 'Thief ant' },
  'Your nest': { economy: 'Economy', anthill: 'Anthill' },
  Nature: { creatures: 'Creatures', plants: 'Plants', fungus: 'Fungi' },
  About: { license: 'License' },
};
const here = location.pathname.split('/').pop().replace('.html', '') || 'index';
document.getElementById('menu').innerHTML = '<a class="brand" href="index.html"><img src="logo_head.webp" alt="Ant up! wiki" width="160" height="115"></a>' + Object.entries(SECTIONS).map(([section, pages]) =>
  (section && `<h2>${section}</h2>`) + Object.entries(pages).map(([page, name]) =>
    `<a href="${page}.html"${page === here ? ' aria-current="page"' : ''}>${name}</a>`).join('')).join('');

// The gestures of a computer, or those of a phone: that of the reader, unless another tab is chosen.
const show = (device) => {
  document.documentElement.dataset.device = device;
  for (const tab of document.querySelectorAll('.tabs button')) tab.classList.toggle('chosen', tab.value === device);
};
show(localStorage.getItem('device') || (matchMedia('(pointer: coarse)').matches ? 'phone' : 'computer'));
for (const tab of document.querySelectorAll('.tabs button')) {
  tab.addEventListener('click', () => {
    localStorage.setItem('device', tab.value);
    show(tab.value);
  });
}

// The last row of a gallery is centred when it is not full.
const centre = new ResizeObserver((galleries) => {
  for (const { target } of galleries) {
    const { gridTemplateColumns, columnGap } = getComputedStyle(target);
    const columns = gridTemplateColumns.split(' ');
    const figures = [...target.children];
    const last = figures.length > columns.length ? figures.length % columns.length : 0;
    const shift = (columns.length - last) * (parseFloat(columns[0]) + parseFloat(columnGap)) / 2;
    figures.forEach((figure, i) => { figure.style.left = last && i >= figures.length - last ? `${shift}px` : ''; });
  }
});
for (const gallery of document.querySelectorAll('.gallery')) centre.observe(gallery);
