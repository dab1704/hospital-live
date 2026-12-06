/**
 * The opener: an incoming 108 call. The visitor swipes (or taps) to answer,
 * then picks what happened to the patient. Everything after that is built
 * for the chosen patient.
 *
 *   const call = createCallScreen({ patients, onAnswered, onPicked });
 *   call.open({ ringing: true });
 */
const $ = (selector) => document.querySelector(selector);

export function createCallScreen({ patients, onAnswered, onPicked }) {
  const overlay = $('#call');
  const phone = $('#phone');
  const knob = $('#swipeKnob');
  const swipe = $('#swipe');
  let answeredAt = 0;
  let clockTimer = null;
  let isRinging = false;

  // one button per patient type
  $('#patientChips').append(
    ...patients.map((patient) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.innerHTML = `${patient.label}<small></small>`;
      chip.querySelector('small').textContent = patient.findings;
      chip.addEventListener('click', () => pick(patient.key));
      return chip;
    }),
  );
  $('#skipCall').addEventListener('click', () => pick('cardiac'));

  function showStep(ringing) {
    isRinging = ringing;
    $('#ringing').hidden = !ringing;
    $('#answered').hidden = ringing;
    phone.classList.toggle('shake', ringing);
    $('#skipCall').hidden = !ringing;
  }

  function open({ ringing }) {
    overlay.hidden = false;
    overlay.classList.toggle('leaving', false);
    document.body.classList.add('calling');
    knob.style.transform = '';
    showStep(ringing);
    if (!ringing) startClock();
    (ringing ? knob : $('#patientChips button')).focus({ preventScroll: true });
  }

  function answer() {
    if (!isRinging) return;
    showStep(false);
    startClock();
    onAnswered();
    $('#patientChips button').focus({ preventScroll: true });
  }

  function startClock() {
    answeredAt = Date.now();
    clearInterval(clockTimer);
    const tick = () => {
      const seconds = Math.floor((Date.now() - answeredAt) / 1000);
      $('#callClock').textContent =
        `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
    };
    tick();
    clockTimer = setInterval(tick, 1000);
  }

  function pick(patientKey) {
    clearInterval(clockTimer);
    isRinging = false;
    document.body.classList.toggle('calling', false);
    overlay.classList.add('leaving');
    setTimeout(() => {
      if (overlay.classList.contains('leaving')) overlay.hidden = true;
    }, 650);
    onPicked(patientKey);
  }

  /* ---- swipe to answer: drag the green knob to the right ---- */
  let dragStartX = null;
  let dragged = 0;
  const maxDrag = () => swipe.clientWidth - knob.offsetWidth - 10;

  knob.addEventListener('pointerdown', (event) => {
    dragStartX = event.clientX;
    dragged = 0;
    knob.setPointerCapture(event.pointerId);
    knob.classList.add('dragging');
  });
  knob.addEventListener('pointermove', (event) => {
    if (dragStartX === null) return;
    dragged = Math.min(maxDrag(), Math.max(0, event.clientX - dragStartX));
    knob.style.transform = `translateX(${dragged}px)`;
  });
  knob.addEventListener('pointerup', () => {
    knob.classList.toggle('dragging', false);
    dragStartX = null;
    if (dragged > maxDrag() * 0.7) answer();
    else knob.style.transform = '';
  });
  // a plain tap, Enter or Space also answers; a short drag that springs back doesn't
  knob.addEventListener('click', () => {
    if (dragged < 6) answer();
    dragged = 0;
  });

  return {
    open,
    get ringing() {
      return isRinging;
    },
  };
}
