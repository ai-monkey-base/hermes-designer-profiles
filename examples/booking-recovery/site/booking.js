const selection = document.querySelector('#selection');
const review = document.querySelector('#review');
const done = document.querySelector('#done');
const day = document.querySelector('#day');
const form = document.querySelector('#selection-form');
const times = [...form.querySelectorAll('input[name="time"]')];
const notice = document.querySelector('#notice');
const dayLabel = () => day.selectedOptions[0].textContent;
const selected = () => times.find(time => time.checked);
const unavailable = new Map();
let simulateConflict = new URLSearchParams(location.search).get('scenario') !== 'available';

function show(section, focus = section.querySelector('h2')) {
  for (const step of [selection, review, done]) step.hidden = step !== section;
  focus.focus();
}

function updateSlots() {
  for (const time of times) {
    const taken = unavailable.get(day.value) === time.value;
    time.disabled = taken;
    time.closest('label').querySelector('small').hidden = !taken;
    if (taken) time.checked = false;
  }
}

day.addEventListener('change', () => {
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
    unavailable.set(day.value, time.value);
    updateSlots();
    notice.textContent = `Время ${time.value} уже занято. Выберите другое время на этот день.`;
    notice.hidden = false;
    show(selection, notice);
    return;
  }
  document.querySelector('#receipt').textContent = `${dayLabel()}, ${time.value} МСК.`;
  show(done);
});
