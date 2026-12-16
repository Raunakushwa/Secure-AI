/**
 * Intra-procedural Python source/sink screening over Lezer's syntax tree.
 * This is a bounded, may-flow analysis, not a proof of exploitability.
 * Never evaluates or imports the submitted program.
 */
import {parser} from '@lezer/python';
import type {SyntaxNode} from '@lezer/common';
import type {Finding, Severity} from './types';

type Primitive = string | number | boolean | null;
type Value = { mask:number; weak?:number; literal?:Primitive; items?:Value[]; fields?:Map<string,Value>; kind?:string; path?:string };
type Env = Map<string,Value>;
const HTML=1, SQL=2, PATH=4, CMD=8, CODE=16, LDAP=32, XPATH=64, URL=128, SESSION=256, ALL=511;
const empty=():Value=>({mask:0});
const lit=(literal:Primitive):Value=>({mask:0,literal});
const source=():Value=>({mask:ALL});
const join=(...vs:Value[]):Value=>{
  const a=vs[0]??empty();
  const out:Value={mask:vs.reduce((m,v)=>m|v.mask,0),weak:vs.find(v=>v.weak!==undefined)?.weak};
  if(vs.length && vs.every(v=>v.literal===a.literal))out.literal=a.literal;
  if(vs.length && vs.every(v=>v.kind===a.kind))out.kind=a.kind;
  if(vs.length && vs.every(v=>v.path===a.path))out.path=a.path;
  if(vs.length===1){out.items=a.items;out.fields=a.fields;}
  return out;
};
const truth=(v:Value):boolean|undefined=>v.literal!==undefined?Boolean(v.literal):v.items!==undefined?!!v.items.length:undefined;
const key=(v:Value)=>v.literal===undefined?undefined:String(v.literal);
const specs={
  'PY-PATH': ['CWE-22','PathTraversal','High','Untrusted input reaches a filesystem path','Resolve under an approved directory and verify containment before opening.'],
  'PY-SQL': ['CWE-89','SQLi','High','Untrusted data reaches the SQL statement','Use parameterized statements; validate dynamic identifiers against an allowlist.'],
  'PY-CMD': ['CWE-78','CommandInjection','High','Untrusted data reaches a shell command','Use a fixed executable and an argument list without a shell.'],
  'PY-CODE': ['CWE-94','RCE','High','Untrusted data reaches dynamic code execution','Avoid executing input; parse structured data and use explicit dispatch.'],
  'PY-XSS': ['CWE-79','XSS','High','Unescaped request data reaches HTML output','Use context-appropriate output escaping and autoescaped templates.'],
  'PY-LDAP': ['CWE-90','LDAPInjection','High','Untrusted data reaches an LDAP filter','Use LDAP filter escaping and input allowlists.'],
  'PY-XPATH': ['CWE-643','XPathInjection','High','Untrusted data reaches an XPath query','Use XPath variables or a fixed expression with validated input.'],
  'PY-REDIRECT': ['CWE-601','OpenRedirect','Medium','Untrusted input reaches a redirect destination','Use an allowlist of destinations or validated relative URLs.'],
  'PY-SESSION': ['CWE-501','TrustBoundary','Medium','Unvalidated request data is stored in session state','Validate and authorize values before storing security-relevant session state.'],
  'PY-COOKIE': ['CWE-614','InsecureCookie','Medium','Cookie is explicitly configured without the Secure flag','Set Secure for sensitive cookies served over HTTPS.'],
  'PY-RNG': ['CWE-330','WeakRandomness','Medium','Non-cryptographic randomness reaches a security-sensitive value','Use secrets or an operating-system cryptographic random source.'],
  'PY-HASH': ['CWE-328','WeakCrypto','Medium','A weak hash algorithm is selected','Use an appropriate modern hash; use a password KDF for password storage.'],
  'PY-XXE': ['CWE-611','XXE','High','External XML entity resolution is explicitly enabled','Disable external entities and DTD processing when parsing untrusted XML.'],
  'PY-TLS': ['CWE-295','TLSValidation','High','TLS certificate verification is explicitly disabled','Enable certificate verification with a trusted CA bundle.'],
  'PY-TEMP': ['CWE-377','InsecureTemporaryFile','Medium','A race-prone temporary filename API is used','Use tempfile.NamedTemporaryFile or mkstemp to create files atomically.'],
  'PY-DESER': ['CWE-502','Deserialization','High','Untrusted data reaches an unsafe object deserializer','Use a non-executable format and a safe parser for untrusted input.'],
} as const;
type RuleId=keyof typeof specs;
export const pythonContextRuleCount=Object.keys(specs).length;

export function scanPythonContext(text:string):Finding[]{
  // Avoid excessive recursion on exceptionally large inputs; retain the original scanner.
  if(text.length>500_000)return [];
  const tree=parser.parse(text);
  const findings:Finding[]=[];
  const lines=text.split(/\r?\n/);
  const starts=[0]; for(let i=0;i<text.length;i++)if(text.charCodeAt(i)===10)starts.push(i+1);
  const seen=new Set<string>();
  const str=(n:SyntaxNode)=>text.slice(n.from,n.to);
  function kids(n:SyntaxNode):SyntaxNode[]{const a:SyntaxNode[]=[];for(let x=n.firstChild;x;x=x.nextSibling)a.push(x);return a;}
  function lineAt(pos:number){let lo=0,hi=starts.length;while(lo+1<hi){let m=(lo+hi)>>1;if(starts[m]<=pos)lo=m;else hi=m;}return lo+1;}
  function report(id:RuleId,pos:number){
    const line=lineAt(pos), unique=id+':'+line;if(seen.has(unique))return;seen.add(unique);
    const [cwe,type,severity,description,recommendation]=specs[id];
    findings.push({ruleId:id,cwe,type,severity:severity as Severity,confidence:'Medium',owasp: ({'PY-PATH':'A01:2021 Broken Access Control','PY-REDIRECT':'A01:2021 Broken Access Control','PY-SESSION':'A01:2021 Broken Access Control','PY-HASH':'A02:2021 Cryptographic Failures','PY-RNG':'A02:2021 Cryptographic Failures','PY-TLS':'A02:2021 Cryptographic Failures','PY-COOKIE':'A05:2021 Security Misconfiguration','PY-XXE':'A05:2021 Security Misconfiguration','PY-TEMP':'A04:2021 Insecure Design','PY-DESER':'A08:2021 Software and Data Integrity Failures'} as Partial<Record<RuleId,string>>)[id]??'A03:2021 Injection',description,recommendation,
      line,snippet:(lines[line-1]??'').trim().slice(0,200),location:'line '+line});
  }
  function valName(n:string,e:Env):Value{return e.get(n)??{mask:0,path:n};}
  function path(n:SyntaxNode,e:Env):string{
    if(n.name==='VariableName'||n.name==='PropertyName')return valName(str(n),e).path??str(n);
    const a=kids(n);if(n.name==='MemberExpression'&&a[1]?.name==='.')return path(a[0],e)+'.'+str(a[2]);
    return str(n);
  }
  function clone(e:Env):Env{return new Map(e);}
  function mergeValues(vs:Value[],depth=0):Value{
    const v=join(...vs);
    if(depth>=5||!vs.length)return v;
    if(vs.every(x=>x.items&&x.items.length===vs[0].items?.length))
      v.items=vs[0].items!.map((_,i)=>mergeValues(vs.map(x=>x.items![i]),depth+1));
    if(vs.every(x=>x.fields)){
      const keys=new Set(vs.flatMap(x=>[...x.fields!.keys()]));
      v.fields=new Map([...keys].map(k=>[k,mergeValues(vs.map(x=>x.fields!.get(k)??empty()),depth+1)]));
    }
    return v;
  }
  function merge(e:Env,branches:Env[]){
    const keys=new Set(branches.flatMap(b=>[...b.keys()]));
    for(const k of keys)e.set(k,mergeValues(branches.map(b=>b.get(k)??empty())));
  }
  function literalString(s:string):string{
    const m=s.match(/^[rubf]*("""|'''|"|')([\s\S]*)\1$/i);return m?m[2]:s;
  }
  function binary(op:string,l:Value,r:Value):Value{
    if(l.literal!==undefined&&r.literal!==undefined){
      const a=l.literal,b=r.literal;
      switch(op.trim()){
        case '+': if(typeof a==='string'&&typeof b==='string')return lit(a+b); if(typeof a==='number'&&typeof b==='number')return lit(a+b);break;
        case '-': if(typeof a==='number'&&typeof b==='number')return lit(a-b);break;
        case '*': if(typeof a==='number'&&typeof b==='number')return lit(a*b);break;
        case '>':case '<':case '>=':case '<=':
          if(typeof a==='number'&&typeof b==='number')return lit(op==='>'?a>b:op==='<'?a<b:op==='>='?a>=b:a<=b);break;
        case '==':case 'is':return lit(a===b);
        case '!=':case 'is not':return lit(a!==b);
        case 'in':case 'not in':if(typeof a==='string'&&typeof b==='string')return lit(op==='in'?b.includes(a):!b.includes(a));break;
        case 'and':return truth(l)?r:l;case 'or':return truth(l)?l:r;
      }
    }
    return join(l,r);
  }
  function values(n:SyntaxNode,e:Env,route:boolean):{pos:Value[],kw:Map<string,Value>,nodes:SyntaxNode[]}{
    const cs=kids(n).filter(n=>!['(',')',','].includes(n.name)),pos:Value[]=[],nodes:SyntaxNode[]=[],kw=new Map<string,Value>();
    for(let i=0;i<cs.length;i++){
      if(cs[i+1]?.name==='AssignOp'&&cs[i+2]){kw.set(str(cs[i]),evaluate(cs[i+2],e,route));i+=2;}
      else{nodes.push(cs[i]);pos.push(evaluate(cs[i],e,route));}
    }return {pos,kw,nodes};
  }
  function setTarget(n:SyntaxNode,v:Value,e:Env,route:boolean){
    if(n.name==='VariableName'){
      e.set(str(n),v);
      if(v.weak!==undefined&&/(?:token|password|secret|session|cookie|nonce|csrf|otp|auth|reset.?key)/i.test(str(n)))report('PY-RNG',v.weak);
    } else if(n.name==='MemberExpression'){
      const a=kids(n),base=a[0],p=path(base,e);
      if(a[1]?.name==='Subscript'){
        const index=kids(a[1]).filter(x=>!['[',']'].includes(x.name))[0];
        const idx=index?evaluate(index,e,route):empty(),k=key(idx);
        if(/(?:^|\.)\w*session\w*$/i.test(p)){
          if((v.mask|idx.mask)&SESSION)report('PY-SESSION',n.from);
          if(v.weak!==undefined)report('PY-RNG',v.weak);
        }
        if(base.name==='VariableName'&&k!==undefined){
          const old=valName(str(base),e), fields=new Map(old.fields??[]);
          fields.set(k,v); e.set(str(base),{...join(old,v),fields,kind:old.kind});
        }
      }
    }
  }
  function evaluate(n:SyntaxNode,e:Env,route:boolean):Value{
    const a=kids(n),s=str(n);
    switch(n.name){
      case 'String':return lit(literalString(s));
      case 'Number':{const d=Number(s.replace(/_/g,''));return Number.isFinite(d)?lit(d):empty();}
      case 'Boolean':return lit(s==='True');
      case 'None':return lit(null);
      case 'VariableName':return valName(s,e);
      case 'FormatString':{const r=a.filter(x=>x.name==='FormatReplacement');return r.length?{...join(...r.map(x=>evaluate(x,e,route))),literal:undefined}:lit(literalString(s));}
      case 'FormatReplacement':return join(...a.map(x=>evaluate(x,e,route)));
      case 'ConditionalExpression':{
        const i=a.findIndex(x=>x.name==='if'),j=a.findIndex(x=>x.name==='else');
        if(i>0&&j>i){const b=truth(evaluate(a[i+1],e,route));return b===true?evaluate(a[0],e,route):b===false?evaluate(a[j+1],e,route):join(evaluate(a[0],e,route),evaluate(a[j+1],e,route));}
        break;
      }
      case 'BinaryExpression':if(a.length>=3)return binary(a.slice(1,-1).map(str).join(' '),evaluate(a[0],e,route),evaluate(a[a.length-1],e,route));break;
      case 'UnaryExpression':if(a.length===2&&str(a[0])==='not'){const b=truth(evaluate(a[1],e,route));return b===undefined?empty():lit(!b);}break;
      case 'ArrayExpression':case 'TupleExpression':{
        const items=a.filter(x=>!['[',']','(',')',','].includes(x.name)).map(x=>evaluate(x,e,route));return {...join(...items),items};
      }
      case 'DictionaryExpression':{
        const f=new Map<string,Value>();for(let i=0;i+2<a.length;i++)if(a[i+1].name===':'){const k=key(evaluate(a[i],e,route));if(k!==undefined)f.set(k,evaluate(a[i+2],e,route));}
        return {...join(...f.values()),fields:f};
      }
      case 'MemberExpression':{
        const p=path(n,e),b=evaluate(a[0],e,route);
        if(/^(?:flask\.)?request\.(?:args|form|values|cookies|headers|json|files|data|path|query_string|url|full_path|view_args|get_json|get_data|GET|POST|body)\b/i.test(p)||/^sys\.argv\b/.test(p))return {...source(),path:p};
        if(a[1]?.name==='Subscript'){
          const sub=kids(a[1]).filter(x=>!['[',']'].includes(x.name)),idx=sub.length===1?evaluate(sub[0],e,route):empty(),k=key(idx);
          if(k!==undefined&&b.fields?.has(k))return b.fields.get(k)!;
          if(k!==undefined&&b.items){const i=Number(k);if(Number.isInteger(i)&&b.items.at(i))return b.items.at(i)!;}
          if(k!==undefined&&typeof b.literal==='string'&&Number.isInteger(Number(k)))return lit(b.literal.at(Number(k))??'');
          return {...join(b,idx),literal:undefined};
        }
        return {...b,path:p,literal:undefined};
      }
      case 'CallExpression':{
        if(a.length<2)return empty();
        const callee=a[0],p=path(callee,e),{pos:args,kw,nodes}=values(a[1],e,route);
        const base=callee.name==='MemberExpression'?kids(callee)[0]:undefined;
        const recv=base?evaluate(base,e,route):empty(), first=args[0]??empty(), second=args[1]??empty();
        const name=p.split('.').pop()??p;
        const all=join(recv,...args,...kw.values());
        if(p==='input'||/^(?:flask\.)?request\./.test(p)&&/(?:args|form|values|cookies|headers|json|files|data|GET|POST|body)/i.test(p))return source();
        if(/(?:^|\.)request_wrapper$/.test(p))return {...source(),kind:'request'};
        if(recv.kind==='request'&&/^get_/.test(name))return source();
        if(name==='get'&&recv.fields&&recv.kind!=='config'){const k=key(first);return k!==undefined?(recv.fields.get(k)??second):join(...recv.fields.values());}
        if(base?.name==='VariableName'&&recv.kind==='config'){
          const f=new Map(recv.fields??[]),k=[key(first),key(second)].join('\0');
          if(name==='set'&&args.length>=3){f.set(k,args[2]);e.set(str(base),{...recv,fields:f});return empty();}
          if(name==='get')return f.get(k)??empty();
        }
        if(base?.name==='VariableName'&&recv.items){
          const items=[...recv.items];
          if(name==='append'){items.push(first);e.set(str(base),{...join(...items),items});return empty();}
          if(name==='pop'){const i=typeof first.literal==='number'?first.literal:items.length-1;const v=items.splice(i,1)[0]??empty();e.set(str(base),{...join(...items),items});return v;}
        }
        if(/(?:^|\.)ConfigParser$/.test(p))return {mask:0,kind:'config',fields:new Map()};
        if(/(?:^|\.)(?:escape_for_html|escapeHtml|html_escape)$/.test(p)||/^(?:html|markupsafe|django\.utils\.html)\.escape$/.test(p))return {...first,mask:first.mask&~HTML,literal:undefined};
        if(/(?:^|\.)(?:escape_filter_chars|escape_filter_assertion)$/.test(p))return {...first,mask:first.mask&~LDAP};
        if(/^(?:int|float|bool|len)$/.test(p)){if(p==='len'&&typeof first.literal==='string')return lit(first.literal.length);return empty();}
        if(/(?:^|\.)(?:jsonify|render_template)$/.test(p))return empty();
        if(/(?:^|\.)make_response$/.test(p)){
          const body=first.items?.[0]??first;
          if(route&&(body.mask&HTML))report('PY-XSS',n.from);
          return empty();
        }
        if(/^(?:open|io\.open|codecs\.open|os\.open|os\.remove|os\.unlink|os\.rmdir|os\.mkdir|os\.makedirs|shutil\.(?:rmtree|copy|copyfile|move)|(?:flask\.)?send_file|(?:pathlib\.)?Path)$/.test(p)&&(first.mask&PATH))report('PY-PATH',n.from);
        if(/\.(?:execute|executemany|executescript)$/.test(p)&&(first.mask&SQL))report('PY-SQL',n.from);
        if(/^(?:os\.(?:system|popen)|commands\.getoutput)$/.test(p)&&(first.mask&CMD))report('PY-CMD',n.from);
        if(/^subprocess\.(?:Popen|run|call|check_output|check_call)$/.test(p)&&(first.mask&CMD)){
          const shell=kw.get('shell')?.literal===true;
          const array=first.items??[];
          if(shell||array.some((v,i)=>i<2&&typeof v.literal==='string'&&/^(?:sh|bash|cmd(?:\.exe)?|powershell|-c|\/c)$/.test(v.literal)))report('PY-CMD',n.from);
        }
        if(/^(?:exec|eval|builtins\.(?:exec|eval)|compile)$/.test(p)&&(first.mask&CODE))report('PY-CODE',n.from);
        if(/(?:^|\.)redirect$/.test(p)&&(first.mask&URL))report('PY-REDIRECT',n.from);
        if((/\.(?:XPath|xpath)$/.test(p)&&(first.mask&XPATH))||(/^elementpath\.(?:select|iter_select)$/.test(p)&&(second.mask&XPATH)))report('PY-XPATH',n.from);
        if(/\.search$/.test(p)&&(second.mask&LDAP)&&(recv.kind==='ldap'||/ldap/.test(p)))report('PY-LDAP',n.from);
        if(/ldap/i.test(p)&&/(?:connection|connect|Connection|initialize)$/.test(p))return {...all,kind:'ldap'};
        if(/\.set_cookie$/.test(p)){if(kw.get('secure')?.literal===false)report('PY-COOKIE',n.from);if(second.weak!==undefined)report('PY-RNG',second.weak);}
        if(/^random\.(?:random|randint|randrange|choice|choices|sample|shuffle|getrandbits|uniform|normalvariate|gauss|triangular|betavariate|expovariate|randbytes)$/.test(p))return {...empty(),weak:n.from};
        if(/^(?:hashlib\.(?:md5|sha1)|hashlib\.new)$/.test(p)&&(!p.endsWith('.new')||typeof first.literal==='string'&&/^(?:md5|sha1|sha-1)$/i.test(first.literal))&&kw.get('usedforsecurity')?.literal!==false)report('PY-HASH',n.from);
        if(/\.setFeature$/.test(p)&&base?.name==='VariableName'&&nodes[0]&&/feature_external_(?:ges|pes)/.test(str(nodes[0]))){
          const fields=new Map(recv.fields??[]);fields.set(str(nodes[0]),second);
          e.set(str(base),{...recv,kind:'xml-parser',fields});return empty();
        }
        if(/\.(?:parseString|parse|fromstring)$/.test(p)&&[first,second].some(v=>v.kind==='xml-parser'&&[...(v.fields?.values()??[])].some(f=>f.literal===true))&&(first.mask&CODE))report('PY-XXE',n.from);
        if(/(?:^|\.)XMLParser$/.test(p)&&kw.get('resolve_entities')?.literal===true)report('PY-XXE',n.from);
        if((/^(?:requests|httpx)\./.test(p)&&kw.get('verify')?.literal===false)||p==='ssl._create_unverified_context')report('PY-TLS',n.from);
        if(p==='tempfile.mktemp')report('PY-TEMP',n.from);
        if(/^(?:pickle|cPickle|dill|marshal)\.(?:load|loads)$/.test(p)&&(first.mask&CODE))report('PY-DESER',n.from);
        return {...all,literal:undefined};
      }
    }
    return join(...a.map(x=>evaluate(x,e,route)));
  }
  function run(n:SyntaxNode,e:Env,route:boolean):void{
    const a=kids(n);
    switch(n.name){
      case 'ImportStatement':{
        const s=str(n).replace(/\\\s*\n/g,' ').replace(/[()]/g,'').trim();
        const m=s.match(/^from\s+([\w.]+)\s+import\s+([\s\S]+)$/);
        const names=m?m[2]:s.replace(/^import\s+/,'');
        for(const spec of names.split(',')){
          const alias=spec.trim().match(/^([\w.]+)(?:\s+as\s+(\w+))?$/);
          if(!alias)continue;const name=alias[2]??alias[1].split('.')[0];
          e.set(name,{mask:0,path:m?m[1]+'.'+alias[1]:(alias[2]?alias[1]:name)});
        }return;
      }
      case 'DecoratedStatement':{
        const fn=a.find(x=>x.name==='FunctionDefinition');
        if(fn)run(fn,e,a.some(x=>x.name==='Decorator'&&/\b(?:route|get|post|put|delete|patch)\s*\(/.test(str(x))));
        else for(const c of a)run(c,e,route);return;
      }
      case 'FunctionDefinition':{
        const inner=clone(e),params=a.find(x=>x.name==='ParamList'),body=a.find(x=>x.name==='Body');
        if(params)for(const p of kids(params))if(p.name==='VariableName')inner.set(str(p),route?source():empty());
        if(body)run(body,inner,route);return;
      }
      case 'AssignStatement':case 'UpdateStatement':{
        const i=a.findIndex(x=>x.name==='AssignOp'||x.name==='UpdateOp');
        if(i>=1&&a[i+1]){let v=evaluate(a[i+1],e,route);if(n.name==='UpdateStatement')v=join(evaluate(a[0],e,route),v);
          setTarget(a[0],v,e,route);return;}
        break;
      }
      case 'IfStatement':{
        const branches:Env[]=[];let remaining=true;
        for(let i=0;i<a.length&&remaining;i++){
          if((a[i].name==='if'||a[i].name==='elif')&&a[i+1]&&a[i+2]?.name==='Body'){
            const t=truth(evaluate(a[i+1],e,route));
            if(t!==false){const b=clone(e);run(a[i+2],b,route);branches.push(b);}
            if(t===true)remaining=false;i+=2;
          }else if(a[i].name==='else'&&a[i+1]?.name==='Body'){const b=clone(e);run(a[i+1],b,route);branches.push(b);remaining=false;}
        }
        if(remaining)branches.push(clone(e));if(branches.length)merge(e,branches);return;
      }
      case 'ReturnStatement':{
        if(a[1]){const v=evaluate(a[1],e,route);if(route&&((v.items?.[0]??v).mask&HTML))report('PY-XSS',n.from);}return;
      }
      case 'ExpressionStatement': for(const c of a)evaluate(c,e,route);return;
      case 'ForStatement':case 'WhileStatement':{
        const b=clone(e);for(const c of a)if(c.name==='Body')run(c,b,route);merge(e,[e,b]);return;
      }
      case 'CallExpression':evaluate(n,e,route);return;
      default:for(const c of a)run(c,e,route);
    }
  }
  try{run(tree.topNode,new Map(),false);}catch(error){if(!(error instanceof RangeError))throw error;}
  return findings;
}
