/**
 * "Pair a phone" (live mode only): shows a QR code of this server's address
 * on the local Wi-Fi, so a phone can open the crew screen in one scan.
 * The laptop keeps the hospital desk; the phone becomes the ambulance.
 */
import { api } from '../services/api.js';
import { $ } from '../utils/dom.js';

const QR_LIBRARY = 'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js';

function loadQrLibrary() {
  if (window.QRCode) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = QR_LIBRARY;
    script.onload = resolve;
    script.onerror = reject;
    document.head.appendChild(script);
  });
}

export async function initPairPhone() {
  const info = await api.serverInfo();
  const base = info?.lanUrls?.[0];
  if (!base) return; // no Wi-Fi address found, keep the button hidden

  const crewUrl = `${base}/app.html?login=crew#crew`; // the phone signs in as the ambulance
  const button = $('#pairBtn');
  const dialog = $('#pairDialog');
  button.hidden = false;

  button.addEventListener('click', async () => {
    $('#pairUrl').textContent = crewUrl;
    dialog.showModal();
    const box = $('#pairQr');
    if (box.childElementCount) return;
    try {
      await loadQrLibrary();
      new window.QRCode(box, { text: crewUrl, width: 220, height: 220, colorDark: '#121110', colorLight: '#ffffff' });
    } catch {
      box.textContent = 'QR code could not load. Type the address below on your phone.';
    }
  });
  $('#pairClose').addEventListener('click', () => dialog.close());
}
