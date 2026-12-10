const controls = document.querySelector('.controls');
const trigger = controls.querySelector('.cta');
const choices = controls.querySelector('#light-choices');
const buttons = choices.querySelectorAll('button[data-mode]');
const scene = document.querySelector('.art');
const caption = document.querySelector('#mode-name');

function setOpen(open) {
  choices.hidden = !open;
  trigger.setAttribute('aria-expanded', String(open));
}

trigger.addEventListener('click', () => setOpen(choices.hidden));

for (const button of buttons) {
  button.addEventListener('click', () => {
    if (scene.dataset.light === button.dataset.mode) return;

    scene.dataset.light = button.dataset.mode;
    for (const option of buttons) option.setAttribute('aria-pressed', String(option === button));
    caption.textContent = button.querySelector('.mode-label').textContent;
  });
}

controls.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || choices.hidden) return;
  setOpen(false);
  trigger.focus();
});
