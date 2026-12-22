// Creates a strong owner password, saves it to a private file outside the repository,
// and writes the two values the deployment needs to a second private file. Nothing is printed.
import { randomBytes } from 'node:crypto';
import { chmod, mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { hashPassword } from './lib/auth.js';

const dir = process.env.CURLEW_CONFIG_DIR || join(homedir(), '.config', 'curlew');
const password = randomBytes(18).toString('base64url');
const values = { CURLEW_OWNER_HASH: await hashPassword(password), CURLEW_SESSION_SECRET: randomBytes(32).toString('base64url') };
await mkdir(dir, { recursive: true, mode: 0o700 });
for (const [name, content] of [['dashboard-password.txt', `${password}\n`], ['dashboard-env.json', JSON.stringify(values)]]) {
  const file = join(dir, name);
  await writeFile(file, content, { mode: 0o600 });
  await chmod(file, 0o600);
  console.log(`wrote ${file}`);
}
