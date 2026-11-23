(function(root){
  const PHASE_STATUSES = ['planned','active','blocked','done'];
  const PROJECT_PRIORITIES = ['critical','high','normal','low'];
  const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const text = value => String(value ?? '').trim();
  const unique = values => [...new Set(values)];
  function normalizeDeliverable(item, index=0) {
    if (typeof item === 'string') return {id:`deliverable-${index+1}`,title:text(item),status:'todo'};
    if (!isRecord(item)) return null;
    return {...item,id:text(item.id)||`deliverable-${index+1}`,title:text(item.title),status:item.status==='done'?'done':'todo'};
  }
  function normalizePhase(phase,index=0) {
    const p=isRecord(phase)?phase:{};
    return {...p,id:text(p.id)||`phase-${index+1}`,title:text(p.title),status:PHASE_STATUSES.includes(p.status)?p.status:'planned',order:Number.isInteger(p.order)?p.order:index,dependencies:unique(Array.isArray(p.dependencies)?p.dependencies.map(text).filter(Boolean):[]),deliverables:(Array.isArray(p.deliverables)?p.deliverables:[]).map(normalizeDeliverable).filter(Boolean),startDate:text(p.startDate),endDate:text(p.endDate),blocker:text(p.blocker),risk:text(p.risk),decision:text(p.decision),scopeChange:text(p.scopeChange)};
  }
  function normalizeProject(project) {
    const p=isRecord(project)?project:{};
    return {...p,goal:text(p.goal),priority:PROJECT_PRIORITIES.includes(p.priority)?p.priority:'normal',blocker:text(p.blocker),risk:text(p.risk),decision:text(p.decision),scopeChange:text(p.scopeChange),phases:(Array.isArray(p.phases)?p.phases:[]).map(normalizePhase).sort((a,b)=>a.order-b.order)};
  }
  function validateProject(project) {
    const p=normalizeProject(project),errors=[];
    if(!text(p.id)||!text(p.name))errors.push('project id and name are required');
    const ids=p.phases.map(x=>x.id);if(new Set(ids).size!==ids.length)errors.push('phase ids must be unique');
    const byId=new Map(p.phases.map(x=>[x.id,x]));
    for(const phase of p.phases){
      if(!phase.title)errors.push(`phase ${phase.id} requires a title`);
      if(phase.dependencies.includes(phase.id))errors.push(`phase ${phase.id} cannot depend on itself`);
      for(const dep of phase.dependencies)if(!byId.has(dep))errors.push(`phase ${phase.id} has missing dependency ${dep}`);
      const dids=phase.deliverables.map(d=>d.id);if(new Set(dids).size!==dids.length)errors.push(`phase ${phase.id} has duplicate deliverable ids`);
      for(const d of phase.deliverables)if(!d.title)errors.push(`phase ${phase.id} has an empty deliverable`);
    }
    const visiting=new Set(),visited=new Set();
    function visit(id){if(visiting.has(id))return true;if(visited.has(id))return false;visiting.add(id);for(const dep of byId.get(id)?.dependencies||[])if(visit(dep))return true;visiting.delete(id);visited.add(id);return false;}
    for(const id of ids)if(visit(id)){errors.push('phase dependencies contain a cycle');break;}
    return {valid:errors.length===0,errors,project:p};
  }
  function calculateProgress(project){const deliverables=normalizeProject(project).phases.flatMap(p=>p.deliverables);if(!deliverables.length)return {value:null,completed:0,total:0,label:'خروجی ثبت نشده'};const completed=deliverables.filter(d=>d.status==='done').length;return {value:Math.round(completed/deliverables.length*100),completed,total:deliverables.length,label:`${completed} از ${deliverables.length} خروجی`};}
  function addPhase(project,{id,title,dependencies=[]}){const p=normalizeProject(project),clean=text(title);if(!clean)throw new Error('عنوان فاز الزامی است');const phase=normalizePhase({id:id||`phase-${Date.now().toString(36)}`,title:clean,status:'planned',order:p.phases.length,dependencies,deliverables:[]},p.phases.length);const next={...p,phases:[...p.phases,phase]},result=validateProject(next);if(!result.valid)throw new Error(result.errors.join('; '));return result.project;}
  function addDeliverable(project,phaseId,{id,title}){const p=normalizeProject(project),clean=text(title);if(!clean)throw new Error('عنوان خروجی الزامی است');const phase=p.phases.find(x=>x.id===phaseId);if(!phase)throw new Error('فاز پیدا نشد');phase.deliverables.push({id:id||`deliverable-${Date.now().toString(36)}`,title:clean,status:'todo'});const result=validateProject(p);if(!result.valid)throw new Error(result.errors.join('; '));return result.project;}
  function setPhaseStatus(project,phaseId,status){if(!PHASE_STATUSES.includes(status))throw new Error('وضعیت فاز نامعتبر است');const p=normalizeProject(project),phase=p.phases.find(x=>x.id===phaseId);if(!phase)throw new Error('فاز پیدا نشد');if(status==='active'||status==='done'){const unmet=phase.dependencies.filter(id=>p.phases.find(x=>x.id===id)?.status!=='done');if(unmet.length)throw new Error('ابتدا فازهای وابسته را تکمیل کن');}if(status==='done'&&phase.deliverables.some(x=>x.status!=='done'))throw new Error('تا تکمیل همه خروجی‌های این فاز، امکان بستن آن وجود ندارد');phase.status=status;return p;}
  function setDeliverableStatus(project,phaseId,deliverableId,status){const p=normalizeProject(project),phase=p.phases.find(x=>x.id===phaseId);if(!phase)throw new Error('فاز پیدا نشد');const item=phase.deliverables.find(x=>x.id===deliverableId);if(!item)throw new Error('خروجی پیدا نشد');item.status=status==='done'?'done':'todo';if(phase.status==='done'&&item.status!=='done')phase.status='active';return p;}
  function setDependencies(project,phaseId,dependencies){const p=normalizeProject(project),phase=p.phases.find(x=>x.id===phaseId);if(!phase)throw new Error('فاز پیدا نشد');phase.dependencies=unique(dependencies.filter(id=>id!==phaseId));const result=validateProject(p);if(!result.valid)throw new Error(result.errors.join('; '));return result.project;}
  const api={PHASE_STATUSES,PROJECT_PRIORITIES,normalizeProject,normalizePhase,validateProject,calculateProgress,addPhase,addDeliverable,setPhaseStatus,setDeliverableStatus,setDependencies};
  if(typeof module==='object'&&module.exports)module.exports=api;root.K18ProjectEngine=api;
})(typeof globalThis!=='undefined'?globalThis:this);
