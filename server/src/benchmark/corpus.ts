/**
 * Labelled benchmark corpus for the static analyzer.
 *
 * Every case is a small, realistic snippet with a known verdict. `vuln: true`
 * means at least one finding is expected; `vuln: false` means the snippet is
 * ordinary safe code and any finding is a false positive.
 *
 * The safe cases matter as much as the vulnerable ones — it is trivial to reach
 * 100% recall by flagging everything, and the original analyzer's five false
 * alarms all came from patterns that ignored context.
 */
export interface BenchCase {
  label: string;
  vuln: boolean;
  /** Rule category expected to fire, for per-category reporting. */
  category?: string;
  code: string;
}

export const corpus: BenchCase[] = [
  // ------------------------------------------------------------- SQL injection
  { label: 'SQLi via string concatenation', vuln: true, category: 'SQLi',
    code: `db.query("SELECT * FROM users WHERE id=" + req.query.id)` },
  { label: 'SQLi via template literal', vuln: true, category: 'SQLi',
    code: 'db.query(`SELECT * FROM users WHERE id=${req.query.id}`)' },
  { label: 'SQLi via python f-string', vuln: true, category: 'SQLi',
    code: `cur.execute(f"SELECT * FROM users WHERE id={user_id}")` },
  { label: 'SQLi via %-formatting', vuln: true, category: 'SQLi',
    code: `cur.execute("SELECT * FROM users WHERE id=%s" % user_id)` },
  { label: 'SQLi via .format()', vuln: true, category: 'SQLi',
    code: `cur.execute("DELETE FROM users WHERE id={}".format(uid))` },
  { label: 'SQLi wrapped across two lines', vuln: true, category: 'SQLi',
    code: `const sql = "SELECT *\n  FROM users WHERE id=" + uid;` },
  { label: 'NoSQL injection via request object', vuln: true, category: 'NoSQLi',
    code: `const u = await User.findOne({ email: req.body.email, pw: req.body.pw });` },

  // ------------------------------------------------------- Command / code exec
  { label: 'Command injection (python os.system)', vuln: true, category: 'CommandInjection',
    code: `os.system("ping -c 1 " + request.args['host'])` },
  { label: 'Command injection (node execSync)', vuln: true, category: 'CommandInjection',
    code: `require('child_process').execSync('git log ' + branch)` },
  { label: 'subprocess with shell=True', vuln: true, category: 'CommandInjection',
    code: `subprocess.run(cmd, shell=True)` },
  { label: 'eval of user input', vuln: true, category: 'RCE',
    code: `eval(req.body.expr)` },
  { label: 'new Function()', vuln: true, category: 'RCE',
    code: `const f = new Function('return ' + userInput); f();` },
  { label: 'setTimeout with a string', vuln: true, category: 'RCE',
    code: `setTimeout("doThing(" + id + ")", 100)` },
  { label: 'vm.runInNewContext', vuln: true, category: 'RCE',
    code: `vm.runInNewContext(userCode, sandbox)` },
  { label: 'Unsafe deserialisation (pickle)', vuln: true, category: 'Deserialization',
    code: `data = pickle.loads(request.data)` },
  { label: 'Unsafe yaml.load', vuln: true, category: 'Deserialization',
    code: `cfg = yaml.load(open(path))` },

  // ----------------------------------------------------------- File / network
  { label: 'Path traversal', vuln: true, category: 'PathTraversal',
    code: `fs.readFile('/var/data/' + req.query.file, cb)` },
  { label: 'SSRF', vuln: true, category: 'SSRF',
    code: `const r = await axios.get(req.body.targetUrl);` },
  { label: 'Open redirect', vuln: true, category: 'OpenRedirect',
    code: `res.redirect(req.query.next)` },

  // ------------------------------------------------------------------- XSS
  { label: 'innerHTML sink', vuln: true, category: 'XSS',
    code: `el.innerHTML = req.query.name` },
  { label: 'insertAdjacentHTML sink', vuln: true, category: 'XSS',
    code: `node.insertAdjacentHTML('beforeend', req.query.q)` },
  { label: 'jQuery .html() sink', vuln: true, category: 'XSS',
    code: `$('#out').html(location.search)` },
  { label: 'document.write sink', vuln: true, category: 'XSS',
    code: `document.write('<p>' + name + '</p>')` },
  { label: 'React dangerouslySetInnerHTML', vuln: true, category: 'XSS',
    code: `<div dangerouslySetInnerHTML={{__html: userContent}} />` },
  { label: 'Reflected XSS in Express', vuln: true, category: 'XSS',
    code: `app.get('/s', (req, res) => res.send('<h1>' + req.query.q + '</h1>'))` },

  // --------------------------------------------------------------- Secrets
  { label: 'Hardcoded key, uppercase name', vuln: true, category: 'Secrets',
    code: `const API_KEY = "a7Fq2xR9mZ0pL4vT8kD3";` },
  { label: 'Hardcoded key containing a hyphen', vuln: true, category: 'Secrets',
    code: `api_key = 'sk-1234567890abcdefghij'` },
  { label: 'AWS access key id', vuln: true, category: 'Secrets',
    code: `aws_access_key_id = "AKIAIOSFODNN7EXAMPLE"` },
  { label: 'GitHub personal access token', vuln: true, category: 'Secrets',
    code: `const t = "ghp_16C7e42F292c6912E7710c838347Ae178B4a"` },
  { label: 'camelCase secret variable', vuln: true, category: 'Secrets',
    code: `const apiKey = "9f8e7d6c5b4a3210ffee";` },
  { label: 'PEM private key block', vuln: true, category: 'Secrets',
    code: `-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA...` },

  // ------------------------------------------------------ Crypto / auth / config
  { label: 'Weak hash (md5)', vuln: true, category: 'Crypto',
    code: `const h = crypto.createHash('md5').update(pw).digest('hex')` },
  { label: 'Weak cipher (ECB)', vuln: true, category: 'Crypto',
    code: `const c = crypto.createCipheriv('aes-128-ecb', key, null)` },
  { label: 'JWT alg none accepted', vuln: true, category: 'Auth',
    code: `jwt.verify(tok, key, { algorithms: ['none'] })` },
  { label: 'JWT decoded without verifying', vuln: true, category: 'Auth',
    code: `const claims = jwt.decode(token);` },
  { label: 'TLS verification disabled', vuln: true, category: 'TLS',
    code: `process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'` },
  { label: 'Flask debug mode enabled', vuln: true, category: 'Misconfiguration',
    code: `app.run(host='0.0.0.0', port=5001, debug=True)` },
  { label: 'CORS open to all origins', vuln: true, category: 'Misconfiguration',
    code: `app.use(cors())` },
  { label: 'Cookie without HttpOnly', vuln: true, category: 'Misconfiguration',
    code: `res.cookie('session', token, { secure: true })` },
  { label: 'Prototype pollution', vuln: true, category: 'PrototypePollution',
    code: `obj[req.body.key] = req.body.value` },

  // ------------------------------------------------------------- Safe code
  { label: 'Parameterized query plus unrelated arithmetic', vuln: false,
    code: `db.query("SELECT * FROM users WHERE id = ?", [id]);\nconst total = a + b;` },
  { label: 'Regex .exec() — everyday safe JS', vuln: false,
    code: `const m = /^\\d+$/.exec(input); if (m) return Number(m[0]);` },
  { label: 'Clearing an element', vuln: false,
    code: `container.innerHTML = '';` },
  { label: 'Escaped before rendering', vuln: false,
    code: `el.innerHTML = escapeHtml(userInput);` },
  { label: 'SQL constant with no interpolation', vuln: false,
    code: `const q = "SELECT count(*) FROM users";\nconst n = base + 1;` },
  { label: 'Password compared with bcrypt', vuln: false,
    code: `const ok = await bcrypt.compare(password, user.passwordHash);` },
  { label: 'Secret read from the environment', vuln: false,
    code: `const secret = process.env.JWT_SECRET;` },
  { label: 'Plain ORM lookup', vuln: false,
    code: `const user = await User.findById(id).lean();` },
  { label: 'React text rendering', vuln: false,
    code: `export default () => <div>{user.name}</div>;` },
  { label: 'yaml.safe_load', vuln: false,
    code: `cfg = yaml.load(f, Loader=yaml.SafeLoader)` },
  { label: 'Placeholder credential in an example file', vuln: false,
    code: `JWT_SECRET = "your_jwt_secret_key_here"` },
  { label: 'Cookie with HttpOnly set', vuln: false,
    code: `res.cookie('session', token, { httpOnly: true, secure: true })` },
  { label: 'CORS with an explicit origin', vuln: false,
    code: `app.use(cors({ origin: 'https://app.example.com' }))` },
  { label: 'Ordinary string concatenation', vuln: false,
    code: `const greeting = "Hello, " + user.firstName + "!";` },
  { label: 'Safe spawn with argument array', vuln: false,
    code: `spawn('git', ['log', '--oneline', branch]);` },
];

export default corpus;
