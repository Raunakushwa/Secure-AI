import {readFileSync,writeFileSync} from 'fs';
import {analyzeDetailed} from '../services/staticAnalyzer';
import corpus from './corpus';
import holdout from './holdout';
const root=process.argv[2], mode=process.argv[3];
type Input={id:string;code:string;truth:boolean;cwe:string|null};
let rows:Input[]=[];
if(mode==='owasp'){
 rows=readFileSync(root+'/owasp/expectedresults-0.1.csv','utf8').trim().split(/\r?\n/).filter(l=>!l.startsWith('#')).map(l=>{
 const [id,,truth,cwe]=l.split(',');return {id,truth:truth==='true',cwe,code:readFileSync(root+'/owasp/testcode/'+id+'.py','utf8')};});
}else if(mode==='regression'){
 rows=[...corpus,...holdout].map((r,i)=>({id:i+'_'+r.label,code:r.code,truth:r.vuln,cwe:null}));
}else rows=JSON.parse(readFileSync(root+'/experiments/'+(mode==='fresh'?'pycode_fresh_inputs':'pycode_inputs')+'.json','utf8'));
const findings=(r:Input,context:boolean)=>analyzeDetailed(r.code,{pythonContext:context}).findings.map(f=>({ruleId:f.ruleId,cwe:f.cwe,line:f.line,evidence:f.snippet===r.code.split(/\r?\n/)[f.line-1]?.trim().slice(0,200),description:!!f.description,recommendation:!!f.recommendation}));
const out=rows.map(r=>({id:r.id,truth:r.truth,cwe:r.cwe,baseline:findings(r,false),revised:findings(r,true)}));
writeFileSync(root+'/experiments/context_'+mode+'.json',JSON.stringify(out));
