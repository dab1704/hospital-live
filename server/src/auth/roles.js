/**
 * Who may do what.
 *
 *   crew     an ambulance. Sends pre-alerts for its own unit, cancels or closes them.
 *   desk     one hospital's desk. Updates that hospital's beds, answers its pre-alerts.
 *   command  city control room. Sees everything, may correct any hospital's counts,
 *            but cannot accept a patient on a hospital's behalf.
 *
 * Reading hospitals and the ranking is public: a crew must be able to look
 * for a bed before anyone has logged in.
 */
import { HttpError } from '../middleware/error-handler.js';
import { readToken } from './tokens.js';

export const ROLES = ['crew', 'desk', 'command'];

/** Reads "Authorization: Bearer <token>" and sets req.user (or leaves it undefined). */
export function readUser(req, res, next) {
  const [scheme, token] = (req.get('Authorization') || '').split(' ');
  if (scheme === 'Bearer' && token) req.user = readToken(token) ?? undefined;
  next();
}

/** Route guard: the request must come from a logged-in user with one of `roles`. */
export const requireRole =
  (...roles) =>
  (req, res, next) => {
    if (!req.user) return next(new HttpError(401, 'Please log in first'));
    if (!roles.includes(req.user.role)) {
      return next(new HttpError(403, `Only ${roles.join(' or ')} accounts can do this`));
    }
    next();
  };

/** Desk staff may only touch their own hospital; command may touch any. */
export function assertManagesHospital(user, hospitalId) {
  if (user.role === 'command') return;
  if (user.role === 'desk' && user.hospitalId === hospitalId) return;
  throw new HttpError(403, 'This account is not the desk of that hospital');
}
