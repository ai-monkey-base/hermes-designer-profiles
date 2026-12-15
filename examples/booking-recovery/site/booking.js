const selection = document.querySelector('#selection');
const review = document.querySelector('#review');
const done = document.querySelector('#done');
const form = document.querySelector('#selection-form');
const days = [...form.querySelectorAll('input[name="day"]')];
const times = [...form.querySelectorAll('input[name="time"]')];
const notice = document.querySelector('#notice');
const steps = [...document.querySelectorAll('.progress li')];
const selectedDay = () => days.find(day => day.checked);
const dayLabel = () => selectedDay().getAttribute('aria-label');
const selected = () => times.find(time => time.checked);
const unavailable = new Map();
let simulateConflict = new URLSearchParams(location.search).get('scenario') !== 'available';

function show(section, focus = section.querySelector('h2')) {
  for (const step of [selection, review, done]) step.hidden = step !== section;
  for (const step of steps) {
    if (step.dataset.stage === section.id) step.setAttribute('aria-current', 'step');
    else step.removeAttribute('aria-current');
  }
  focus.focus();
}

function updateSlots() {
  for (const time of times) {
    const taken = unavailable.get(selectedDay().value) === time.value;
    time.disabled = taken;
    time.closest('label').querySelector('small').hidden = !taken;
    if (taken) time.checked = false;
  }
}

form.addEventListener('change', event => {
  if (event.target.name !== 'day') return;
  times.forEach(time => { time.checked = false; });
  notice.hidden = true;
  updateSlots();
});

form.addEventListener('submit', event => {
  event.preventDefault();
  const time = selected();
  if (!time || time.disabled) return;
  notice.hidden = true;
  document.querySelector('#review-day').textContent = dayLabel();
  document.querySelector('#review-time').textContent = time.value;
  show(review);
});

document.querySelector('#change').addEventListener('click', () => show(selection, selected()));

document.querySelector('#confirm').addEventListener('click', () => {
  const time = selected();
  if (!time || time.disabled) return;
  if (simulateConflict) {
    simulateConflict = false;
    unavailable.set(selectedDay().value, time.value);
    updateSlots();
    notice.querySelector('#notice-title').textContent = `Время ${time.value} уже занято`;
    notice.hidden = false;
    show(selection, notice);
    return;
  }
  document.querySelector('#receipt').textContent = `${dayLabel()}, ${time.value} МСК.`;
  show(done);
});
