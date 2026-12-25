// create-supervisor.js
// Creates a supervisor account with two-factor authentication (2FA) in the database set in .env.
// It asks for a password, stores only its bcrypt hash and shows a QR code for an authenticator app.
// Start the site once (npm start) before running this, so that the database triggers exist.
//
//   node docs/initial_setup/create-supervisor.js <username>
const path = require('path');
const readline = require('readline');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env'), quiet: true });
const { Client } = require('pg');
const speakeasy = require('speakeasy');
const qrcode = require('qrcode-terminal');

// Asks a question and shows a * for every typed character.
function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    console.log(question);   // on its own line: readline clears the line it reads from
    rl._writeToOutput = () => {
      readline.cursorTo(process.stdout, 0);
      readline.clearLine(process.stdout, 0);
      process.stdout.write('*'.repeat(rl.line.length));
    };
    rl.question('', (answer) => { rl.close(); process.stdout.write('\n'); resolve(answer); });
  });
}

async function main() {
  const username = process.argv[2];
  if (!/^[A-Za-z0-9_.-]{3,30}$/.test(username || '')) {
    throw new Error('Usage: node docs/initial_setup/create-supervisor.js <username>');
  }

  const client = new Client();   // PGHOST, PGUSER, PGPASSWORD, PGDATABASE
  await client.connect();
  try {
    const existing = await client.query('SELECT 1 FROM public.users WHERE lower(username) = lower($1)', [username]);
    if (existing.rowCount) throw new Error(`The username "${username}" already exists.`);

    console.log('Password: at least 8 characters, with an upper-case letter, a lower-case letter and a symbol.');
    const password = await askHidden('New password (shown as ***), then press Enter:');
    if (password !== await askHidden('Same password again, then press Enter:')) throw new Error('The passwords do not match.');

    const secret = speakeasy.generateSecret({ length: 20 }).base32;
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.password_plain', $1, true)`, [password]);
    await client.query(
      `INSERT INTO public.users
         (username, password_hash, role, name, email, email_verified, is_verified, is_active,
          two_factor_secret, two_factor_enabled)
       VALUES ($1::text, crypt($2, gen_salt('bf', 10)), 'supervisor', $1::text, $3, true, true, true, $4, true)`,
      [username, password, `${username.toLowerCase()}@example.com`, secret]
    );
    await client.query('COMMIT');

    const url = speakeasy.otpauthURL({ secret, encoding: 'base32', label: username, issuer: 'DiDe' });
    console.log(`\nSupervisor "${username}" created. Scan this QR code with your authenticator app:\n`);
    qrcode.generate(url, { small: true });
    console.log('Or enter this key by hand:', secret);
    console.log('Keep the QR code and the key private: anyone who has them can produce your login codes.');
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error('Failed:', e.message);
  process.exitCode = 1;
});
