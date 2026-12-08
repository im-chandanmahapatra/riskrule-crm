import { fail } from "../../validation.mjs";
import { ticketVisible } from "../../tickets.mjs";
import { validatePreferences } from './preferences.mjs';
const routes={Employee:["Dashboard","Support & Customers","My Work","Team","Ask AI","Settings"],HR:["Dashboard","Employees","Lead Management","Work & Requests","Team","Ask AI","Settings"],Owner:["Overview","People","Business Analytics","Team & Complaints","Settings"],Manager:["Overview","Support & Customers","Team Workload","Team","Settings"]};
const schema=(name,description,properties={},required=[])=>({type:"function",function:{name,description,parameters:{type:"object",properties,required,additionalProperties:false}}});
export const toolDefinitions=[
 schema("get_my_tasks","Read your assigned tasks"),
 schema("get_task_progress","Current assigned task counts, not historical productivity"),
 schema("search_knowledge_base","Search approved company documents",{query:{type:"string",maxLength:500}},["query"]),
 schema("list_knowledge_topics","List available approved knowledge-base titles, without inventing policy"),
 schema("suggest_companion_name","Propose your own companion name; the user must click to apply",{name:{type:"string",maxLength:40}},["name"]),
 schema("get_ticket","Read an authorized support ticket",{id:{type:"string",maxLength:100}},["id"]),
 schema("get_pending_requests","Read your own request statuses"),
 schema("navigate_to_page","Suggest an authorized CRM page",{page:{type:"string",maxLength:60}},["page"]),
 schema("get_hr_summary","HR/Owner only: active employee and request counts"),
 schema("get_business_summary","Owner only: current support queue counts")
];
export async function actor(q,id){const [me]=await q("SELECT id,name,role,team,active FROM staff WHERE id=?",id);if(!me?.active)fail("Please sign in.",401);await q.setActor?.(me);return me;}
export async function searchKnowledge(q,me,query){
 const audience=me.role==="Owner"?["all_staff","hr_owner","owner"]:me.role==="HR"?["all_staff","hr_owner"]:["all_staff"];
 const rows=await q("SELECT id,title,summary,body,audience,version,updated_at FROM kb_articles WHERE publication_status='approved' AND audience IN ("+audience.map(()=>"?").join(",")+") ORDER BY updated_at DESC LIMIT 500",...audience);
 const stop=new Set(['the','and','for','what','which','how','our','can','you','your','with','from','this','that','are','about','please','information','available','mere','kya','hain','aaj']);
 const tokens=(String(query).normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]).filter(t=>t.length>2&&!stop.has(t));
 return rows.map(r=>({r,score:tokens.reduce((s,t)=>s+(r.title.toLowerCase().includes(t)?4:0)+(r.body.toLowerCase().includes(t)?1:0),0)})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score).slice(0,3).map(({r})=>({id:r.id,title:r.title,excerpt:r.body.slice(0,1800),version:r.version,updatedAt:r.updatedAt}));
}
export async function executeTool(q,me,name,args={}){
 const def=toolDefinitions.find(t=>t.function.name===name);if(!def)fail("Tool unavailable.",403);
 if(!args||typeof args!=="object"||Array.isArray(args)||Object.keys(args).some(k=>!Object.hasOwn(def.function.parameters.properties,k)))fail("Invalid tool arguments.");
 for(const k of def.function.parameters.required)if(typeof args[k]!=="string"||!args[k].trim()||args[k].length>def.function.parameters.properties[k].maxLength)fail("Invalid tool arguments.");
 let result;
 switch(name){
 case "get_my_tasks":result=await q("SELECT id,title,due,status FROM tasks WHERE assignee_id=? ORDER BY due,id LIMIT 50",me.id);break;
 case "get_task_progress":result=await q("SELECT status,COUNT(*) AS count FROM tasks WHERE assignee_id=? GROUP BY status",me.id);result={counts:result,allowedStatuses:['Open','In progress','Done'],definition:"Current task status; Done means completed. There is no Closed task status. Completion dates are not available."};break;
 case "search_knowledge_base":result=await searchKnowledge(q,me,args.query);break;
 case "list_knowledge_topics":{
  const audience=me.role==='Owner'?['all_staff','hr_owner','owner']:me.role==='HR'?['all_staff','hr_owner']:['all_staff'];
  result=await q("SELECT id,title,category FROM kb_articles WHERE publication_status='approved' AND audience IN ("+audience.map(()=>'?').join(',')+") ORDER BY title LIMIT 30",...audience);break;
 }
 case "suggest_companion_name":result={...validatePreferences({name:args.name}),requiresClick:true};break;
 case "get_ticket":{
  const number=args.id.trim().match(/^(?:RR-T-)?(\d{1,9})$/i);
  const [t]=number?await q("SELECT * FROM support_tickets WHERE ticket_number=?",Number(number[1])):await q("SELECT * FROM support_tickets WHERE id=?",args.id);
  const users=await q("SELECT id,team FROM staff");
  if(!t||!ticketVisible(me,t,users))fail("Ticket unavailable.",404);
  result={id:t.id,code:'RR-T-'+String(t.ticketNumber).padStart(4,'0'),customerCode:t.customerCode||null,subject:t.subject,status:t.status,priority:t.priority,description:(t.description||'').slice(0,2000),updatedAt:t.updatedAt};break;
 }
 case "get_pending_requests":result=await q("SELECT id,kind,status,created_at FROM employee_requests WHERE employee_id=? ORDER BY created_at DESC LIMIT 30",me.id);break;
 case "navigate_to_page":if(!routes[me.role]?.includes(args.page))fail("Page unavailable.",403);result={page:args.page,requiresClick:true};break;
 case "get_hr_summary":if(!["HR","Owner"].includes(me.role))fail("Tool unavailable.",403);result={employees:(await q("SELECT COUNT(*) AS count FROM staff WHERE active=1"))[0].count,requests:await q("SELECT status,COUNT(*) AS count FROM employee_requests GROUP BY status")};break;
 case "get_business_summary":if(me.role!=="Owner")fail("Tool unavailable.",403);result={tickets:await q("SELECT status,COUNT(*) AS count FROM support_tickets GROUP BY status"),definition:"Current support queue, not customer satisfaction."};break;
 }
 return {asOf:new Date().toISOString(),result};
}
export function allowedTools(me){return toolDefinitions.filter(t=>t.function.name!=="get_hr_summary"||["HR","Owner"].includes(me.role)).filter(t=>t.function.name!=="get_business_summary"||me.role==="Owner");}

