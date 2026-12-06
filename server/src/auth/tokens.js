/**
 * Login tokens (JSON Web Tokens). A token carries who the user is and what
 * they may do, so the server doesn't look the user up on every request.
 */
import jwt from 'jsonwebtoken';
import { config } from '../config.js';

/** The part of a user that goes into the token and back to the browser. */
export const publicUser = ({ id, username, name, role, hospitalId = null, unit = null }) => ({
  id,
  username,
  name,
  role,
  hospitalId,
  unit,
});

export function signToken(user) {
  return jwt.sign(publicUser(user), config.auth.secret, { expiresIn: config.auth.tokenLifetime });
}

/** Returns the user inside a valid token, or null. */
export function readToken(token) {
  try {
    const { iat, exp, ...user } = jwt.verify(token, config.auth.secret);
    return user;
  } catch {
    return null;
  }
}
