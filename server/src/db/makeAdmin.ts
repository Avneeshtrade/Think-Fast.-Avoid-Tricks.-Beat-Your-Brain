import { loadConfig } from '../config';
import { createPool } from './pool';
import { setUserRole } from '../services/userService';

/**
 * Grants (or removes) the admin role.
 *   npm run make-admin -- you@example.com
 *   npm run make-admin -- you@example.com --remove
 * The user must have signed up first.
 */
const [email, flag] = process.argv.slice(2);
if (!email) {
  console.error('Usage: npm run make-admin -- <email> [--remove]');
  process.exit(1);
}

const config = loadConfig();
const pool = createPool(config.databaseUrl);
setUserRole(pool, email, flag === '--remove' ? 'player' : 'admin')
  .then((user) => {
    if (!user) {
      console.error(`No user with email ${email}. Sign up in the game first.`);
      process.exitCode = 1;
    } else {
      console.log(`${user.email} is now ${user.role}. Log out and back in to see the Admin page.`);
    }
  })
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
