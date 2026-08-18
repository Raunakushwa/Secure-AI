import os
import re

import joblib
from flask import Flask, request, jsonify
from flask_cors import CORS

app = Flask(__name__)
# Only the API server calls this service; it is not a public endpoint.
CORS(app, origins=os.environ.get('CORS_ORIGINS', 'http://localhost:5000').split(','))

# Reject oversized payloads rather than reading them into memory.
app.config['MAX_CONTENT_LENGTH'] = int(os.environ.get('MAX_CONTENT_BYTES', 1024 * 1024))

# Load the trained model
MODEL_PATH = 'vulnerability_model.pkl'
model = None

def load_model():
    global model
    if os.path.exists(MODEL_PATH):
        model = joblib.load(MODEL_PATH)
        print(f"Model loaded from {MODEL_PATH}")
    else:
        print(f"Warning: Model file {MODEL_PATH} not found. Using fallback scoring.")
        model = None

def extract_features(code):
    """Extract simple features from code for ML prediction"""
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

@app.route('/predict', methods=['POST'])
def predict():
    try:
        data = request.json
        code = data.get('code', '')
        
        if not code:
            return jsonify({'error': 'No code provided'}), 400
        
        # Extract features
        features = extract_features(code)
        
        # If model exists, use it; otherwise use rule-based fallback
        if model:
            try:
                # Reshape for sklearn (expects 2D array)
                import numpy as np
                feature_array = np.array([features])
                probability = model.predict_proba(feature_array)[0][1]  # Probability of class 1 (vulnerable)
            except Exception as e:
                print(f"Model prediction error: {e}, using fallback")
                probability = min(0.9, features[1] * 0.15 + features[2] * 0.3)  # Fallback scoring
        else:
            # Rule-based fallback scoring
            probability = min(0.95, features[1] * 0.15 + features[2] * 0.3 + features[3] * 0.2 + features[4] * 0.2)
        
        return jsonify({
            'probability_vulnerable': float(probability),
            'features': {
                'length': features[0],
                'suspicious_patterns': features[1],
                'dangerous_char_ratio': features[2]
            }
        })
    except Exception as e:
        print(f"Error in /predict: {e}")
        return jsonify({'error': str(e)}), 500

@app.route('/health', methods=['GET'])
def health():
    return jsonify({'status': 'ok', 'model_loaded': model is not None})

if __name__ == '__main__':
    load_model()
    port = int(os.environ.get('PORT', 5001))
    # debug=True exposes the Werkzeug interactive debugger, which allows
    # arbitrary code execution to anyone who can reach the port. Binding to
    # 0.0.0.0 made that reachable from the whole network. (F-07)
    host = os.environ.get('HOST', '127.0.0.1')
    debug = os.environ.get('FLASK_DEBUG', '').lower() in ('1', 'true', 'yes')
    if debug:
        print('WARNING: debug mode is on. Never do this on a reachable interface.')
    app.run(host=host, port=port, debug=debug)
