import { drawHead } from './heads.js';

const refusals = JSON.parse(document.getElementById('refusals').textContent);
const news = document.getElementById('news');
const refusal = document.getElementById('refusal');
const check = document.querySelector('.cf-turnstile');   // tells players from robots, when the server asks for it
const buttons = [...document.querySelectorAll('#species button')];

const post = async (address, body, headers = {}) => {
  const response = await fetch(address, { method: 'POST', body: JSON.stringify(body), headers: { 'X-CSRFToken': document.cookie.match(/csrftoken=(\w+)/)[1], ...headers } });
  if (response.ok) sessionStorage.clear();   // where the camera was, over another colony
  return { ok: response.ok, ...await response.json() };
};

function complain(text) {
  news.textContent = text;
  news.className = 'refused';
}

function tell(species) {
  for (const section of document.querySelectorAll('#about section')) section.classList.toggle('shown', section.dataset.species === species);
  refusal.textContent = refusals[species] ?? '';
  refusal.classList.toggle('shown', Boolean(refusals[species]));
}

for (const button of buttons) {
  const canvas = button.firstElementChild;
  const ratio = Math.min(2, devicePixelRatio);
  [canvas.width, canvas.height] = [canvas.clientWidth * ratio, canvas.clientHeight * ratio];
  const ctx = canvas.getContext('2d');
  ctx.translate(canvas.width / 2, canvas.height * .43);
  ctx.scale(canvas.height / 300, canvas.height / 300);
  drawHead(ctx, button.value);
  button.classList.toggle('refused', Boolean(refusals[button.value]));
  for (const event of ['pointerenter', 'focus']) button.addEventListener(event, () => tell(button.value));
  for (const event of ['pointerleave', 'blur']) button.addEventListener(event, () => tell(''));
  button.addEventListener('click', async () => {
    if (refusals[button.value]) return;
    const proof = check && window.turnstile?.getResponse();
    if (check && !proof) return complain('Still checking that you are not a robot. Try again in a moment.');
    for (const one of buttons) one.disabled = true;   // a second click would start a second colony
    const { ok, token, error } = await post('/api/enter/', { species: button.value }, proof ? { 'X-Turnstile': proof } : {});
    if (!ok) {
      for (const one of buttons) one.disabled = false;
      if (check) turnstile.reset();   // a proof only serves once
      complain(error);
      return;
    }
    document.getElementById('choice').hidden = true;
    document.getElementById('gift').hidden = false;
    document.querySelector('#gift output').textContent = token;
  });
}
tell('');

document.getElementById('login').addEventListener('submit', async (event) => {
  event.preventDefault();
  const { ok, error } = await post('/api/login/', { token: event.target.elements.token.value });
  if (ok) location.assign('/exterior/');
  else complain(error);
});

document.querySelector('#gift button').addEventListener('click', async ({ target }) => {
  const output = document.querySelector('#gift output');
  getSelection().selectAllChildren(output);
  // The clipboard is only open to secure pages.
  if (navigator.clipboard) await navigator.clipboard.writeText(output.textContent);
  else document.execCommand('copy');
  target.textContent = 'Copied';
});
