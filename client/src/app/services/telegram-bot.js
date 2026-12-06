/**
 * The Telegram bot nurses use to update counts from their phone.
 * Commands: /icu 2, /vent 1, /o2 5, /gen 10, /same, /divert stroke, /open stroke
 * In the real build this logic runs on the server with the grammY library.
 */
import { BED_TYPES, SPECIALTIES } from '../../shared/constants.js';
import { state, findHospital, notifyChange } from '../state.js';
import { clockTime } from '../utils/time.js';
import { escapeHtml } from '../utils/dom.js';
import { logActivity } from './activity-log.js';
import { confirmCounts, setBedCount, setDiverting } from './hospitals.js';

const BED_COMMANDS = { icu: 'icu', vent: 'ven', o2: 'o2', gen: 'gen' };
const HELP = 'Try /icu 2, /vent 1, /o2 5, /gen 10, /same, /divert stroke or /open stroke.';

/** Handle one message typed by the nurse and add the bot's reply to the chat. */
export function handleTelegramMessage(rawText) {
  const text = rawText.trim();
  if (!text) return;
  const safeText = escapeHtml(text);
  state.telegramChat.push({ fromMe: true, html: `<code>${safeText}</code>` });

  const hospital = findHospital(state.deskHospitalId);
  const match = text.toLowerCase().match(/^\/(icu|vent|o2|gen|same|divert|open)\s*(\w*)/);
  const reply = match ? runCommand(hospital, match[1], match[2]) : HELP;

  if (match) logActivity(`Telegram · ${hospital.name}: ${safeText}`, 'desk');
  state.telegramChat.push({ fromMe: false, html: escapeHtml(reply) });
  notifyChange();
}

function runCommand(hospital, command, argument) {
  if (command === 'same') {
    confirmCounts(hospital.id, 'Telegram');
    return `Thanks. ${hospital.name} counts confirmed at ${clockTime(new Date())}.`;
  }

  if (command === 'divert' || command === 'open') {
    const specialty = Object.keys(SPECIALTIES).find(
      (key) => key === argument || SPECIALTIES[key].toLowerCase() === argument,
    );
    if (!specialty || !hospital.specialties.includes(specialty)) return `${hospital.name} doesn't list that specialty.`;
    const diverting = setDiverting(hospital.id, specialty, command === 'divert', 'Telegram');
    return `${hospital.name} now ${diverting ? 'diverting' : 'accepting'} ${SPECIALTIES[specialty].toLowerCase()} cases.`;
  }

  const bed = BED_COMMANDS[command];
  const count = parseInt(argument, 10);
  if (Number.isNaN(count)) return `Send a number, like /${command} 2.`;
  const saved = setBedCount(hospital.id, bed, count, 'Telegram');
  return `${BED_TYPES[bed]} at ${hospital.name} set to ${saved} free · ${clockTime(new Date())}`;
}
