interface Issue {
  type: string;
  severity: 'High' | 'Medium' | 'Low';
  description: string;
  recommendation: string;
}

export const analyze = (input: string): Issue[] => {
  const issues: Issue[] = [];

  // 1. SQL Injection
  if (/(SELECT|INSERT|UPDATE|DELETE)\s+.*(FROM|INTO|SET)\s+/i.test(input) && /(\+|\.concat)/.test(input)) {
    issues.push({
      type: 'SQLi',
      severity: 'High',
      description: 'Potential SQL Injection: Concatenated query detected.',
      recommendation: 'Use parameterized queries or prepared statements.',
    });
  }

  // 2. XSS
  if (/(innerHTML|outerHTML|document\.write|dangerouslySetInnerHTML)/.test(input)) {
    issues.push({
      type: 'XSS',
      severity: 'Medium',
      description: 'Potential Cross-Site Scripting (XSS) sink detected.',
      recommendation: 'Ensure all user input is sanitized before rendering to DOM.',
    });
  }

  // 3. Eval/Exec
  if (/(eval\(|exec\(|setTimeout\s*\([^,]+\+)/.test(input)) {
    issues.push({
      type: 'RCE',
      severity: 'High',
      description: 'Dangerous code execution function detected.',
      recommendation: 'Avoid using eval() or similar functions with dynamic input.',
    });
  }

  // 4. Hardcoded Secrets (Basic)
  if (/(api_key|password|secret)\s*=\s*['"][a-zA-Z0-9]{10,}['"]/.test(input)) {
    issues.push({
      type: 'Secrets',
      severity: 'High',
      description: 'Possible hardcoded credential found.',
      recommendation: 'Use environment variables to store secrets.',
    });
  }

  return issues;
};