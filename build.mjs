import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
const ollama=process.env.OLLAMA_BASE||'http://172.17.0.1:11434'
const model=process.env.OLLAMA_MODEL||'qwen3:4b-instruct'
const directory=process.env.WORKFLOW_DIR||'workflows'
const uuid=k=>createHash('sha256').update(k).digest('hex').slice(0,32).replace(/(.{8})(.{4})(.{4})(.{4})/,'$1-$2-$3-$4-')
const kernel=['dashboard/network.mjs','dashboard/config.mjs','src/core.mjs'].map(p=>readFileSync(p,'utf8').replace(/^import .*$/gm,'').replace(/^export /gm,'')).join('\n')
const observer=kernel.slice(0,kernel.indexOf('function log('))+kernel.slice(kernel.indexOf('const options='),kernel.indexOf('function heuristic('))+kernel.slice(kernel.indexOf('function available('),kernel.indexOf('function idle('))+kernel.slice(kernel.indexOf('function nearby('),kernel.indexOf('function stage('))
function workflow(id,name){
  return {id,name:'LifeNet · '+name,active:false,nodes:[],connections:{},settings:{executionOrder:'v1',saveDataSuccessExecution:'none',saveDataErrorExecution:'all',callerPolicy:'workflowsFromSameOwner'},pinData:{},tags:[]}
}
function node(w,name,type,version,parameters,x,y){
  const n={id:uuid(w.name+name),name,type:(type.startsWith('@')?'':'n8n-nodes-base.')+type,typeVersion:version,position:[x,y],parameters}
  w.nodes.push(n);return n
}
const code=(w,name,jsCode,x,y)=>node(w,name,'code',2,{jsCode},x,y)
function connect(w,from,to,index=0,type='main'){
  const group=(w.connections[from]??={})[type]??=[]
  while(group.length<=index)group.push([])
  group[index].push({node:to,type,index:0})
}
function save(w,file){
  const dest=directory+'/'+file+'.json'
  mkdirSync(dest.slice(0,dest.lastIndexOf('/')),{recursive:true})
  writeFileSync(dest,JSON.stringify(w,null,2)+'\n')
}
const roles=[
  ['hospital','Hospital','Protect local deadlines and outstanding obligations. Select how to manage reserve sharing and refill urgency. Even on quiet shifts anticipate deficits.'],
  ['bank','Blood Bank','Maximize feasible on-time patient completions. Set aside stock for forecast pressure while proactively releasing surplus for replenishment.'],
  ['bot','Delivery Bot','Balance private reward, empty distance and rest cost. Use local pickup estimates and nearby coverage to choose your bid and idle staging policy. Never abandon a contract.']
]
function roleWorkflow([role,name,objective],native,i){
  const w=workflow('LifeNetRole0000'+i,name+' Agent'+(native?'':' · constrained'))
  node(w,'Private observation','executeWorkflowTrigger',1.1,{inputSource:'passthrough'},0,0)
  const system='You control one autonomous '+name+' in a fictional logistics simulation. '+objective+' Choose one exact key from choices. Return only JSON with fields choice and reason. Use one short sentence based on your observation. No markdown or extra fields.'
  const output=native?name+' policy':'Ollama · '+name
  if(native){
    node(w,output,'@n8n/n8n-nodes-langchain.agent',2.2,{promptType:'define',text:'={{ JSON.stringify($json) }}',options:{systemMessage:system,maxIterations:3}},260,0)
    node(w,'Ollama Chat Model','@n8n/n8n-nodes-langchain.lmChatOllama',1,{model,options:{temperature:0}},230,230)
    node(w,'Calculator','@n8n/n8n-nodes-langchain.toolCalculator',1,{},450,230)
    connect(w,'Ollama Chat Model',output,0,'ai_languageModel');connect(w,'Calculator',output,0,'ai_tool')
  }else{
    const req={model,stream:false,think:false,options:{temperature:0,num_ctx:4096,num_predict:120},messages:[{role:'system',content:system}],format:{type:'object',properties:{choice:{type:'string',enum:role==='hospital'?['BALANCED','PROTECT','SHARE']:role==='bank'?['BALANCED','BUFFER','RELEASE']:['BALANCED','ECONOMY','COVER']},reason:{type:'string'}},required:['choice','reason'],additionalProperties:false}}
    code(w,'Prepare constrained prompt','const body='+JSON.stringify(req)+';\nbody.messages.push({role:"user",content:JSON.stringify($json)}); return [{json:body}]',200,0)
    node(w,output,'httpRequest',4.2,{method:'POST',url:ollama+'/api/chat',sendBody:true,specifyBody:'json',jsonBody:'={{ JSON.stringify($json) }}',options:{timeout:90000}},450,0)
    connect(w,'Prepare constrained prompt',output)
  }
  connect(w,'Private observation',native?output:'Prepare constrained prompt')
  code(w,'Verify choice and bind identity',`const o=$('Private observation').first().json;
const raw=$json.message?.content ?? $json.output;
const a=typeof raw==='string'?JSON.parse(raw.trim().replace(/^\x60\x60\x60(?:json)?|\x60\x60\x60$/gi,'')):raw;
if(o.role!==${JSON.stringify(role)} || typeof a?.choice!=='string' || !Object.hasOwn(o.choices,a.choice) || typeof a.reason!=='string'|| !a.reason.trim())throw Error('Rejected invalid decision from '+o.agent_id);
return [{json:{agent_id:o.agent_id,tick:o.tick,choice:a.choice,reason:a.reason.trim().slice(0,200)}}];`,740,0)
  connect(w,output,'Verify choice and bind identity')
  return w
}
for(const native of [false,true]){
  const dir=native?'native/':'portable/'
  const children=roles.map((r,i)=>roleWorkflow(r,native,i+1))
  const w=workflow(native?'LifeNetNative001':'LifeNetEngine001',native?'Dispatcher · linked AI Agents':'Dispatcher · portable')
  const hook=node(w,'Advance network','webhook',2,{httpMethod:'POST',path:'lifenet/advance',responseMode:'lastNode',responseData:'firstEntryJson',options:{}},0,300)
  hook.webhookId=uuid(w.name+'hook')
  code(w,'Build private observation',observer+`
const {world,command}=$input.first().json.body;
if(command.action!=='advance'||!Number.isInteger(command.count)||command.count<1||command.count>60)throw Error('Invalid advance');
return [{json:review(world) || {role:'execute'}}];`,235,300)
  node(w,'Route by role','switch',3.2,{mode:'expression',numberOutputs:4,output:"={{ ['hospital','bank','bot','execute'].indexOf($json.role) }}"},475,280)
  connect(w,'Advance network','Build private observation');connect(w,'Build private observation','Route by role')
  for(const [i,child] of children.entries()){
    if(native)save(child,dir+'0'+(i+1)+'-'+roles[i][1].replace(' ','-'))
    const name=roles[i][1]+' Agent'
    const params=native?{source:'database',workflowId:{__rl:true,mode:'id',value:child.id}}:{source:'parameter',workflowJson:JSON.stringify(child)}
    node(w,name,'executeWorkflow',1.3,{...params,mode:'once',options:{waitForSubWorkflow:true}},780,i*200)
    connect(w,'Route by role',name,i);connect(w,name,'Validate and advance')
  }
  code(w,'Retain standing policies',"return [{json:{role:'execute'}}]",780,600)
  connect(w,'Route by role','Retain standing policies',3);connect(w,'Retain standing policies','Validate and advance')
  code(w,'Validate and advance',kernel+`
const data=JSON.parse(JSON.stringify($('Advance network').first().json.body));
const reply=$input.first().json;
return [{json:run({world:data.world,command:data.command,model:true,proposal:reply.role==='execute'?null:reply})}];`,1100,300)
  node(w,'How to run','stickyNote',1,{width:630,height:175,content:'## LifeNet · '+(native?'Linked agents':'Self-contained')+'\n'+(native?'Select your 3 imported sub-workflows in the matching nodes. Set Ollama credentials in each child.':'Each branch embeds a full sub-workflow using Ollama HTTP. No credentials or child imports needed.')+'\n\n'+(native?'Publish children first, then this dispatcher.':'Publish this dispatcher only.')+' Start the dashboard service in n8n mode.\nV2 reviews are staggered. Every simulated minute still runs all event policies.'},0,-80)
  save(w,dir+'00-Dispatcher')
}
