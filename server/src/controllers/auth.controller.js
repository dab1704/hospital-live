/** Login. Returns a token the browser sends back as "Authorization: Bearer <token>". */
import * as repo from '../repositories/index.js';
import { verifyPassword } from '../auth/passwords.js';
import { publicUser, signToken } from '../auth/tokens.js';
import { HttpError } from '../middleware/error-handler.js';

/** POST /api/auth/login  body: { username, password } */
export async function login(req, res) {
  const { username, password } = req.body ?? {};
  if (typeof username !== 'string' || typeof password !== 'string') {
    throw new HttpError(400, 'username and password are required');
  }
  const user = await repo.users.findByUsername(username.trim().toLowerCase());
  // same message either way, so nobody can find out which usernames exist
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    throw new HttpError(401, 'Wrong username or password');
  }
  res.json({ token: signToken(user), user: publicUser(user) });
}

/** GET /api/auth/me  who the token belongs to */
export function me(req, res) {
  res.json({ user: req.user });
}
