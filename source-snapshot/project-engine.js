(function(root){
  const PHASE_STATUSES=['planned','active','blocked','done'];
  const PROJECT_PRIORITIES=['critical','high','normal','low'];
  const isRecord=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
  const text=value=>String(value??'').trim();
  const unique=values=>[...new Set(values)];
  const validDate=value=>{if(!value)return true;const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(value);if(!m)return false;const d=new Date(Number(m[1]),Number(m[2])-1,Number(m[3]),12);return d.getFullYear()===Number(m[1])&&d.getMonth()===Number(m[2])-1&&d.getDate()===Number(m[3]);};
  function normalizeDeliverable(item,index){
    if(typeof item==='string')return{id:'deliverable-'+(index+1),title:text(item),acceptanceCriteria:'',status:'todo'};
    if(!isRecord(item))return null;
    return{...item,id:text(item.id)||'deliverable-'+(index+1),title:text(item.title),acceptanceCriteria:text(item.acceptanceCriteria),status:item.status==='done'?'done':'todo'};
  }
  function normalizePhase(phase,index){
    const p=isRecord(phase)?phase:{};
    return{...p,id:text(p.id)||'phase-'+(index+1),title:text(p.title),status:PHASE_STATUSES.includes(p.status)?p.status:'planned',order:Number.isInteger(p.order)?p.order:index,dependencies:unique(Array.isArray(p.dependencies)?p.dependencies.map(text).filter(Boolean):[]),deliverables:(Array.isArray(p.deliverables)?p.deliverables:[]).map(normalizeDeliverable).filter(Boolean),startDate:text(p.startDate),endDate:text(p.endDate),blocker:text(p.blocker),risk:text(p.risk),decision:text(p.decision),scopeChange:text(p.scopeChange)};
  }
  function normalizeProject(project){
    const p=isRecord(project)?project:{};
    return{...p,goal:text(p.goal),priority:PROJECT_PRIORITIES.includes(p.priority)?p.priority:'normal',blocker:text(p.blocker),risk:text(p.risk),decision:text(p.decision),scopeChange:text(p.scopeChange),phases:(Array.isArray(p.phases)?p.phases:[]).map(normalizePhase).sort((a,b)=>a.order-b.order)};
  }
  function validateProject(project){
    const p=normalizeProject(project),errors=[];
    if(!text(p.id)||!text(p.name))errors.push('project id and name are required');
    const ids=p.phases.map(x=>x.id);if(new Set(ids).size!==ids.length)errors.push('phase ids must be unique');
    const byId=new Map(p.phases.map(x=>[x.id,x]));
    for(const phase of p.phases){
      if(!phase.title)errors.push('phase '+phase.id+' requires a title');
      if(phase.startDate&&!validDate(phase.startDate))errors.push('phase '+phase.id+' has invalid start date');
      if(phase.endDate&&!validDate(phase.endDate))errors.push('phase '+phase.id+' has invalid end date');
      if(phase.startDate&&phase.endDate&&phase.endDate<phase.startDate)errors.push('phase '+phase.id+' ends before it starts');
      if(phase.dependencies.includes(phase.id))errors.push('phase '+phase.id+' cannot depend on itself');
      for(const dep of phase.dependencies)if(!byId.has(dep))errors.push('phase '+phase.id+' has missing dependency '+dep);
      const dids=phase.deliverables.map(d=>d.id);if(new Set(dids).size!==dids.length)errors.push('phase '+phase.id+' has duplicate deliverable ids');
      for(const d of phase.deliverables)if(!d.title)errors.push('phase '+phase.id+' has an empty deliverable');
    }
    const visiting=new Set(),visited=new Set();
    function visit(id){if(visiting.has(id))return true;if(visited.has(id))return false;visiting.add(id);for(const dep of byId.get(id)?.dependencies||[])if(visit(dep))return true;visiting.delete(id);visited.add(id);return false;}
    for(const id of ids)if(visit(id)){errors.push('phase dependencies contain a cycle');break;}
    return{valid:errors.length===0,errors,project:p};
  }
  function calculateProgress(project){
    const deliverables=normalizeProject(project).phases.flatMap(p=>p.deliverables);
    if(!deliverables.length)return{value:null,completed:0,total:0,label:'خروجی ثبت نشده'};
    const completed=deliverables.filter(d=>d.status==='done').length;
    return{value:Math.round(completed/deliverables.length*100),completed,total:deliverables.length,label:completed+' از '+deliverables.length+' خروجی'};
  }
  function getBottlenecks(project,today){
    const p=normalizeProject(project),byId=new Map(p.phases.map(x=>[x.id,x]));
    const day=today||new Date().toISOString().slice(0,10);
    return p.phases.flatMap(phase=>{
      const unmet=phase.dependencies.filter(id=>byId.get(id)?.status!=='done');
      if(phase.status==='blocked')return[{phaseId:phase.id,type:'blocked',message:phase.blocker||'فاز مسدود است'}];
      if(unmet.length)return[{phaseId:phase.id,type:'dependency',message:'در انتظار تکمیل فاز وابسته'}];
      if(phase.endDate&&phase.endDate<day&&phase.status!=='done')return[{phaseId:phase.id,type:'overdue',message:'موعد فاز گذشته و هنوز تکمیل نشده'}];
      return[];
    });
  }
  function addPhase(project,input){
    const p=normalizeProject(project),x=input||{},clean=text(x.title);if(!clean)throw new Error('عنوان فاز الزامی است');
    const phase=normalizePhase({...x,id:x.id||'phase-'+Date.now().toString(36),title:clean,status:'planned',order:p.phases.length,dependencies:x.dependencies||[],deliverables:[]},p.phases.length);
    const result=validateProject({...p,phases:p.phases.concat(phase)});if(!result.valid)throw new Error(result.errors.join('; '));return result.project;
  }
  function addDeliverable(project,phaseId,input){
    const p=normalizeProject(project),x=input||{},clean=text(x.title),criteria=text(x.acceptanceCriteria);
    if(!clean)throw new Error('عنوان خروجی الزامی است');if(!criteria)throw new Error('معیار پذیرش خروجی الزامی است');
    const phase=p.phases.find(x=>x.id===phaseId);if(!phase)throw new Error('فاز پیدا نشد');
    phase.deliverables.push({id:x.id||'deliverable-'+Date.now().toString(36),title:clean,acceptanceCriteria:criteria,status:'todo'});
    const result=validateProject(p);if(!result.valid)throw new Error(result.errors.join('; '));return result.project;
  }
  function setDeliverableAcceptanceCriteria(project,phaseId,deliverableId,criteria){
    const p=normalizeProject(project),phase=p.phases.find(x=>x.id===phaseId);if(!phase)throw new Error('فاز پیدا نشد');
    const item=phase.deliverables.find(x=>x.id===deliverableId);if(!item)throw new Error('خروجی پیدا نشد');
    if(!text(criteria))throw new Error('معیار پذیرش الزامی است');item.acceptanceCriteria=text(criteria);return p;
  }
  function setPhaseStatus(project,phaseId,status){
    if(!PHASE_STATUSES.includes(status))throw new Error('وضعیت فاز نامعتبر است');
    const p=normalizeProject(project),phase=p.phases.find(x=>x.id===phaseId);if(!phase)throw new Error('فاز پیدا نشد');
    if(status==='active'||status==='done'){const unmet=phase.dependencies.filter(id=>p.phases.find(x=>x.id===id)?.status!=='done');if(unmet.length)throw new Error('ابتدا فازهای وابسته را تکمیل کن');}
    if(status!=='done'&&phase.status==='done'&&p.phases.some(item=>item.status==='done'&&item.dependencies.includes(phaseId)))throw new Error('ابتدا فازهای وابسته را بازگشایی کن');
    if(status==='done'&&!phase.deliverables.length)throw new Error('برای بستن فاز، ابتدا خروجی قابل تحویل تعریف کن');
    if(status==='done'&&phase.deliverables.some(x=>x.status!=='done'||!x.acceptanceCriteria))throw new Error('تا تکمیل خروجی‌ها و ثبت معیار پذیرش آن‌ها، امکان بستن فاز وجود ندارد');
    phase.status=status;return p;
  }
  function setDeliverableStatus(project,phaseId,deliverableId,status){
    const p=normalizeProject(project),phase=p.phases.find(x=>x.id===phaseId);if(!phase)throw new Error('فاز پیدا نشد');
    const item=phase.deliverables.find(x=>x.id===deliverableId);if(!item)throw new Error('خروجی پیدا نشد');
    if(status==='done'&&!item.acceptanceCriteria)throw new Error('قبل از تکمیل، معیار پذیرش خروجی را ثبت کن');
    item.status=status==='done'?'done':'todo';if(phase.status==='done'&&item.status!=='done')phase.status='active';return p;
  }
  function setDependencies(project,phaseId,dependencies){
    const p=normalizeProject(project),phase=p.phases.find(x=>x.id===phaseId);if(!phase)throw new Error('فاز پیدا نشد');
    const nextDependencies=unique(dependencies.filter(id=>id!==phaseId));
    if((phase.status==='active'||phase.status==='done')&&nextDependencies.some(id=>p.phases.find(item=>item.id===id)?.status!=='done'))throw new Error('فاز فعال یا تکمیل‌شده نمی‌تواند به فاز ناتمام وابسته شود');
    phase.dependencies=nextDependencies;const result=validateProject(p);if(!result.valid)throw new Error(result.errors.join('; '));return result.project;
  }
  const api={PHASE_STATUSES,PROJECT_PRIORITIES,normalizeProject,normalizePhase,validateProject,calculateProgress,getBottlenecks,addPhase,addDeliverable,setDeliverableAcceptanceCriteria,setPhaseStatus,setDeliverableStatus,setDependencies};
  if(typeof module==='object'&&module.exports)module.exports=api;root.K18ProjectEngine=api;
})(/** @type {any} */ (typeof globalThis!=='undefined'?globalThis:this));
