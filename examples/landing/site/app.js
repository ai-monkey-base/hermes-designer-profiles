const contact = document.querySelector('#contact');
const heading = document.querySelector('#contact-title');
const primaryAction = document.querySelector('#primary-cta');
const form = document.querySelector('.contact-form');
const email = document.querySelector('#contact-email');
const error = document.querySelector('#email-error');
const status = document.querySelector('#form-status');

primaryAction.addEventListener('click', (event) => {
  event.preventDefault();
  if (document.documentElement.dataset.qaBrokenAction === 'true') return;
  contact.scrollIntoView();
  history.replaceState(null, '', '#contact');
  heading.focus({ preventScroll: true });
});

email.addEventListener('input', () => {
  if (email.validity.valid) {
    email.removeAttribute('aria-invalid');
    error.textContent = '';
  }
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  status.textContent = '';

  // Reset error state
  email.removeAttribute('aria-invalid');
  error.textContent = '';

  // Check if email is valid
  if (!email.validity.valid) {
    email.setAttribute('aria-invalid', 'true');
    error.textContent = 'Укажите email в формате name@example.com.';
    email.focus();
    return;
  }

  // Form is valid - submit success
  status.textContent = 'Демо-заявка принята.';
  form.reset();
});
