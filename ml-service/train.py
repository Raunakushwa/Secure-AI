import joblib
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import train_test_split
import re

def extract_features(code):
    """Extract features from code for ML prediction"""
    features = []
    
    # Feature 1: Length of code
    features.append(len(code))
    
    # Feature 2: Number of suspicious patterns
    suspicious_patterns = [
        r'eval\s*\(',
        r'exec\s*\(',
        r'SELECT.*FROM',
        r'INSERT.*INTO',
        r'UPDATE.*SET',
        r'DELETE.*FROM',
        r'innerHTML',
        r'document\.write',
        r'\.concat\s*\(',
        r'password\s*=',
        r'api_key\s*=',
        r'secret\s*='
    ]
    
    pattern_count = sum(1 for pattern in suspicious_patterns if re.search(pattern, code, re.IGNORECASE))
    features.append(pattern_count)
    
    # Feature 3: Ratio of suspicious characters
    dangerous_chars = ['<', '>', '"', "'", ';', '(', ')', '{', '}']
    char_ratio = sum(code.count(c) for c in dangerous_chars) / max(len(code), 1)
    features.append(char_ratio)
    
    # Feature 4: Contains SQL keywords
    sql_keywords = ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'DROP', 'CREATE', 'ALTER']
    has_sql = any(keyword in code.upper() for keyword in sql_keywords)
    features.append(1 if has_sql else 0)
    
    # Feature 5: Contains script tags or HTML
    has_html = '<script' in code.lower() or '<iframe' in code.lower() or 'onerror=' in code.lower()
    features.append(1 if has_html else 0)
    
    return features

# Generate synthetic training data
def generate_training_data():
    """Generate synthetic training examples"""
    X = []
    y = []
    
    # Vulnerable examples
    vulnerable_samples = [
        "SELECT * FROM users WHERE id=" + "user_var",
        "eval(user_input)",
        "document.write('<script>alert(1)</script>')",
        "db.query('SELECT * FROM users WHERE id=' + req.query.id)",
        "innerHTML = userInput",
        "password = 'hardcoded123'",
        "exec('rm -rf /')",
        "const sql = 'DELETE FROM users WHERE id=' + id",
        "<script>alert('XSS')</script>",
        "api_key = 'sk-1234567890abcdef'",
        "UPDATE users SET password='" + "newPass" + "'",
        "dangerouslySetInnerHTML={{__html: userContent}}",
    ]
    
    for sample in vulnerable_samples:
        X.append(extract_features(sample))
        y.append(1)  # Vulnerable
    
    # Safe examples
    safe_samples = [
        "const x = 5;",
        "function add(a, b) { return a + b; }",
        "const user = await db.findOne({ id: userId });",
        "const result = await fetch('/api/data');",
        "const name = req.body.name;",
        "console.log('Hello World');",
        "const items = [1, 2, 3];",
        "if (user.isAdmin) { return true; }",
        "const config = { port: 3000 };",
        "import React from 'react';",
        "export default function App() { return <div>Hello</div>; }",
        "const data = JSON.parse(response);",
    ]
    
    for sample in safe_samples:
        X.append(extract_features(sample))
        y.append(0)  # Safe
    
    # Add more variations
    for _ in range(50):
        # Random vulnerable-like
        random_vuln = "SELECT * FROM table WHERE id=" + str(np.random.randint(1, 100))
        X.append(extract_features(random_vuln))
        y.append(1)
        
        # Random safe-like
        random_safe = "const x = " + str(np.random.randint(1, 100)) + ";"
        X.append(extract_features(random_safe))
        y.append(0)
    
    return np.array(X), np.array(y)

if __name__ == '__main__':
    print("Generating training data...")
    X, y = generate_training_data()
    
    print(f"Training set size: {len(X)} samples")
    print(f"Features per sample: {len(X[0])}")
    print(f"Vulnerable samples: {sum(y)}, Safe samples: {len(y) - sum(y)}")
    
    # Split data
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)
    
    # Train model
    print("Training Random Forest classifier...")
    model = RandomForestClassifier(n_estimators=100, random_state=42, max_depth=10)
    model.fit(X_train, y_train)
    
    # Evaluate
    train_score = model.score(X_train, y_train)
    test_score = model.score(X_test, y_test)
    print(f"Training accuracy: {train_score:.2%}")
    print(f"Test accuracy: {test_score:.2%}")
    
    # Save model
    model_path = 'vulnerability_model.pkl'
    joblib.dump(model, model_path)
    print(f"Model saved to {model_path}")
