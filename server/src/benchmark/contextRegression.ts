import assert from 'node:assert/strict';
import {scanPythonContext} from '../services/analyzer/pythonContext';
const tests:[string,string,string,boolean][]=[
['request path','from flask import request\nx=request.args.get("name")\nopen(x)','PY-PATH',true],
['literal path','from flask import request\nx=request.args.get("name")\nx="static.txt"\nopen(x)','PY-PATH',false],
['parameterized SQL','from flask import request\nx=request.form["x"]\ncur.execute("SELECT name FROM users WHERE id=?", (x,))','PY-SQL',false],
['dynamic SQL','from flask import request\nx=request.form["x"]\nq=f"SELECT name FROM users WHERE id={x}"\ncur.execute(q)','PY-SQL',true],
['html escaped','from flask import request\nfrom markupsafe import escape\n@app.route("/")\ndef f():\n return escape(request.args["x"])','PY-XSS',false],
['html unescaped','from flask import request\n@app.route("/")\ndef f():\n return request.args["x"]','PY-XSS',true],
['dict overwrite','from flask import request\nd={}\nd["x"]=request.args["x"]\nd["x"]="static"\nopen(d["x"])','PY-PATH',false],
['config data flow','from flask import request\nimport configparser\nc=configparser.ConfigParser()\nc.set("s","k",request.args["x"])\nopen(c.get("s","k"))','PY-PATH',true],
['safe config lookup','from flask import request\nimport configparser\nc=configparser.ConfigParser()\nc.set("s","a",request.args["x"])\nc.set("s","b","static")\nopen(c.get("s","b"))','PY-PATH',false],
['weak random token','import random\ntoken=str(random.randint(0,100))','PY-RNG',true],
['non-security random','import random\nroll=random.randint(1,6)','PY-RNG',false],
['explicit TLS disable','import requests as rq\nrq.get("https://example.com",verify=False)','PY-TLS',true],
['TLS verify','import requests\nrequests.get("https://example.com",verify=True)','PY-TLS',false],
['secure cookie','response.set_cookie("name","value",secure=True)','PY-COOKIE',false],
['insecure cookie','response.set_cookie("name","value",secure=False)','PY-COOKIE',true],
['weak hash','import hashlib\nh=hashlib.new("md5")','PY-HASH',true],
['nonsecurity hash','import hashlib\nh=hashlib.md5(b"x",usedforsecurity=False)','PY-HASH',false],
['list branch','from flask import request\nimport subprocess\na=[]\nif x:\n a.append("sh")\nelse:\n a.append("bash")\na.append("-c")\na.append(request.form["x"])\nsubprocess.run(a)','PY-CMD',true],
['comment and string','# open(request.args["x"])\na="exec(request.args[0])"','PY-PATH',false],
];
for(const [name,code,rule,expected] of tests){
 const actual=scanPythonContext(code).some(f=>f.ruleId===rule);
 assert.equal(actual,expected,name);
 console.log('PASS',name);
}
console.log(tests.length+' contextual unit tests passed');
