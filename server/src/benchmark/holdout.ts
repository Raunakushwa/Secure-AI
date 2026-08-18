/**
 * Held-out validation set.
 *
 * corpus.ts is the set the rules were developed against, so scoring 100% on it
 * proves only that the rules do what they were written to do. This file is the
 * honest test: cases written afterwards, deliberately in different surface
 * forms — other languages, other library idioms, other spellings — that the
 * patterns were never tuned on.
 *
 * Numbers here are the ones worth quoting.
 */
import { BenchCase } from './corpus';

export const holdout: BenchCase[] = [
  // -------- injection, phrased differently from anything in corpus.ts --------
  { label: 'PHP SQLi with variable interpolation', vuln: true, category: 'SQLi',
    code: `$res = mysqli_query($db, "SELECT name FROM accounts WHERE user='" . $_GET['u'] . "'");` },
  { label: 'Java-style SQL concatenation', vuln: true, category: 'SQLi',
    code: `String q = "SELECT * FROM orders WHERE ref = " + request.getParameter("ref");` },
  { label: 'Multi-line template literal SQL', vuln: true, category: 'SQLi',
    code: 'const rows = await pool.query(`\n  UPDATE accounts SET balance = ${amt}\n  WHERE id = 1\n`);' },
  { label: 'Knex raw with interpolation', vuln: true, category: 'SQLi',
    code: 'knex.raw(`SELECT * FROM logs WHERE level = ${level}`)' },
  { label: 'Mongoose find with query params', vuln: true, category: 'NoSQLi',
    code: `Session.deleteMany({ owner: req.params.owner, kind: req.query.kind })` },

  { label: 'Ruby-ish backtick shell (node exec)', vuln: true, category: 'CommandInjection',
    code: `exec("tar -xzf " + archiveName, function (e) {});` },
  { label: 'Python popen concatenation', vuln: true, category: 'CommandInjection',
    code: `handle = os.popen("cat /var/log/" + logfile)` },
  { label: 'check_output with an f-string', vuln: true, category: 'CommandInjection',
    code: `out = subprocess.check_output(f"grep {pattern} /etc/passwd")` },
  { label: 'Indirect eval through window', vuln: true, category: 'RCE',
    code: `eval  ( decodeURIComponent(location.hash.slice(1)) )` },
  { label: 'setInterval with a string body', vuln: true, category: 'RCE',
    code: `setInterval('poll(' + endpoint + ')', 5000)` },
  { label: 'dill.load deserialisation', vuln: true, category: 'Deserialization',
    code: `model = dill.load(open(upload_path, 'rb'))` },

  { label: 'writeFileSync with joined user path', vuln: true, category: 'PathTraversal',
    code: `fs.writeFileSync('/srv/uploads/' + req.body.name, buf)` },
  { label: 'Flask send_file with concatenation', vuln: true, category: 'PathTraversal',
    code: `return send_file("/data/reports/" + request.args.get("f"))` },
  { label: 'got() to a request-supplied host', vuln: true, category: 'SSRF',
    code: `const body = await got(req.query.webhook).text();` },
  { label: 'Python requests to user URL', vuln: true, category: 'SSRF',
    code: `resp = requests.get(request.args['callback'], timeout=5)` },
  { label: 'window.location assignment from search', vuln: true, category: 'OpenRedirect',
    code: `window.location = location.search.split('to=')[1]` },

  { label: 'outerHTML assignment', vuln: true, category: 'XSS',
    code: `row.outerHTML = buildRow(record.htmlBlob)` },
  { label: 'Vue v-html binding', vuln: true, category: 'XSS',
    code: `<div v-html="post.bodyHtml"></div>` },
  { label: 'document.writeln', vuln: true, category: 'XSS',
    code: `document.writeln(decodeURIComponent(qs))` },
  { label: 'res.write reflecting body data', vuln: true, category: 'XSS',
    code: `res.write("<div>" + req.body.comment + "</div>")` },
  { label: 'jQuery chained .html()', vuln: true, category: 'XSS',
    code: `$('#panel').find('.body').html(payload)` },

  { label: 'Slack bot token', vuln: true, category: 'Secrets',
    code: `SLACK_TOKEN = "xoxb-2938471029-BqW3nZ1mKp0rTfLd"` },
  { label: 'Google API key', vuln: true, category: 'Secrets',
    code: `const gmaps = "AIzaSyD8fRtY2kLm9QwErTyUiOpAsDfGhJkLzXc";` },
  { label: 'GitLab PAT', vuln: true, category: 'Secrets',
    code: `token = "glpat-x7Kd92MnQw01LpZrTyUv"` },
  { label: 'client_secret assignment', vuln: true, category: 'Secrets',
    code: `client_secret: "Zm9vYmFyYmF6cXV4MTIzNDU2Nzg5"` },
  { label: 'OpenSSH private key header', vuln: true, category: 'Secrets',
    code: `-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEA` },

  { label: 'hashlib sha1 for passwords', vuln: true, category: 'Crypto',
    code: `digest = hashlib.sha1(password.encode()).hexdigest()` },
  { label: 'DES cipher', vuln: true, category: 'Crypto',
    code: `const c = crypto.createCipheriv('des-ede3', key, iv)` },
  { label: 'axios with rejectUnauthorized false', vuln: true, category: 'TLS',
    code: `new https.Agent({ rejectUnauthorized: false })` },
  { label: 'Python requests verify=False', vuln: true, category: 'TLS',
    code: `requests.post(url, data=payload, verify=False)` },
  { label: 'Django DEBUG on', vuln: true, category: 'Misconfiguration',
    code: `DEBUG = True` },
  { label: 'Prototype pollution via bracket index', vuln: true, category: 'PrototypePollution',
    code: `settings[req.query['field']] = 1` },

  // ---------------- safe code, also unseen during rule development ----------------
  { label: 'Sequelize parameterised replacement', vuln: false,
    code: `sequelize.query('SELECT * FROM t WHERE id = :id', { replacements: { id } })` },
  { label: 'Prepared statement in python', vuln: false,
    code: `cur.execute("SELECT * FROM users WHERE id = %s", (user_id,))` },
  { label: 'Template literal with no SQL', vuln: false,
    code: 'const msg = `Welcome back, ${user.name}! You have ${n} messages.`;' },
  { label: 'String concat building a file path constant', vuln: false,
    code: `const CONFIG = ROOT + '/config/default.json';` },
  { label: 'textContent assignment', vuln: false,
    code: `label.textContent = user.displayName;` },
  { label: 'DOMPurify before innerHTML', vuln: false,
    code: `box.innerHTML = DOMPurify.sanitize(markdownHtml);` },
  { label: 'execFile with argument array', vuln: false,
    code: `execFile('convert', [input, '-resize', '50%', output], cb);` },
  { label: 'subprocess list form', vuln: false,
    code: `subprocess.run(["ls", "-la", target_dir], check=True)` },
  { label: 'bcrypt hash round trip', vuln: false,
    code: `const hash = await bcrypt.hash(plaintext, 12);` },
  { label: 'sha256 for file integrity', vuln: false,
    code: `const sum = crypto.createHash('sha256').update(buf).digest('hex');` },
  { label: 'Config read from environment with fallback', vuln: false,
    code: `const port = process.env.PORT || 3000;` },
  { label: 'Documented example placeholder', vuln: false,
    code: `# MONGO_URI=mongodb://localhost:27017/example` },
  { label: 'JSON parse of a response', vuln: false,
    code: `const data = JSON.parse(await res.text());` },
  { label: 'React controlled input', vuln: false,
    code: `<input value={query} onChange={(e) => setQuery(e.target.value)} />` },
  { label: 'Express json body limit', vuln: false,
    code: `app.use(express.json({ limit: '512kb' }));` },
  { label: 'Redirect to a constant path', vuln: false,
    code: `res.redirect('/dashboard');` },
  { label: 'Array index write', vuln: false,
    code: `results[i] = transform(results[i]);` },
  { label: 'Object write with a literal key', vuln: false,
    code: `acc['total'] = acc.items.length;` },
];

export default holdout;
