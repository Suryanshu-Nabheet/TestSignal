import { db, createWorkspace, createProject } from '../src/db.js';
const store=db();
const result=store.transaction(()=>{
 const workspace=createWorkspace(store,'TestSignal sample workspace');
 const project=createProject(store,workspace.id,'sample-checkout');
 const insertRun=store.prepare('INSERT INTO runs(project_id,branch,commit_sha,ci_run_id) VALUES(?,?,?,?)');
 const insertCase=store.prepare('INSERT INTO test_cases(run_id,name,classname,outcome,duration,message) VALUES(?,?,?,?,?,?)');
 const runs=[
  {id:'seed-1',cases:[['stable','passed',100],['intermittent','passed',200],['slow-path','passed',1000]]},
  {id:'seed-2',cases:[['stable','passed',110],['intermittent','failed',210],['slow-path','passed',1100]]},
  {id:'seed-3',cases:[['stable','passed',90],['intermittent','passed',180],['slow-path','passed',950]]},
  {id:'seed-4',cases:[['stable','passed',105],['intermittent','failed',240],['slow-path','passed',1050]]},
  {id:'seed-5',cases:[['stable','passed',95],['intermittent','passed',220],['slow-path','passed',2300]]},
 ] as const;
 for(const [index,run] of runs.entries()) {const id=Number(insertRun.run(project.id,'main',`sample-${index+1}`,run.id).lastInsertRowid);for(const [name,outcome,duration] of run.cases)insertCase.run(id,name,'sample.checkout',outcome,duration,outcome==='failed'?'Intermittent fixture failure':null)}
 return {workspaceId:workspace.id,workspaceToken:workspace.token,projectToken:project.token};
})();
console.log(JSON.stringify(result));store.close();
