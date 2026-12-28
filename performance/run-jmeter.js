// run-jmeter.js
// Runs the whole JMeter test against the local site (http://localhost:3000):
//   1. adds 5000 synthetic events   2. runs dide-load-test.jmx   3. removes the events again
//   4. writes results.md and an HTML report to performance/results
//
// Start the site first (npm start), then:   node performance/run-jmeter.js
//
// Windows: JMeter and Java are downloaded once into performance/.tools (about 140 MB) from
// apache.org and adoptium.net and checked against the published checksums. Nothing is installed;
// delete the folder to remove them. Other systems: install Java and set JMETER_HOME.
const { spawnSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const WINDOWS = process.platform === 'win32';
const OUT = path.join(__dirname, 'results');
const TOOLS = path.join(__dirname, '.tools');
const JMETER_VERSION = '5.6.3';
const EVENTS = '5000';
// Newer Java versions only let JMeter use these packages when they are opened explicitly
const OPENS = ['java.base/java.lang', 'java.base/java.lang.invoke', 'java.base/java.lang.reflect', 'java.base/java.util',
  'java.base/java.text', 'java.desktop/java.awt.font'].flatMap((p) => ['--add-opens', `${p}=ALL-UNNAMED`]);

async function get(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} answered ${r.status}`);
  return r;
}

// Downloads a zip file, checks it and extracts it into folder
async function install(name, url, algorithm, checksum, folder) {
  console.log(`Downloading ${name} ...`);
  const data = Buffer.from(await (await get(url)).arrayBuffer());
  if (crypto.createHash(algorithm).update(data).digest('hex') !== checksum.toLowerCase()) {
    throw new Error(`The ${name} download is damaged. Run the command again.`);
  }
  fs.rmSync(folder, { recursive: true, force: true });
  const temp = `${folder}.part`;
  fs.rmSync(temp, { recursive: true, force: true });
  fs.mkdirSync(temp, { recursive: true });
  const zip = path.join(temp, 'download.zip');
  fs.writeFileSync(zip, data);
  // tar.exe is part of Windows 10 and 11 and also reads zip files
  const tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
  if (!run(tar, ['-xf', zip, '-C', temp])) throw new Error(`${name} could not be extracted.`);
  fs.rmSync(zip);
  fs.renameSync(temp, folder);
}

// The only sub-folder of a tool folder, e.g. .tools/jmeter/apache-jmeter-5.6.3
function inside(folder) {
  const dir = fs.existsSync(folder) && fs.readdirSync(folder, { withFileTypes: true }).find((d) => d.isDirectory());
  return dir ? path.join(folder, dir.name) : null;
}

async function findJava() {
  if (spawnSync('java', ['-version']).status === 0) return 'java';
  if (!WINDOWS) throw new Error('Java was not found. Please install it first.');
  const folder = path.join(TOOLS, 'java');
  if (!inside(folder)) {
    const [release] = await (await get('https://api.adoptium.net/v3/assets/latest/21/hotspot?architecture=x64&image_type=jre&os=windows&vendor=eclipse')).json();
    const file = release.binary.package;
    await install('Java', file.link, 'sha256', file.checksum, folder);
  }
  return path.join(inside(folder), 'bin', 'java.exe');
}

async function findJmeter() {
  if (process.env.JMETER_HOME) return process.env.JMETER_HOME;
  if (!WINDOWS) throw new Error('Please set JMETER_HOME to your JMeter folder.');
  const folder = path.join(TOOLS, 'jmeter');
  if (!inside(folder)) {
    const file = `apache-jmeter-${JMETER_VERSION}.zip`;
    const checksum = (await (await get(`https://downloads.apache.org/jmeter/binaries/${file}.sha512`)).text()).trim().split(/\s+/)[0];
    await install('JMeter', `https://dlcdn.apache.org/jmeter/binaries/${file}`, 'sha512', checksum, folder);
  }
  return inside(folder);
}

const run = (command, args) => spawnSync(command, args, { stdio: 'inherit' }).status === 0;
const testEvents = (arg) => run(process.execPath, [path.join(__dirname, 'load-test-events.js'), arg]);

function summary(jtl) {
  const [head, ...lines] = fs.readFileSync(jtl, 'utf8').trim().split(/\r?\n/);
  const cols = head.split(',');
  const at = (name) => cols.indexOf(name);
  const groups = new Map();
  for (const line of lines) {
    const v = line.split(',');
    const m = /^(.*) - (\d+) users$/.exec(v[at('label')]);
    if (!m) continue;
    if (!groups.has(m[0])) groups.set(m[0], { request: m[1], users: Number(m[2]), ms: [], errors: 0, bytes: 0, from: Infinity, to: 0 });
    const g = groups.get(m[0]);
    const start = Number(v[at('timeStamp')]), ms = Number(v[at('elapsed')]);
    g.ms.push(ms);
    if (v[at('success')] !== 'true') g.errors++;
    g.bytes += Number(v[at('bytes')]);
    g.from = Math.min(g.from, start);
    g.to = Math.max(g.to, start + ms);
  }
  const rows = [...groups.values()].map((g) => {
    g.ms.sort((a, b) => a - b);
    const n = g.ms.length;
    return `| ${g.request} | ${g.users} | ${n} | ${Math.round(g.ms.reduce((a, b) => a + b, 0) / n)} | ` +
      `${g.ms[Math.ceil(n * 0.95) - 1]} | ${((100 * g.errors) / n).toFixed(1)} % | ` +
      `${((1000 * n) / (g.to - g.from)).toFixed(1)} | ${Math.round(g.bytes / n / 1024)} |`;
  });
  return ['| Request | Users | Samples | Average (ms) | 95th percentile (ms) | Errors | Requests/s | Response (KB) |',
    '|---|---:|---:|---:|---:|---:|---:|---:|', ...rows].join('\n') + '\n';
}

async function main() {
  const up = await fetch('http://localhost:3000/health').then((r) => r.ok, () => false);
  if (!up) throw new Error('The site is not running. Start it in another tab with: npm.cmd start');
  const login = await fetch('http://localhost:3000/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ usernameOrEmail: 'cbs1', password: '12345Aa!.' }),
  });
  if (!login.ok) throw new Error('The demo user cbs1 could not sign in, so the hotspots cannot be tested.');
  const java = await findJava();
  const jmeter = path.join(await findJmeter(), 'bin', 'ApacheJMeter.jar');

  process.on('SIGINT', () => {});                    // Ctrl+C stops JMeter, the test events are still removed
  if (!testEvents(EVENTS)) throw new Error('The test events could not be added.');
  try {
    fs.rmSync(OUT, { recursive: true, force: true });
    fs.mkdirSync(OUT);
    const jtl = path.join(OUT, 'results.jtl');
    const report = process.argv.includes('--no-report') ? [] : ['-e', '-o', path.join(OUT, 'report')];
    console.log('JMeter is running. This takes a few minutes ...');
    const ok = run(java, [...OPENS, '-Xmx1g', '-Djava.awt.headless=true', '-jar', jmeter, '-n', '-t', path.join(__dirname, 'dide-load-test.jmx'), '-l', jtl,
      '-j', path.join(OUT, 'jmeter.log'), '-Jjmeter.save.saveservice.output_format=csv', '-Jjmeter.save.saveservice.print_field_names=true', ...report]);
    if (!ok || !fs.existsSync(jtl)) throw new Error('JMeter stopped with an error, see performance/results/jmeter.log');
    const table = summary(jtl);
    fs.writeFileSync(path.join(OUT, 'results.md'), table);
    console.log('\n' + table);
    if (report.length) console.log('HTML report: performance/results/report/index.html');
  } finally {
    testEvents('--remove');
  }
}

main().catch((e) => {
  console.error('Failed:', e.message);
  process.exitCode = 1;
});
