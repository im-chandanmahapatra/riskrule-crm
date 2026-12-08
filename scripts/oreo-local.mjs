import { run } from '../server.mjs';

// Explicit isolated demo: never inherit a production database or messaging configuration.
await run({
  NODE_ENV:'development',PORT:process.env.OREO_LOCAL_PORT||'4318',
  OREO_ENABLED:'1',OREO_3D_ENABLED:'1',OREO_DEV_PREVIEW:'1',OREO_VOICE_ENABLED:'0',
  OREO_AI_ENABLED:process.env.OREO_AI_ENABLED||'1',
  GROQ_API_KEY:process.env.GROQ_API_KEY,GROQ_MODEL:process.env.GROQ_MODEL||'openai/gpt-oss-20b',
  OREO_DAILY_REQUEST_LIMIT:process.env.OREO_DAILY_REQUEST_LIMIT||'60',
  OREO_DAILY_BUDGET_USD:process.env.OREO_DAILY_BUDGET_USD||'5',
  OREO_MONTHLY_BUDGET_USD:process.env.OREO_MONTHLY_BUDGET_USD||'50'
},['node','server.mjs','--demo']);
