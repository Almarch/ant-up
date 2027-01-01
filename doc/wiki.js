// The menu: its sections, and their pages.
const SECTIONS = {
  '': { index: 'Introduction' },
  'How to play': { controls: 'Controls', intelligence: 'Collective intelligence', combat: 'Combat' },
  'Ant species': { 'dark-ant': 'Dark ant', 'amazon-ant': 'Amazon ant', 'thief-ant': 'Thief ant' },
  'Your nest': { economy: 'Economy', anthill: 'Anthill' },
  Nature: { creatures: 'Creatures', plants: 'Plants', fungus: 'Fungus' },
  About: { license: 'License' },
};
const here = location.pathname.split('/').pop().replace('.html', '') || 'index';
document.getElementById('menu').innerHTML = '<strong>Ant up! wiki</strong>' + Object.entries(SECTIONS).map(([section, pages]) =>
  (section && `<h2>${section}</h2>`) + Object.entries(pages).map(([page, name]) =>
    `<a href="${page}.html"${page === here ? ' aria-current="page"' : ''}>${name}</a>`).join('')).join('');
