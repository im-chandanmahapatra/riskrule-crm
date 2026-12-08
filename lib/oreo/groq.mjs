const endpoint="https://api.groq.com/openai/v1/chat/completions";
export async function converse({env,messages,tools,execute,onDelta=()=>{},signal,fetchImpl=fetch,initialTool}){
 if(!env.GROQ_API_KEY)throw Object.assign(Error("Groq is not configured. Configure GROQ_API_KEY on the server."),{status:503});
 const model=env.GROQ_MODEL||"openai/gpt-oss-20b";
 if(model!=="openai/gpt-oss-20b")throw Object.assign(Error("This model has not been validated against the companion budget and tool contract."),{status:503});
 const controller=new AbortController();
 const abort=()=>controller.abort();signal?.addEventListener("abort",abort,{once:true});
 const timer=setTimeout(abort,30000);timer.unref?.();
 let inputTokens=0,outputTokens=0,body="",calls=0;
 try{
 for(let round=0;round<4;round++){
  if(signal?.aborted)throw Error("Cancelled.");
  if(Buffer.byteLength(JSON.stringify(messages))>24000)throw Object.assign(Error("Conversation context is too large."),{status:413});
  let response;
  for(let attempt=0;attempt<3;attempt++){
   response=await fetchImpl(endpoint,{method:"POST",headers:{"Authorization":"Bearer "+env.GROQ_API_KEY,"Content-Type":"application/json"},signal:controller.signal,body:JSON.stringify({model,messages,tools:round<3&&tools?.length?tools:undefined,tool_choice:round===0&&initialTool?{type:'function',function:{name:initialTool}}:round<3&&tools?.length?"auto":undefined,stream:true,stream_options:{include_usage:true},max_completion_tokens:700,reasoning_effort:"low"})});
   if(response.ok)break;
   const retrySeconds=Number(response.headers.get('retry-after'));
   if(response.status===429&&Number.isFinite(retrySeconds)&&retrySeconds>10){await response.body?.cancel();throw Object.assign(Error(`Groq usage limit reached. Try again in about ${Math.ceil(retrySeconds/60)} minute(s).`),{status:503,retryAfterSeconds:retrySeconds});}
   if(![429,502,503].includes(response.status)||attempt===2)throw Object.assign(Error(response.status===429?"AI is busy. Try again shortly.":[401,403].includes(response.status)?"AI authentication failed. Ask the administrator to check the server credential.":"AI service unavailable."),{status:503});
   await response.body?.cancel();
   await new Promise((resolve,reject)=>{const t=setTimeout(resolve,Math.min(10000,Math.max(300,Number(response.headers.get("retry-after")||.3)*1000)+attempt*200));controller.signal.addEventListener("abort",()=>{clearTimeout(t);reject(Error("Cancelled."));},{once:true});});
  }
  const parsed=await readGroqStream(response,onDelta);
  const {roundText,toolCalls}=parsed;inputTokens+=parsed.inputTokens;outputTokens+=parsed.outputTokens;
  body+=roundText;
  if(!toolCalls.length)return {body,inputTokens,outputTokens,engine:"groq",model};
  messages.push({role:"assistant",content:roundText||null,tool_calls:toolCalls});
  for(const call of toolCalls){
   if(!call||++calls>5)throw Error("Tool limit reached.");
   const args=JSON.parse(call.function.arguments);
   const result=await execute(call.function.name,args);
   messages.push({role:"tool",tool_call_id:call.id,content:JSON.stringify(result)});
  }
 }
 throw Error("Tool limit reached.");
 }finally{clearTimeout(timer);signal?.removeEventListener("abort",abort);}
}


// Stream validation is independently testable without credentials or provider calls.
export async function readGroqStream(response,onDelta=()=>{}){
  let pending="",roundText="",toolCalls=[],finished=false,finishReason=null,roundUsage=null;
  const decoder=new TextDecoder();
  for await(const chunk of response.body){
   pending+=decoder.decode(chunk,{stream:true});
   if(pending.length>100000)throw Error("Invalid provider stream.");
   let end;
   while((end=pending.indexOf("\n"))>=0){
    const line=pending.slice(0,end).trim();pending=pending.slice(end+1);
    if(line==="data: [DONE]"){finished=true;continue;}
    if(!line.startsWith("data:"))continue;
    const data=JSON.parse(line.slice(5));
    const usage=data.usage||data.x_groq?.usage;
    if(usage)roundUsage=usage;
    if(data.choices?.[0]?.finish_reason)finishReason=data.choices[0].finish_reason;
    const delta=data.choices?.[0]?.delta;
    if(delta?.content){roundText+=delta.content;if(roundText.length>16000)throw Error("Response too long.");onDelta(delta.content);}
    for(const t of delta?.tool_calls||[]){
     if(!Number.isInteger(t.index)||t.index<0||t.index>4)throw Error("Invalid tool response.");
     const target=toolCalls[t.index]??={id:"",type:"function",function:{name:"",arguments:""}};
     if(t.id)target.id=t.id;
     if(t.function?.name)target.function.name+=t.function.name;
     if(t.function?.arguments)target.function.arguments+=t.function.arguments;
     if(target.function.arguments.length>4000)throw Error("Tool arguments too large.");
    }
   }
  }
  if(!finished||!['stop','tool_calls'].includes(finishReason))throw Error("Provider response was incomplete.");
  if(!Number.isSafeInteger(roundUsage?.prompt_tokens)||roundUsage.prompt_tokens<0||!Number.isSafeInteger(roundUsage?.completion_tokens)||roundUsage.completion_tokens<0)throw Error("Provider usage was unavailable.");
  return {roundText,toolCalls,inputTokens:roundUsage.prompt_tokens,outputTokens:roundUsage.completion_tokens};

}
