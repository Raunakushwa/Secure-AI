import { Rule } from './types';

/**
 * Detection rules, as data.
 *
 * The previous analyzer was four hardcoded `if` blocks that each tested the
 * whole submission as one blob. Measured on the benchmark in src/benchmark it
 * scored 10% recall / 37.5% precision. Encoding rules as records means the
 * engine is a loop, adding rule #40 costs the same as adding rule #5, and every
 * finding can carry a CWE and an OWASP category for free.
 *
 * Patterns are deliberately anchored on the *shape of the dangerous call* —
 * a SQL string literal immediately followed by concatenation, rather than
 * "contains SELECT" and "contains +" tested independently.
 */

const SANITISERS =
  /escapeHtml|sanitiz|DOMPurify|encodeURIComponent|htmlspecialchars|bleach\.|textContent|escape\(/i;

const SECRET_PLACEHOLDERS =
  /process\.env|os\.environ|getenv|\$\{|<%|%\(|your_|change_?me|example|placeholder|dummy|sample|test_?key|mock|fake|redacted|hardcoded|xxxx|\.\.\./i;

/** A quoted string containing a SQL statement. Group 1 is the quote character. */
const SQL_IN_STRING =
  String.raw`(["'])(?:(?!\1)[\s\S])*?\b(?:SELECT\b[\s\S]*?\bFROM|INSERT\s+INTO|UPDATE\b[\s\S]*?\bSET|DELETE\s+FROM)\b(?:(?!\1)[\s\S])*?\1`;

export const rules: Rule[] = [
  // ------------------------------------------------------------------ SQL injection
  {
    id: 'SQLI-001',
    title: 'SQL query built by string concatenation',
    category: 'SQLi',
    cwe: 'CWE-89',
    owasp: 'A03:2021 Injection',
    severity: 'High',
    confidence: 'High',
    languages: ['js', 'py', 'php'],
    pattern: new RegExp(SQL_IN_STRING + String.raw`\s*(?:\+|\.)\s*[A-Za-z_$]`, 'i'),
    description:
      'A SQL statement is assembled by concatenating a string literal with a variable. Any value that reaches this expression is interpreted as SQL.',
    recommendation:
      'Pass the value as a bound parameter — db.query("... WHERE id = ?", [id]) — so the driver escapes it.',
  },
  {
    id: 'SQLI-002',
    title: 'SQL query built from a template literal',
    category: 'SQLi',
    cwe: 'CWE-89',
    owasp: 'A03:2021 Injection',
    severity: 'High',
    confidence: 'High',
    languages: ['js'],
    pattern:
      /`(?:[^`\\]|\\[\s\S])*?\b(?:SELECT\b[\s\S]*?\bFROM|INSERT\s+INTO|UPDATE\b[\s\S]*?\bSET|DELETE\s+FROM)\b(?:[^`\\]|\\[\s\S])*?\$\{/i,
    description:
      'A SQL statement is built with a template literal containing ${...}. Interpolation happens before the driver sees the query, so the value is treated as SQL.',
    recommendation:
      'Use bound parameters. If you want tagged-template ergonomics, use a library that parameterises for you, such as postgres.js or sql-template-strings.',
  },
  {
    id: 'SQLI-003',
    title: 'SQL query built from a Python f-string',
    category: 'SQLi',
    cwe: 'CWE-89',
    owasp: 'A03:2021 Injection',
    severity: 'High',
    confidence: 'High',
    languages: ['py'],
    pattern:
      /\bf(["'])(?:(?!\1)[\s\S])*?\b(?:SELECT\b[\s\S]*?\bFROM|INSERT\s+INTO|UPDATE\b[\s\S]*?\bSET|DELETE\s+FROM)\b(?:(?!\1)[\s\S])*?\{/i,
    description:
      'A SQL statement is built with an f-string. The value is substituted into the query text before execution.',
    recommendation:
      'Use the DB-API placeholder form: cur.execute("SELECT ... WHERE id = %s", (user_id,)) — note the comma, the parameters go in a tuple.',
  },
  {
    id: 'SQLI-004',
    title: 'SQL query built with %-formatting',
    category: 'SQLi',
    cwe: 'CWE-89',
    owasp: 'A03:2021 Injection',
    severity: 'High',
    confidence: 'High',
    languages: ['py'],
    pattern: new RegExp(SQL_IN_STRING + String.raw`\s*%\s*[A-Za-z_(\[]`, 'i'),
    description:
      'A SQL statement is formatted with the % operator before execution, so the substituted value becomes part of the query text.',
    recommendation:
      'Pass parameters to cur.execute() as a second argument instead of formatting them into the string.',
  },
  {
    id: 'SQLI-005',
    title: 'SQL query built with .format()',
    category: 'SQLi',
    cwe: 'CWE-89',
    owasp: 'A03:2021 Injection',
    severity: 'High',
    confidence: 'High',
    languages: ['py'],
    pattern: new RegExp(SQL_IN_STRING + String.raw`\s*\.\s*format\s*\(`, 'i'),
    description:
      'A SQL statement is built with str.format(). The substituted value becomes part of the query text.',
    recommendation:
      'Pass parameters to cur.execute() as a second argument instead of formatting them into the string.',
  },
  {
    id: 'NOSQLI-001',
    title: 'Request data passed directly into a database query object',
    category: 'NoSQLi',
    cwe: 'CWE-943',
    owasp: 'A03:2021 Injection',
    severity: 'High',
    confidence: 'Medium',
    languages: ['js'],
    pattern:
      /\.\s*(?:find|findOne|findOneAnd\w+|update\w*|delete\w*|remove|count\w*|aggregate)\s*\(\s*\{[^}]*\b(?:req|request)\s*\.\s*(?:body|query|params)\b/,
    // Mongoose casts _id to an ObjectId and throws on a non-castable value, so
    // that specific shape cannot be turned into an operator injection.
    suppressIf: /_id\s*:\s*(?:req|request)\s*\.\s*(?:params|query|body)/,
    description:
      'A value from the request is placed straight into a query document. If the client sends an object such as {"$gt":""} instead of a string, it is interpreted as a query operator and can bypass the filter entirely.',
    recommendation:
      'Cast the value to the type you expect (String(req.body.email)) or validate the request body with a schema validator before querying.',
  },

  // ------------------------------------------------------------- Command execution
  {
    id: 'CMDI-001',
    title: 'Shell command built by concatenation (Node)',
    category: 'CommandInjection',
    cwe: 'CWE-78',
    owasp: 'A03:2021 Injection',
    severity: 'High',
    confidence: 'High',
    languages: ['js'],
    pattern:
      /\b(?:child_process\s*\.\s*)?(?:exec|execSync)\s*\(\s*(?:(["'])(?:(?!\1)[\s\S])*?\1\s*\+|`[^`]*\$\{)/,
    description:
      'A shell command is assembled from a string literal and a variable. Shell metacharacters in that variable (; | && $()) run as separate commands.',
    recommendation:
      'Use execFile() or spawn() with the arguments as an array — they do not invoke a shell, so metacharacters are inert.',
  },
  {
    id: 'CMDI-002',
    title: 'Shell command built by concatenation (Python)',
    category: 'CommandInjection',
    cwe: 'CWE-78',
    owasp: 'A03:2021 Injection',
    severity: 'High',
    confidence: 'High',
    languages: ['py'],
    pattern:
      /\b(?:os\s*\.\s*(?:system|popen)|subprocess\s*\.\s*(?:call|run|Popen|check_output|check_call))\s*\(\s*(?:f?(["'])(?:(?!\1)[\s\S])*?\1\s*[+%]|f(["']))/,
    description:
      'A shell command is assembled from a string literal and a variable. Shell metacharacters in that variable run as separate commands.',
    recommendation:
      'Use subprocess.run([...]) with the command and arguments as a list, and leave shell=False (the default).',
  },
  {
    id: 'CMDI-003',
    title: 'Subprocess invoked with shell=True',
    category: 'CommandInjection',
    cwe: 'CWE-78',
    owasp: 'A03:2021 Injection',
    severity: 'Medium',
    confidence: 'Medium',
    languages: ['py'],
    pattern: /\bshell\s*=\s*True\b/,
    description:
      'shell=True runs the command through /bin/sh, so any metacharacter in the command string is interpreted rather than treated as text.',
    recommendation:
      'Drop shell=True and pass the command as a list of arguments.',
  },
  {
    id: 'RCE-001',
    title: 'Use of eval()',
    category: 'RCE',
    cwe: 'CWE-95',
    owasp: 'A03:2021 Injection',
    severity: 'High',
    confidence: 'Medium',
    languages: ['js', 'py', 'php'],
    pattern: /(?<![.\w$])eval\s*\(/,
    description:
      'eval() executes its argument as code. If any part of that argument can be influenced by a user, this is remote code execution.',
    recommendation:
      'Replace with an explicit parser — JSON.parse for data, a lookup table for dispatch, or ast.literal_eval in Python.',
  },
  {
    id: 'RCE-002',
    title: 'Code built with new Function()',
    category: 'RCE',
    cwe: 'CWE-95',
    owasp: 'A03:2021 Injection',
    severity: 'High',
    confidence: 'High',
    languages: ['js'],
    pattern: /\bnew\s+Function\s*\(/,
    description:
      'new Function() compiles a string into executable code, with the same consequences as eval().',
    recommendation:
      'Build the behaviour you need with ordinary functions, or dispatch through a map of known-safe handlers.',
  },
  {
    id: 'RCE-003',
    title: 'Code executed through the vm module',
    category: 'RCE',
    cwe: 'CWE-94',
    owasp: 'A03:2021 Injection',
    severity: 'High',
    confidence: 'Medium',
    languages: ['js'],
    pattern: /\bvm\s*\.\s*run(?:InNewContext|InThisContext|InContext)\s*\(/,
    description:
      'The vm module is frequently mistaken for a sandbox. Escapes from vm contexts are well documented and it is not a security boundary.',
    recommendation:
      'Do not execute untrusted code in-process. If you must, isolate it in a separate process with dropped privileges, or a real sandbox such as isolated-vm.',
  },
  {
    id: 'RCE-004',
    title: 'setTimeout/setInterval called with a string',
    category: 'RCE',
    cwe: 'CWE-95',
    owasp: 'A03:2021 Injection',
    severity: 'Medium',
    confidence: 'High',
    languages: ['js'],
    pattern: /\bset(?:Timeout|Interval)\s*\(\s*["'`]/,
    description:
      'When passed a string rather than a function, these timers evaluate it as code, exactly like eval().',
    recommendation: 'Pass a function reference or an arrow function instead.',
  },
  {
    id: 'DESER-001',
    title: 'Unsafe deserialisation with pickle',
    category: 'Deserialization',
    cwe: 'CWE-502',
    owasp: 'A08:2021 Software and Data Integrity Failures',
    severity: 'High',
    confidence: 'High',
    languages: ['py'],
    pattern: /\b(?:pickle|cPickle|_pickle|dill|shelve)\s*\.\s*loads?\s*\(/,
    description:
      'pickle executes constructor code while loading. Deserialising data you did not produce yourself is equivalent to running it.',
    recommendation:
      'Use JSON for untrusted data. If you need richer types, use a schema-validated format such as protobuf.',
  },
  {
    id: 'DESER-002',
    title: 'yaml.load() without a safe loader',
    category: 'Deserialization',
    cwe: 'CWE-502',
    owasp: 'A08:2021 Software and Data Integrity Failures',
    severity: 'High',
    confidence: 'High',
    languages: ['py'],
    pattern: /\byaml\s*\.\s*load\s*\(/,
    suppressIf: /Loader\s*=\s*(?:yaml\.)?(?:Safe|CSafe|Base)Loader/,
    description:
      'The default YAML loader can construct arbitrary Python objects, which allows code execution from a crafted document.',
    recommendation: 'Use yaml.safe_load(), or pass Loader=yaml.SafeLoader explicitly.',
  },

  // -------------------------------------------------------------------- File access
  {
    id: 'PATH-001',
    title: 'File path built from user input',
    category: 'PathTraversal',
    cwe: 'CWE-22',
    owasp: 'A01:2021 Broken Access Control',
    severity: 'High',
    confidence: 'Medium',
    languages: ['js', 'py'],
    pattern:
      /\b(?:fs\s*\.\s*(?:readFile|readFileSync|writeFile|writeFileSync|appendFile|createReadStream|createWriteStream|unlink|unlinkSync|open)|open|res\s*\.\s*sendFile|send_file|send_from_directory)\s*\(\s*(?:(["'])(?:(?!\1)[\s\S])*?\1\s*\+|`[^`]*\$\{|[A-Za-z_$][\w$]*\s*\+)/,
    description:
      'A filesystem path is concatenated from a literal and a variable. A value containing ../ escapes the intended directory.',
    recommendation:
      'Resolve the path and verify it stays inside the base directory: const p = path.resolve(base, name); if (!p.startsWith(base + path.sep)) reject.',
  },

  // -------------------------------------------------------------------------- SSRF
  {
    id: 'SSRF-001',
    title: 'Outbound request to a user-supplied URL',
    category: 'SSRF',
    cwe: 'CWE-918',
    owasp: 'A10:2021 Server-Side Request Forgery',
    severity: 'High',
    confidence: 'Medium',
    languages: ['js', 'py'],
    pattern:
      /\b(?:axios|fetch|requests|superagent|got|needle|urllib\s*\.\s*request)\s*(?:\.\s*(?:get|post|put|patch|delete|head|request|urlopen))?\s*\(\s*[^)]{0,100}?\b(?:req|request)\s*\.\s*(?:body|query|params|args|form)\b/,
    description:
      'The server fetches a URL supplied by the client. That lets a user reach internal services, localhost, and cloud metadata endpoints from inside your network perimeter.',
    recommendation:
      'Allow only http/https, resolve the hostname and reject private, loopback and link-local ranges, set a timeout and a response size cap, and do not follow redirects blindly.',
  },
  {
    id: 'REDIRECT-001',
    title: 'Redirect target taken from user input',
    category: 'OpenRedirect',
    cwe: 'CWE-601',
    owasp: 'A01:2021 Broken Access Control',
    severity: 'Medium',
    confidence: 'Medium',
    languages: ['js'],
    pattern:
      /\b(?:res\s*\.\s*redirect|location\s*\.\s*(?:href|replace|assign)|window\s*\.\s*location\s*)\s*[=(]\s*[^;)]{0,80}?\b(?:(?:req|request)\s*\.\s*(?:query|body|params)|location\s*\.\s*search)\b/,
    description:
      'The redirect destination comes from the request, so an attacker can send users from your trusted domain to one they control — the classic setup for a phishing link.',
    recommendation:
      'Redirect only to a known list of paths, or verify the target is a relative path on your own origin.',
  },

  // --------------------------------------------------------------------------- XSS
  {
    id: 'XSS-001',
    title: 'Assignment to innerHTML / outerHTML',
    category: 'XSS',
    cwe: 'CWE-79',
    owasp: 'A03:2021 Injection',
    severity: 'Medium',
    confidence: 'Medium',
    languages: ['js'],
    pattern: /\.\s*(?:innerHTML|outerHTML)\s*=\s*(?!\s*(['"`])\1)/,
    suppressIf: SANITISERS,
    description:
      'Assigning to innerHTML parses the value as HTML, so any markup in it — including <img onerror=...> — executes.',
    recommendation:
      'Use textContent when you want text. If you genuinely need HTML, run it through DOMPurify.sanitize() first.',
  },
  {
    id: 'XSS-002',
    title: 'Use of insertAdjacentHTML',
    category: 'XSS',
    cwe: 'CWE-79',
    owasp: 'A03:2021 Injection',
    severity: 'Medium',
    confidence: 'Medium',
    languages: ['js'],
    pattern: /\.\s*insertAdjacentHTML\s*\(/,
    suppressIf: SANITISERS,
    description: 'insertAdjacentHTML parses its argument as HTML, with the same consequences as innerHTML.',
    recommendation: 'Use insertAdjacentText, or sanitise the markup before inserting it.',
  },
  {
    id: 'XSS-003',
    title: 'Use of document.write',
    category: 'XSS',
    cwe: 'CWE-79',
    owasp: 'A03:2021 Injection',
    severity: 'Medium',
    confidence: 'Medium',
    languages: ['js'],
    pattern: /\bdocument\s*\.\s*write(?:ln)?\s*\(/,
    suppressIf: SANITISERS,
    description: 'document.write injects its argument into the document as markup during parsing.',
    recommendation: 'Build nodes with createElement and textContent, and append them.',
  },
  {
    id: 'XSS-004',
    title: 'jQuery .html() with a dynamic value',
    category: 'XSS',
    cwe: 'CWE-79',
    owasp: 'A03:2021 Injection',
    severity: 'Medium',
    confidence: 'Medium',
    languages: ['js'],
    pattern: /\$\s*\([^)]*\)\s*(?:\.\s*\w+\s*\([^)]*\)\s*)*\.\s*html\s*\(\s*(?!\s*(['"`])\1\s*\))[^)]/,
    suppressIf: SANITISERS,
    description: '.html() sets markup rather than text, so any HTML in the value is parsed and executed.',
    recommendation: 'Use .text() for text content, or sanitise before calling .html().',
  },
  {
    id: 'XSS-005',
    title: 'Use of dangerouslySetInnerHTML',
    category: 'XSS',
    cwe: 'CWE-79',
    owasp: 'A03:2021 Injection',
    severity: 'Medium',
    confidence: 'Medium',
    languages: ['js'],
    pattern: /dangerouslySetInnerHTML/,
    suppressIf: SANITISERS,
    description:
      'This prop deliberately bypasses React’s automatic escaping. Whatever it receives is parsed as HTML.',
    recommendation: 'Render the value as a normal child so React escapes it, or sanitise with DOMPurify first.',
  },
  {
    id: 'XSS-006',
    title: 'Vue v-html directive',
    category: 'XSS',
    cwe: 'CWE-79',
    owasp: 'A03:2021 Injection',
    severity: 'Medium',
    confidence: 'Medium',
    languages: ['js'],
    pattern: /\bv-html\s*=/,
    suppressIf: SANITISERS,
    description: 'v-html renders its value as raw HTML, bypassing Vue’s escaping.',
    recommendation: 'Use {{ }} interpolation, or sanitise the value before binding it.',
  },
  {
    id: 'XSS-007',
    title: 'Request data reflected straight into a response',
    category: 'XSS',
    cwe: 'CWE-79',
    owasp: 'A03:2021 Injection',
    severity: 'High',
    confidence: 'Medium',
    languages: ['js'],
    pattern:
      /\bres\s*\.\s*(?:send|write|end)\s*\(\s*[^)]{0,100}?\b(?:req|request)\s*\.\s*(?:query|body|params)\b/,
    suppressIf: SANITISERS,
    description:
      'A value from the request is written into the response body without escaping — reflected cross-site scripting.',
    recommendation:
      'Escape the value for the HTML context, or return JSON and let the client render it as text.',
  },

  // ----------------------------------------------------------------------- Secrets
  {
    id: 'SECRET-001',
    title: 'Hardcoded credential',
    category: 'Secrets',
    cwe: 'CWE-798',
    owasp: 'A07:2021 Identification and Authentication Failures',
    severity: 'High',
    confidence: 'Medium',
    languages: ['any'],
    pattern:
      /\b(?:api[_-]?key|apikey|secret[_-]?key|secret|password|passwd|pwd|token|access[_-]?key|private[_-]?key|auth[_-]?token|client[_-]?secret|db[_-]?pass\w*)\s*[:=]\s*(["'])([A-Za-z0-9_\-.\/+=]{8,})\1/i,
    suppressIf: SECRET_PLACEHOLDERS,
    entropyGroup: 2,
    minEntropy: 2.6,
    description:
      'A credential appears to be written directly into the source. Anything committed to git stays in its history even after it is deleted.',
    recommendation:
      'Move the value to an environment variable, rotate the exposed credential, and purge it from git history.',
  },
  {
    id: 'SECRET-002',
    title: 'Recognisable API key format',
    category: 'Secrets',
    cwe: 'CWE-798',
    owasp: 'A07:2021 Identification and Authentication Failures',
    severity: 'High',
    confidence: 'High',
    languages: ['any'],
    pattern:
      /\b(?:AKIA[0-9A-Z]{16}|ASIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{30,}|sk-[A-Za-z0-9_-]{16,}|xox[baprs]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{35}|glpat-[A-Za-z0-9_-]{20})\b/,
    description:
      'This value matches the published format of a real API credential (AWS, GitHub, OpenAI, Slack, Google or GitLab).',
    recommendation:
      'Rotate this key immediately — assume it is compromised — then load it from the environment instead.',
  },
  {
    id: 'SECRET-003',
    title: 'Private key committed to source',
    category: 'Secrets',
    cwe: 'CWE-798',
    owasp: 'A07:2021 Identification and Authentication Failures',
    severity: 'High',
    confidence: 'High',
    languages: ['any'],
    pattern: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY-----/,
    description: 'A PEM-encoded private key block is present in the source.',
    recommendation:
      'Remove the key, regenerate the pair, and load the private half from a secret store or environment variable at runtime.',
  },

  // ---------------------------------------------------------------------- Crypto
  {
    id: 'CRYPTO-001',
    title: 'Broken hash algorithm',
    category: 'Crypto',
    cwe: 'CWE-328',
    owasp: 'A02:2021 Cryptographic Failures',
    severity: 'Medium',
    confidence: 'High',
    languages: ['js', 'py'],
    pattern: /\b(?:createHash\s*\(\s*["']|hashlib\s*\.\s*)(?:md5|sha1)\b/i,
    description:
      'MD5 and SHA-1 are broken for collision resistance and far too fast for password storage.',
    recommendation:
      'Use SHA-256 for integrity. For passwords use bcrypt, scrypt or Argon2 — never a plain hash.',
  },
  {
    id: 'CRYPTO-002',
    title: 'Weak or unauthenticated cipher',
    category: 'Crypto',
    cwe: 'CWE-327',
    owasp: 'A02:2021 Cryptographic Failures',
    severity: 'Medium',
    confidence: 'High',
    languages: ['js', 'py'],
    pattern: /\b(?:createCipheriv|createDecipheriv|new\s+Cipher)\s*\(\s*["'](?:des|des-ede3|rc4|bf|aes-\d+-ecb)/i,
    description:
      'DES, RC4 and any ECB mode are unsafe. ECB in particular leaks structure because identical plaintext blocks produce identical ciphertext.',
    recommendation: 'Use an authenticated mode such as AES-256-GCM.',
  },

  // -------------------------------------------------------- Auth & misconfiguration
  {
    id: 'AUTH-001',
    title: 'JWT verification accepts the "none" algorithm',
    category: 'Auth',
    cwe: 'CWE-347',
    owasp: 'A02:2021 Cryptographic Failures',
    severity: 'High',
    confidence: 'High',
    languages: ['js', 'py'],
    pattern: /algorithms?\s*[:=]\s*\[?\s*["']none["']/i,
    description:
      'Allowing alg:none means a token with no signature is accepted, so anyone can mint a valid token for any user.',
    recommendation: 'Pin the algorithm explicitly, e.g. { algorithms: ["HS256"] }.',
  },
  {
    id: 'AUTH-002',
    title: 'JWT decoded without verifying the signature',
    category: 'Auth',
    cwe: 'CWE-347',
    owasp: 'A07:2021 Identification and Authentication Failures',
    severity: 'High',
    confidence: 'Medium',
    languages: ['js'],
    pattern: /\bjwt\s*\.\s*decode\s*\(/,
    description:
      'jwt.decode() reads the payload without checking the signature. Any claim it returns is attacker-controlled.',
    recommendation: 'Use jwt.verify() with the secret and an explicit algorithm list.',
  },
  {
    id: 'TLS-001',
    title: 'TLS certificate verification disabled',
    category: 'TLS',
    cwe: 'CWE-295',
    owasp: 'A02:2021 Cryptographic Failures',
    severity: 'High',
    confidence: 'High',
    languages: ['js', 'py'],
    pattern:
      /NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*["']?0|rejectUnauthorized\s*:\s*false|verify\s*=\s*False|InsecureSkipVerify\s*:\s*true/,
    description:
      'With verification off, any certificate is accepted, which removes the protection TLS exists to provide and permits transparent interception.',
    recommendation:
      'Leave verification on. For a self-signed certificate in development, add that specific CA rather than disabling the check.',
  },
  {
    id: 'CONFIG-001',
    title: 'Debug mode enabled',
    category: 'Misconfiguration',
    cwe: 'CWE-489',
    owasp: 'A05:2021 Security Misconfiguration',
    severity: 'High',
    confidence: 'Medium',
    languages: ['py', 'js'],
    pattern: /\b(?:debug\s*=\s*True|app\s*\.\s*debug\s*=\s*True|DEBUG\s*=\s*True)\b/,
    description:
      'Flask and Django debug modes expose an interactive console. Anyone who can reach it can execute code on the server.',
    recommendation:
      'Set debug to False and serve through a production WSGI server such as gunicorn or waitress.',
  },
  {
    id: 'CONFIG-002',
    title: 'CORS enabled for every origin',
    category: 'Misconfiguration',
    cwe: 'CWE-942',
    owasp: 'A05:2021 Security Misconfiguration',
    severity: 'Medium',
    confidence: 'Medium',
    languages: ['js'],
    pattern: /\bcors\s*\(\s*\)|["']Access-Control-Allow-Origin["']\s*,\s*["']\*["']|origin\s*:\s*["']\*["']/,
    description:
      'Calling cors() with no options reflects every origin, so any website can call your API with the browser attaching whatever credentials it holds.',
    recommendation: 'Pass an explicit origin allowlist: cors({ origin: ["https://app.example.com"] }).',
  },
  {
    id: 'COOKIE-001',
    title: 'Cookie set without HttpOnly',
    category: 'Misconfiguration',
    cwe: 'CWE-1004',
    owasp: 'A05:2021 Security Misconfiguration',
    severity: 'Medium',
    confidence: 'Low',
    languages: ['js'],
    pattern: /\bres\s*\.\s*cookie\s*\(/,
    suppressIf: /httpOnly\s*:\s*true/i,
    description:
      'Without HttpOnly the cookie is readable by JavaScript, so any XSS on the page can steal the session.',
    recommendation: 'Set { httpOnly: true, secure: true, sameSite: "lax" }.',
  },
  {
    id: 'PROTO-001',
    title: 'Object property written from a user-supplied key',
    category: 'PrototypePollution',
    cwe: 'CWE-1321',
    owasp: 'A08:2021 Software and Data Integrity Failures',
    severity: 'Medium',
    confidence: 'Medium',
    languages: ['js'],
    pattern:
      /\[\s*(?:req|request)\s*\.\s*(?:body|query|params)\s*(?:\.\s*[A-Za-z_$][\w$]*|\[[^\]]+\])\s*\]\s*=/,
    description:
      'The property name comes from the request. A key of __proto__ or constructor writes onto Object.prototype and affects every object in the process.',
    recommendation:
      'Reject the keys __proto__, constructor and prototype, or use a Map instead of a plain object.',
  },
];

export default rules;
