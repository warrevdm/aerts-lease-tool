import {createTilroy} from './tilroy-ui.js';
import {creditState} from './credit.js';
import {icon as I} from './icons.js';
import {createDesk} from './desk.js';
import {saveBudget,defaultOwner} from './budget.js';
import {seed} from './demo.js';
import {partners,staff,stages,outcomes,types,dateNow,days,months,diff,terminal,deadline,live,eligible,canMail,titleOf,findCustomer,createCase,uniqueContract,confirmOrder,delivery,validatePeriod,queue,calendar,message,contractTiming,
  expiringContracts,expiringBudgets,budgetSoon,budgetOverview,budgetAction,serviceResponses,updateService,recordService,reconcilePeriod} from './engine.js';

const $=s=>document.querySelector(s), drawer=$('#drawer'), pop=$('#popup');
const h=value=>String(value??'').replace(/[<>&"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
const sqlite=document.documentElement.dataset.store==='sqlite', storeKey='aerts.pilot.v1';
let config={configured:false,reason:'De online demonstratie werkt met fictieve gegevens. Configureer de verbinding op de lokale Node-server.'};
let data, version=0, busy=false, today=dateNow(), actor='Warre', route='today', filter='', partner='', query='', team='', currentId='', currentPeriod='', currentTab='sales', currentTask='', tasks=[], timer;
const fmt=(s,opt={day:'numeric',month:'short',year:'numeric'})=>s?new Date(s+'T12:00:00Z').toLocaleDateString('nl-BE',opt):'Onbekend';
const euros=v=>v==null?'Onbekend':v.toLocaleString('nl-BE',{style:'currency',currency:'EUR',minimumFractionDigits:Number.isInteger(v)?0:2});
const cap=s=>s[0].toUpperCase()+s.slice(1);
const user=d=>findCustomer(data,d);
const dossier=id=>data.cases.find(d=>d.id===id);
const phase=d=>d.terminated?'Stopgezet':d.end&&d.end<today?'Afgelopen':d.stage==='active'?'Actief':stages[d.stage];
const initials=n=>n.split(/\s+/).filter((_,i,a)=>!i||i===a.length-1).map(a=>a[0]).join('').toUpperCase();
const avatar=n=>`<span class="avatar tone${n.charCodeAt(0)%5}">${h(initials(n))}</span>`;
const tag=(s,type='')=>`<span class="tag ${type}">${h(s)}</span>`;
const button=(s,act,value='',ico='',cls='soft')=>`<button class="${cls}" type="button" data-action="${act}" data-v="${h(value)}" aria-label="${h(s)}">${ico?I(ico):''}<span>${h(s)}</span></button>`;
const tiny=(s,a,v,ic)=>button(s,a,v,ic,'tiny');
const empty=(title='Geen resultaten',s='Probeer een andere filter.')=>`<div class="empty">${I('Inbox',28)}<b>${h(title)}</b><span>${h(s)}</span></div>`;
const selectOpts=(list,val)=>Object.entries(Array.isArray(list)?Object.fromEntries(list.map(v=>[v,v])):list).map(([v,n])=>`<option value="${h(v)}"${val===v?' selected':''}>${h(n)}</option>`).join('');
const sel=(key,label,options,val='')=>`<label class="picker"><span class="sr">${label}</span><select data-select="${key}" aria-label="${label}">${selectOpts(options,val)}</select>${I('ChevronDown',16)}</label>`;
const eq=(s,v)=>String(s).toLowerCase().includes(v.toLowerCase().trim());
const match=d=>eq([user(d).name,user(d).email,d.customerId,d.id,d.contractNo,d.frame,d.company,d.partner,titleOf(d),...d.offers.map(x=>x.number)].join(' '),query)&&(!partner||d.partner===partner);
const when=date=>date===today?'Vandaag':date===days(today,-1)?'Gisteren':date.slice(0,4)!==today.slice(0,4)?fmt(date):fmt(date,{day:'numeric',month:'short'});
const itemsNow=()=>data.cases.filter(d=>live(d,today));
const allPeriods=()=>data.cases.filter(d=>d.stage==='active'&&!d.terminated).flatMap(d=>d.periods.map(p=>({p,d})));
const balance=p=>p.type==='bedrag'?euros(p.balance):types[p.type];
const money=items=>euros(budgetOverview(items).available);
const listButton=(d,tab='sales')=>`data-action="case" data-v="${h(d.id)}" data-tab="${tab}"`;
const person=d=>`<div class="person">${avatar(user(d).name)}<div><b>${h(user(d).name)}</b><small>${h(titleOf(d))}</small></div></div>`;
const tabs=(values,key,v)=>`<div class="tabs">${Object.entries(values).map(([id,label])=>button(label,key,id,'',v===id?'selected':'')).join('')}</div>`;
function toast(text,fail=false){
  clearTimeout(timer);
  $('#notice').textContent=text;
  $('#notice').className=fail?'visible fail':'visible';
  timer=setTimeout(()=>$('#notice').className='',4000);
}
async function load(){
  if(sqlite){
    const status=await fetch('/api/tilroy/status',{cache:'no-store'});
    if(!status.ok)throw Error('Kan de Tilroy-instellingen niet lezen.');
    config=await status.json();
  }
  const state=sqlite?await (await fetch('/api/state',{cache:'no-store'})).json():JSON.parse(localStorage.getItem(storeKey)||'null');
  data=state?.data||(config.configured?{schema:1,customers:[],cases:[]}:seed(today));
  version=state?.version||0;
  if(!state?.data)await persist(data);
  today=data.testDate||dateNow();
  const savedActor=localStorage.getItem('aerts.actor');
  if(staff.includes(savedActor))actor=savedActor;
  if(location.hash==='#tilroy'||(!location.hash&&config.configured&&!data.cases.length))route='tilroy';
  else if(location.hash==='#budgetopvolging'||(!location.hash&&localStorage.getItem('aerts.home')==='desk'))route='desk';
  render();
}
async function persist(next){
  let newVersion=version+1;
  if(sqlite){
    const res=await fetch('/api/state',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({version,data:next})});
    const result=await res.json();
    if(!res.ok)throw Error(result.error||'Kon wijzigingen niet opslaan.');
    newVersion=result.version;
  } else {
    const old=JSON.parse(localStorage.getItem(storeKey)||'null');
    if((old?.version||0)!==version)throw Error('Ander tabblad gewijzigd. Herlaad de pagina.');
    localStorage.setItem(storeKey,JSON.stringify({data:next,version:newVersion}));
  }
  version=newVersion; data=next;today=data.testDate||dateNow();
}
const nav={
  today:['Vandaag','LayoutDashboard'],tasks:['Taken','ListChecks'],desk:['Budgetopvolging','Banknote'],tilroy:['Tilroy-klanten','Contact'],dossiers:['Dossiers','UsersRound'],
  contracts:['Contracten','FileText'],service:['Onderhoud','Wrench'],companies:['Werkgevers','Building2'],reports:['Rapportage','ChartNoAxesCombined']
};
function render(){
  tasks=queue(data,today);
  const links=Object.entries(nav).map(([key,[label,ic]],i)=>`${[0,4,8].includes(i)?`<p class="navcap">${i===0?'Werkruimte':i===4?'Leasing':'Inzicht'}</p>`:''}<button type="button" data-action="go" data-v="${key}" class="navitem ${route===key?'on':''}">${I(ic,20)}${label}${key==='tasks'?`<strong>${tasks.length}</strong>`:''}</button>`).join('');
  $('#side').innerHTML=`<button data-action="go" data-v="today" class="brand"><img src="./logo.svg" alt="Aerts Action Bike"></button><nav>${links}</nav><div class="sidebarFoot">
    <button class="pilot" data-action="settings">${I('SlidersHorizontal')}<span>Pilotinstellingen<small>${sqlite?'Lokale SQLite-database':'Opslag in je browser'}</small></span></button>
    <button class="account" data-action="settings">${avatar(actor)}<span>${actor}<small>Aerts Action Bike</small></span>${I('ChevronDown',16)}</button></div>`;
  $('#head').innerHTML=`${tiny('Menu','menu','','Menu')}<div class="quick">${I('Search',19)}<input id="quick" type="search" placeholder="Zoek klant, fiets of contract…" aria-label="Zoeken" autocomplete="off"><kbd>Ctrl K</kbd></div><div class="headActions">
    ${button(data.testDate?fmt(today):'Testdatum','settings','','CalendarDays','dateButton')}
    <button class="bell" data-action="go" data-v="tasks" aria-label="Meldingen">${I('Bell',21)}${tasks.length?'<i></i>':''}</button>
    ${button('Nieuw dossier','new','','Plus','primary')}</div><div id="results" hidden></div>`;
  renderMain();
}
function renderMain(){
  $('#main').classList.toggle('budget-main',route==='desk');
  const extra=route==='desk'?button('Budgetrapport','desk-report','','ChartNoAxesCombined')+button('Instellingen','settings','','Settings2'):'';
  $('#main').innerHTML=`<div class="titlebar"><div><h1>${nav[route][0]}</h1><p>${cap(fmt(today,{weekday:'long',day:'numeric',month:'long',year:'numeric'}))}${data.testDate?' · Testdatum':''}</p></div><div class="row">${extra}${route==='service'?button('Budgetopvolging','go','desk','Banknote','primary')+button('Weekoverzicht','weekly','','CalendarDays'):''}${route==='today'?button('Pilot · Testgegevens','settings','','','pilotbadge'):button('Exporteer CSV','export','','Download','soft')}</div></div><div id="screen"></div>`;
  paint();
}
function go(next,selection='',q='',periodKey=''){
  if(next==='desk')desk.openView(selection||'due',periodKey);
  if(next==='tilroy')tilroy.setPage(0);
  const fragment=next==='tilroy'?'#tilroy':next==='desk'?'#budgetopvolging':next==='today'?'#vandaag':'';
  if(['desk','tilroy'].includes(next)||['desk','tilroy'].includes(route)||location.hash==='#vandaag')history.replaceState(null,'',location.pathname+location.search+fragment);
  route=next;filter=selection;team='';partner='';query=q;drawer.close();pop.close();document.body.classList.remove('menu');
  render();window.scrollTo(0,0);
}
function agenda(){
  const followUps=tasks.filter(t=>t.code==='alarm');
  const first=followUps.find(t=>diff(today,t.d.end)===28)||followUps[0]||tasks[0];
  const d=first?.d, renewal=first?.tab==='renew';
  const monthsList=calendar(data,today),max=Math.max(2,...monthsList.map(m=>m.items.length)),total=monthsList.reduce((n,m)=>n+m.items.length,0);
  return `<div class="feature"><section class="spot${renewal?' renewal':''}">
    <img alt="" src="./bike.svg">
    <div><div class="flag">${I(renewal?'CalendarClock':'ListChecks',17)} ${renewal?h(contractTiming(d.end,today)):d?'Volgende taak':'Alles bijgewerkt'}</div>
    <h2>${d?h(user(d).name):'Alles opgevolgd'}</h2>
    <p>${d?h(titleOf(d))+'<br>'+h(renewal?'Contracteinde op '+fmt(d.end):first.name):'Je hebt geen open taken.'}</p>
    ${renewal?`<p class="spot-action"><b>${h(first.owner)}</b> · ${h(first.name)}</p>`:''}
    ${d?button(renewal?'Hernieuwing bekijken':'Taak bekijken','task',first.key,'','lime'):button('Bekijk dossiers','go','dossiers','','lime')}</div>
  </section><section class="panel forecast"><div class="between"><b>Aflopende contracten</b>${I('CalendarClock',19)}</div>
  <div class="sum"><strong>${total}</strong> <span>in de komende 6 maanden</span></div>
  <div class="bars">${monthsList.map(({start,items})=>`<button data-action="month" data-v="${start.slice(0,7)}" aria-label="${fmt(start,{month:'long',year:'numeric'})}, ${items.length} contracten"><span>${items.length}</span><i style="height:${Math.max(3,items.length/max*55)}%"></i><small>${fmt(start,{month:'short'}).replace('.','')}</small></button>`).join('')}</div></section></div>`;
}
const stats=rows=>`<div class="stats">${rows.map(([t,v])=>`<section><span>${h(t)}</span><b>${h(v)}</b></section>`).join('')}</div>`;
const table=(heads,rows)=>rows.length?`<div class="scroll"><table><thead><tr>${heads.map(t=>`<th>${t}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`:empty();
const tr=(a,vs)=>`<tr ${a} tabindex="0">${vs.map(v=>`<td>${v}</td>`).join('')}<td>${I('ChevronRight',17)}</td></tr>`;
function toolbar(title,html=''){return `<div class="toolbar"><h2>${title}</h2><div class="controls">${html}</div></div>`}
function searchbox(placeholder){
  return `<label class="find">${I('Search',16)}<input type="search" id="filterText" aria-label="Filter" placeholder="${placeholder}" value="${h(query)}"></label>`;
}
function taskPanel(compact){
  const shown=tasks.filter(t=>(!team||t.team===team)&&(!filter||filter===t.owner)&&match(t.d));
  const rows=shown.slice(0,compact?6:undefined).map(t=>tr(`data-action="task" data-v="${h(t.key)}"`,[
    person(t.d),`<span class="taskname">${t.tab==='renew'?I('CalendarClock',17):''}${h(t.name)}</span>${t.tab==='renew'?`<small>${h(contractTiming(t.d.end,today))} · ${fmt(t.d.end)}</small>`:''}${['receipt','credit'].includes(t.code)?`<small>${euros(creditState(t.p)[t.code==='credit'?'toBook':'inTransit'])} · ${h(t.u.id)}</small>`:t.p&&eligible(t.d,t.p,today)?`<small>${h(balance(t.p))} · Uiterste actie ${fmt(deadline(t.p))}</small>`:''}`,
    tag(t.team,t.team==='Aftersales'?'aqua':'violet'),h(t.owner),
    `<span class="${t.when<today?'late':'now'}">${when(t.when)}</span>`]));
  return `<section class="panel">${toolbar(`${compact?'Open taken':'Takenlijst'} <span class="number">${shown.length}</span>`,
    (!compact?sel('filter','Eigenaar',{'':'Alle medewerkers',...Object.fromEntries(staff.map(s=>[s,s]))},filter):'')+
    tabs({'':'Alles',Verkoop:'Verkoop',Aftersales:'Aftersales'},'team',team))}
    ${rows.length?table(['Klant & fiets','Actie','Team','Eigenaar','Taak sinds',''],rows):empty('Geen open taken','Alle taken in deze selectie zijn afgewerkt.')}
    ${compact&&shown.length>6?`<div class="foot">${button('Alle taken bekijken','alltasks','','','link')}</div>`:''}</section>`;
}
function expiryCards(){
  const contracts=expiringContracts(data,today), periods=expiringBudgets(data,today);
  const {available,count,unknown}=budgetOverview(periods);
  const urgent=contracts.filter(d=>diff(today,d.end)<=28).length;
  return `<div class="expiry-cards">
    <button class="expiry-card sales-card" data-action="soon" data-v="contracts">
      <span class="expiry-label">${I('FileText',18)}Verkoop</span>
      <span class="expiry-title">Contracten binnen 3 maanden</span>
      <span class="expiry-value"><strong>${contracts.length}</strong> ${contracts.length===1?'contract loopt af':'contracten lopen af'}</span>
      <span class="expiry-detail">${urgent} ${urgent===1?'contract eindigt':'contracten eindigen'} binnen 28 dagen</span>
      <span class="expiry-link">Contracten bekijken</span>
    </button>
    <button class="expiry-card service-card" data-action="soon" data-v="service">
      <span class="expiry-label">${I('Wrench',18)}Aftersales</span>
      <span class="expiry-title">Onderhoud binnen 3 maanden</span>
      <span class="expiry-value"><strong>${euros(available)}</strong> nog beschikbaar</span>
      <span class="expiry-detail">${periods.length} ${periods.length===1?'periode vervalt':'periodes vervallen'} · ${count} met saldo${unknown?' · '+unknown+' onbekend':''}</span>
      <span class="expiry-link">Budgetten opvolgen</span>
    </button>
  </div>`;
}
const rangeLabel=()=>fmt(today)+' t.e.m. '+fmt(months(today,3));
const remaining=date=>date===today?'Vandaag':diff(today,date)===1?'Morgen':diff(today,date)+' dagen';
const partnerFilter=()=>sel('partner','Leasepartner',{'':'Alle partners',...Object.fromEntries(partners.map(s=>[s,s]))},partner);
function casePanel(){
  const c=route==='contracts',soon=c&&['soon','28'].includes(filter);
  const horizon=filter==='28'?days(today,28):months(today,3);
  const choices=c?{'':'Alle contracten',soon:'Binnen 3 maanden','28':'Einde binnen 28 dagen','180':'Binnen 180 dagen',past:'Afgelopen',active:'Actief'}:{'':'Alle fases',...stages};
  if(c&&filter.includes('-'))choices[filter]=fmt(filter+'-01',{month:'long',year:'numeric'});
  const items=soon?expiringContracts(data,today).filter(d=>d.end<=horizon&&match(d)):data.cases.filter(d=>match(d)&&(c?d.stage==='active'&&(!filter||(filter==='past'?d.end&&d.end<today:live(d,today)&&(filter==='active'||(filter.includes('-')?d.end.startsWith(filter):diff(today,d.end)<=Number(filter))))):(!filter||filter===d.stage)));
  if(c)items.sort((a,b)=>(a.end<today)-(b.end<today)||a.end.localeCompare(b.end));
  const salesAction=d=>{
    const t=tasks.find(t=>t.d===d&&t.tab==='renew');
    return h(terminal(d)?outcomes[d.renewal]:t?.name||'Geen open verkooptaak')+'<small>'+h(t?.owner||d.seller)+'</small>';
  };
  const options=sel('filter',c?'Termijn':'Fase',choices,filter)+partnerFilter();
  const header=soon?`<div class="range-info sales-card"><b>${I('FileText')} Verkoop · Contracten binnen ${filter==='28'?'28 dagen':'3 maanden'}</b><span>Contracteinde van ${fmt(today)} t.e.m. ${fmt(horizon)}</span></div>`:'';
  return header+`<section class="panel ${soon?'renew-list':''}">${toolbar((soon?'Hernieuwing ':'Overzicht ')+tag(items.length),searchbox('Zoeken.')+options)}
    ${table(['Klant & fiets','Leasepartner',c?'Contractnr.':'Interesse',c?'Contracteinde':'Verkoper',c?'Resterend':'Fase',...(soon?['Opvolging']:[]),''],items.map(d=>tr(listButton(d,c?'renew':'sales'),[
      person(d),h(d.partner),c?h(d.contractNo||'Ontbreekt'):tag(d.heat,d.heat==='Heet'?'orange':''),
      c?fmt(d.end):h(d.seller),c?(!live(d,today)?tag(phase(d)):tag(remaining(d.end),diff(today,d.end)<=28?'orange':'mint')):tag(phase(d),d.stage==='active'?'mint':d.stage==='confirmed'?'violet':''),
      ...(soon?[salesAction(d)]:[])
    ])))}</section>`;
}
function deadlineLabel(p){
  const limit=deadline(p);
  return limit===p.end?'Budget vervalt':limit===p.submitBy?'Uiterste indiening':'Uiterste factuurdatum';
}
function serviceOwner(d,p){
  return tasks.find(t=>t.d===d&&t.p===p&&t.code!=='bill')?.owner||p.owner||defaultOwner(data);
}
function budgetRow({d,p}){
  const limit=deadline(p), action=budgetAction(d,p,today), valid=eligible(d,p,today);
  const positive=valid&&p.type==='bedrag'&&p.balance>0;
  const upcoming=p.appointment||p.followUp;
  const note=valid&&d.end<today?'Na contracteinde':d.contractNo||d.id;
  return tr(`data-action="period" data-v="${h(d.id)}" data-period="${h(p.id)}"`,[
    person(d),`${h(d.partner)}<small>${h(note)}</small>`,
    `<b class="${positive?'available':''}">${h(balance(p))}</b><small>${!valid?'Niet beschikbaar':p.checked?'Controle '+fmt(p.checked,{day:'numeric',month:'short'}):'Nog te controleren'}</small>`,
    `<b class="${valid&&diff(today,limit)<=28?'late':''}">${fmt(limit)}</b><small>${deadlineLabel(p)}${valid?' · '+remaining(limit):''}</small>`,
    `${tag(action,positive&&budgetSoon(d,p,today)&&!p.appointment&&p.response!=='declined'?'orange':valid?'mint':'')}<small>${h(serviceOwner(d,p))}${valid&&upcoming?' · '+fmt(upcoming):''}</small>`
  ]);
}
function servicePanel(){
  const list=allPeriods().sort((a,b)=>deadline(a.p).localeCompare(deadline(b.p)));
  const valid=list.filter(({d,p})=>eligible(d,p,today));
  const soon=filter==='soon'||filter==='positive';
  const base=(soon?expiringBudgets(data,today):list).filter(({d,p})=>{
    if(!match(d))return false;
    const ok=eligible(d,p,today);
    if(filter==='after')return d.end&&d.end<today&&ok;
    if(filter==='check')return !['closed','transferred'].includes(p.status)&&(!ok||(p.type==='bedrag'&&p.balance==null));
    if(filter==='valid')return ok;
    if(filter==='other')return !ok;
    return true;
  });
  const selected=filter==='positive'?base.filter(({p})=>p.type==='bedrag'&&p.balance>0):base;
  const totals=budgetOverview(base);
  const header=soon?`<div class="range-info service-card"><b>${I('Wrench')} Aftersales · Onderhoud binnen 3 maanden</b><span>Uiterste actie van ${rangeLabel()}</span></div>
    <div class="budget-total"><div><strong>${euros(totals.available)}</strong> nog beschikbaar <small>${totals.count} met saldo · ${totals.unknown} met onbekend saldo</small></div>
    ${tabs({soon:'Alle periodes ('+base.length+')',positive:'Met saldo ('+totals.count+')'},'choose',filter)}</div>`:
    stats([['Beschikbaar saldo',money(valid)],['Binnen 3 maanden',money(expiringBudgets(data,today))],['Periodes na contract',valid.filter(({d})=>d.end<today).length],['Goedgekeurd verbruik',euros(list.reduce((n,{p})=>n+(p.approved||0),0))]]);
  return header+`<section class="panel budget-list">${toolbar('Budgetperiodes '+tag(selected.length),searchbox('Zoeken.')+sel('filter','Selectie',{'':'Alle periodes',valid:'Geldig',soon:'Binnen 3 maanden',positive:'Met saldo binnen 3 maanden',after:'Na contracteinde',check:'Te controleren',other:'Overige'},filter)+partnerFilter())}
    ${table(['Klant & fiets','Partner','Restsaldo / dekking','Uiterste actie','Actie aftersales',''],selected.map(budgetRow))}
    <p class="hint">De vroegste datum voor het budget, de factuur of de indiening telt. Het totaal omvat enkel bekende restsaldi uit de laatste portaalcontrole. Afspraken reserveren geen budget.</p></section>`;
}
function companies(){
  const names=[...new Set(data.cases.map(d=>d.company).filter(Boolean))].sort();
  return `<section class="panel">${toolbar('Werkgevers',searchbox('Zoek werkgever…'))}${table(['Werkgever','Klanten','Actieve contracten','Binnen 12 maanden','Open aanvragen',''],names.filter(n=>eq(n,query)).map(n=>{
    const ds=data.cases.filter(d=>d.company===n),active=ds.filter(d=>live(d,today));
    return tr(`data-action="company" data-v="${h(n)}"`,[`<b>${h(n)}</b>`,new Set(ds.map(d=>d.customerId)).size,active.length,active.filter(d=>months(d.end,-12)<=today).length,ds.filter(d=>['lead','offer','confirmed'].includes(d.stage)).length]);
  }))}</section>`;
}
function reports(){
  const ds=data.cases.filter(d=>d.created<=today), sold=ds.filter(d=>d.stage==='active'&&d.start<=today);
  const open=ds.filter(d=>['lead','offer','confirmed'].includes(d.stage));
  const conv=list=>{const a=list.filter(d=>d.offers.length);return a.length?Math.round(a.filter(d=>sold.includes(d)).length/a.length*100)+'%':'–'};
  const by=filter||'seller';
  return stats([['Actieve contracten',itemsNow().length],['Open verkoopkansen',open.length],['Afgeleverd',sold.length],['Offerte naar aflevering',conv(ds)]])+
    `<section class="panel">${toolbar('Verkoop en opvolging',tabs({seller:'Verkoper',partner:'Leasepartner'},'choose',by))}
    ${table([by==='seller'?'Verkoper':'Leasepartner','Open','Afgeleverd','Conversie','Hernieuwd',''],[...new Set(ds.map(d=>d[by]))].map(n=>{
      const list=ds.filter(d=>d[by]===n),delivered=list.filter(d=>sold.includes(d));
      return tr(`data-action="group" data-v="${h(n)}"`,[h(n),list.filter(d=>open.includes(d)).length,delivered.length,conv(list),delivered.filter(d=>d.previousId).length])
    }))}<p class="hint">Conversie telt per dossier met offerte. Een verkoop telt bij fysieke ontvangst. Omzet is niet beschikbaar zonder Tilroy-koppeling.</p></section>
    <h2 class="spaced">Contracten die aflopen</h2>${stats([30,60,90,180].map(n=>['Binnen '+n+' dagen',itemsNow().filter(d=>diff(today,d.end)<=n).length]))}`;
}
function paint(){
  $('#screen').innerHTML=route==='tilroy'?tilroy.render({data,config,query,filter}):route==='desk'?desk.render({data,today,actor}):route==='today'?expiryCards()+agenda()+taskPanel(true):route==='tasks'?taskPanel(false):route==='service'?servicePanel():route==='companies'?companies():route==='reports'?reports():casePanel();
}

// Dossierzijpaneel en formulieren
const inpt=(label,name,val='',type='text',extra='')=>`<label class="field">${label}<input type="${type}" name="${name}" value="${h(val)}" ${type==='date'?'min="1900-01-01" max="2200-12-31"':type==='number'?'step="0.01" min="0"':'maxlength="120"'} ${extra}></label>`;
const choose=(label,name,opts,v='')=>`<label class="field">${label}<span class="picker"><select name="${name}">${selectOpts(opts,v)}</select>${I('ChevronDown',16)}</span></label>`;
const check=(label,name,v=false,required=false)=>`<label class="check"><input type="checkbox" name="${name}" ${v?'checked':''} ${required?'required':''}>${label}</label>`;
const grid=(...fields)=>`<div class="grid">${fields.join('')}</div>`;
const form=(action,body,save='Opslaan',id='')=>`<form data-form="${action}" data-id="${h(id)}">${body}<div class="error" role="alert"></div><button class="primary" type="submit">${I('Check',17)}${save}</button></form>`;
const facts=(pairs)=>`<dl>${pairs.map(([label,value])=>`<div><dt>${h(label)}</dt><dd>${h(value||'—')}</dd></div>`).join('')}</dl>`;
const summary=(title,body)=>`<section class="group"><h3>${title}</h3>${body}</section>`;
const expl=s=>`<p class="sub">${h(s)}</p>`;
const getTask=()=>tasks.find(t=>t.key===currentTask);
function modal(title,content){
  pop.innerHTML=`<div class="dialogtitle"><h2>${h(title)}</h2>${tiny('Sluiten','close','','X')}</div><div class="inside">${content}</div>`;
  if(!pop.open)pop.showModal();pop.scrollTop=0;
}
function showCase(id,tab='sales',task='',period=''){
  currentPeriod=period||tasks.find(t=>t.key===task)?.p?.id||'';
  currentId=id;currentTab=tab;currentTask=task;
  pop.close();
  const d=dossier(id),u=user(d),t=getTask();
  const opened=d.stage==='active';
  const sections=opened?{sales:'Dossier',service:'Onderhoud',renew:'Hernieuwing',log:'Historiek'}:{sales:'Dossier',log:'Historiek'};
  const taskBox=t&&!(tab==='renew'&&t.tab==='renew')?`<section class="focus"><b>${I('ListChecks',19)} ${h(t.name)}</b><span>${h(t.owner)} · Taak sinds ${fmt(t.when)}</span>${button('Taak beheren','manage',t.key,'','link')}</section>`:'';
  drawer.innerHTML=`<div class="dialogtitle"><span>${h(d.id)} &nbsp; / &nbsp; ${h(phase(d))}</span>${tiny('Sluiten','close','','X')}</div>
    <div class="identity">${avatar(u.name)}<div><h2>${h(u.name)}</h2><p>${h(titleOf(d))} · ${h(d.partner)}</p></div>${tiny('Klant bewerken','editUser','','Pencil')}</div>
    ${tabs(sections,'tab',tab)}<div class="inside">${taskBox}${tab==='sales'?sales(d,u):tab==='renew'?renew(d,u):tab==='service'?service(d):historyView(d)}</div>`;
  if(!drawer.open)drawer.showModal();drawer.scrollTop=0;
}
function sales(d,u){
  const closed=d.stage==='lost'||d.terminated, delivered=d.stage==='active';
  const offers=d.offers.map((o,i)=>`<div class="line"><b>${h(o.number)}</b><span>${fmt(o.sent)}</span>${tag(i<d.offers.length-1?'Vervangen':'Actueel','mint')}</div>`).reverse().join('');
  const other=data.cases.filter(a=>a.customerId===u.id&&a.id!==d.id);
  let progress='';
  if(delivered){
    progress=summary('Contract',facts([['Contractnummer',d.contractNo||'Nog aan te vullen'],['Framenummer',d.frame],['Ontvangen',fmt(d.start)],['Contracteinde',fmt(d.end)],['Afgeleverd door',d.deliveryBy],['Verkoper',d.seller]])+
      (d.terminated?tag('Stopgezet','orange'):`<div class="row">${button('Contract wijzigen','contract','','Pencil')}${button('Tevredenheidsmail','mail','survey','Mail')}</div>`)+
      expl(d.survey?'Tevredenheidsmail geregistreerd op '+fmt(d.survey):'Tevredenheidsmail gepland op '+fmt(days(d.start,7)))) ;
  }else if(!closed){
    if(d.stage==='confirmed')progress=summary('Klaar voor aflevering',expl('De klant en de leasepartner gaven hun akkoord. De verkoop telt zodra de klant de fiets ontvangt.')+button('Aflevering registreren','deliver','','Bike','primary'));
    else progress=summary('Offerte en akkoord',offers+
      `<div class="row">${button(d.offers.length?'Nieuwe versie':'Offerte toevoegen','offer','','Plus','primary')}${d.offers.length?button('Opvolgmail','mail','offer','Mail'):''}</div>`+
      (d.offers.length?form('approve',check('Akkoord van de leasepartner','partner',d.approval.partner)+check('Akkoord van de klant','client',d.approval.client),'Akkoorden bewaren'):''));
    progress+=`<div class="row">${button('Aanvraag wijzigen','editLead','','Pencil')}${button('Verloren melden','lose','','','link')}</div>`;
  }else progress=summary('Dossier afgesloten',expl(d.reason||'Geen verkoop.'));
  return (delivered?serviceNotice(d):'')+progress+summary('Klantgegevens',facts([['Tilroy-ID',u.id],['Werkgever bij aanvraag',d.company],['E-mailadres',u.email],['Telefoon',u.phone],['Verkoper',d.seller],['Interesse',d.heat],['Nieuwe lease per mail',u.marketing?'Toegestaan':'Geblokkeerd'],['Service per mail',u.service?'Toegestaan':'Geblokkeerd']])+
    button('Klantenfiche en tegoed','tl-profile',u.id,'Contact')+button('Extra fiets voor deze klant','new',u.id,'Plus'))+(other.length?summary('Andere dossiers van deze klant',other.map(x=>`<button class="line" ${listButton(x)}>${h(titleOf(x))} ${tag(phase(x))}${I('ChevronRight')}</button>`).join('')):'')+
    (offers&&d.stage!=='offer'?summary('Tilroy-offertes',offers):'');
}
function renew(d,u){
  if(!d.end||d.terminated)return summary('Contract controleren',expl(d.terminated?'Dit contract is stopgezet.':'Vul de einddatum aan om de opvolging te starten.')+button('Naar dossier','tab','sales'));
  const followUpStart=days(d.end,-28), salesTask=tasks.find(t=>t.d===d&&t.tab==='renew');
  const next=data.cases.find(x=>x.previousId===d.id&&x.stage!=='lost');
  const finished=terminal(d), active=salesTask?.code==='alarm';
  const title=finished?outcomes[d.renewal]:salesTask?.name||'Geen open verkooptaak';
  const msg=finished?(next?'Volg de nieuwe aanvraag op in '+next.id+'.':'De commerciële opvolging stopt hier. Onderhoud blijft apart opgevolgd.'):
    !salesTask?(today<months(d.end,-3)?'Het eerste voorstel is voorzien vanaf '+fmt(months(d.end,-3))+'.':
      d.announced&&!d.responded&&today<days(d.announced,7)&&today<followUpStart?'Bij uitblijven van een reactie volgt een taak op '+fmt([days(d.announced,7),followUpStart].sort()[0])+'.':'Bekijk de historiek voor de laatste opvolging.'):
    d.renewalVisit?(d.renewalVisit<today?'Noteer wat jullie op '+fmt(d.renewalVisit)+' hebben afgesproken.':'Bereid het gesprek van '+fmt(d.renewalVisit)+' voor. Bekijk de fietskeuze en de offerte.'):
    d.renewal==='interested'?'Maak een vervolgdossier om samen een fiets te kiezen en een offerte voor te bereiden.':
    d.renewal==='appointment'?'Spreek met de klant een datum af en vul die hieronder in.':
    d.renewal==='contact'?'Neem contact op zoals de klant vroeg en noteer de uitkomst hieronder.':
    !canMail(u,'renew')?'Controleer in Tilroy hoe je de klant mag bereiken. Er is geen bevestigd e-mailadres of geen toestemming voor een verkoopmail.':
    today>=d.end?'Bekijk of de klant wil hernieuwen. Noteer de keuze en maak bij interesse een vervolgdossier.':
    (d.announced?'De klant heeft nog niet gereageerd. ':'')+'Vraag of de klant opnieuw wil leasen en noteer de reactie hieronder.';
  return `<section class="signal ${active?'alert':''}"><b>${I('CalendarClock')} ${h(contractTiming(d.end,today))}</b><h2>${fmt(d.end)}</h2>
    <h3>${h(title)}</h3>${expl(msg)}
    ${salesTask?`<div class="renew-owner"><span>Verkoop · ${h(salesTask.owner)} · Taak sinds ${fmt(salesTask.when)}</span>${button('Taak beheren','manage',salesTask.key,'','link')}</div>`:''}
  </section>`+
  facts([['Eerste voorstel vanaf',fmt(months(d.end,-3))],['Persoonlijke opvolging vanaf',fmt(followUpStart)+' (28 dagen vooraf)'],['Laatste voorstel',d.announced?fmt(d.announced):'Nog niet geregistreerd'],['Reactie',outcomes[d.renewal]]])+
  serviceNotice(d)+(next?button('Open vervolgdossier '+next.id,'case',next.id,'Bike','primary'):`<div class="row">${!terminal(d)?button('Mailvoorbeeld','mail','renew','Mail'):''}${!terminal(d)?button('Vervolgdossier maken','successor','','Plus','primary'):''}</div>${summary('Klantreactie',form('reply',
    choose('Reactie op het voorstel','renewal',Object.fromEntries(Object.entries(outcomes).filter(([k])=>k!=='linked')),d.renewal)+grid(inpt('Afspraak (optioneel)','appointment',d.renewalVisit,'date'),inpt('Notitie','text')),'Reactie opslaan'))}`
  )+expl('Een offerte mag vooraf. Bestellen kan vanaf '+fmt(d.end)+'. Ook bij € 0 budget blijft verkoop actief.');
}
function serviceSignal(d,p,compact=false){
  const valid=eligible(d,p,today), soon=budgetSoon(d,p,today);
  const action=budgetAction(d,p,today),limit=deadline(p);
  const reviewFirst=p.type==='bedrag'&&(p.balance==null||!p.checked)||p.type!=='bedrag'&&!p.appointment;
  const showWork=valid&&p.appointment&&p.appointment<=today;
  const hasMoney=valid&&p.type==='bedrag'&&p.balance>0;
  const amount=hasMoney?euros(p.balance)+' nog te benutten':valid&&p.balance===0?'Geen budget meer beschikbaar':p.type==='bedrag'?'Restsaldo onbekend':balance(p);
  const contact=user(d);
  const owing=Math.max(0,Math.round(((p.invoiced||0)-(p.paid||0))*100)/100);
  const manual=valid&&p.type==='bedrag'&&!p.checked;
  const credit=creditState(p);
  const explain=credit.toBook?'Controleer de boeking op de Tilroy-fiche en registreer de referentie.':
    credit.inTransit?'Controleer wat Aerts al van de leasepartner ontvangen heeft.':
    p.awaitingInvoice?'Registreer de factuur bij de leasepartner en bevestig het nieuwe restsaldo.':
    p.appointment?'Controleer de uitvoering en de factuur voor de deadline.':
    p.type==='bedrag'&&p.balance==null?'Vraag het actuele saldo op in het dealerportaal.':
    p.response==='declined'?'De klant wenst geen onderhoud. Er volgt geen contacttaak voor deze periode.':
    p.balance===0?'Er is geen restsaldo om te benutten.':
    action==='Restsaldo opvolgen'?'Controleer of het resterende bedrag als klanttegoed mag worden aangevraagd.':
    manual||p.type!=='bedrag'?'Controleer de dekking en voorwaarden in het dealerportaal.':
    'Controleer bij '+d.partner+' of het saldo als klanttegoed mag worden geïnd. Registreer de aanvraag, ontvangst en boeking op de fiche afzonderlijk.';
  const followup=p.appointment?'Afspraak op '+fmt(p.appointment):p.followUp?'Opvolgen op '+fmt(p.followUp):'';
  return `<section class="service-signal ${soon?'due':''}"><div class="between"><b>${I('Wrench',17)} Aftersales</b>${tag(serviceOwner(d,p),'mint')}</div>
    <h3>${h(valid?amount:action)}</h3>
    <p>${h(deadlineLabel(p))} op <b>${fmt(limit)}</b>${valid?' · '+remaining(limit):''}</p>
    ${valid&&d.end<today?' <p>Geldig na contracteinde</p>':''}
    ${valid||credit.toBook||credit.inTransit?`<div class="next-action"><b>${h(action)}</b>${followup?' · '+h(followup):''}${compact?'':expl(explain)}</div>`:''}
    ${credit.claimed?`<p>Voor klanttegoed · ${euros(credit.inTransit)} nog te innen · ${euros(credit.toBook)} te boeken · ${euros(credit.credited)} geboekt</p>`:''}
    ${owing?`<p class="payment">Onderhoudsfactuur · Nog te ontvangen van ${h(d.partner)} · ${euros(owing)}</p>`:''}
    ${compact?button('Budget opvolgen','periodSelect',p.id,'Wrench','link'):
      `${valid?`<div class="service-contact">${h(contact.phone||contact.email||'Geen contactgegevens')} · ${contact.service&&contact.email?'Servicemail toegestaan':'Servicemail geblokkeerd'}</div>`:''}
      <div class="row">
      ${p.type==='bedrag'&&(hasMoney||credit.claimed||valid)?button('Inning en klanttegoed','creditOpen',JSON.stringify([d.id,p.id]),'Banknote','primary'):''}
      ${showWork?button('Beurt uitgevoerd','serviceDone','','Wrench','primary'):''}
      ${valid&&p.balance!==0&&!p.awaitingInvoice?button('Opvolging registreren','followService',p.id,'CalendarCheck2',reviewFirst||showWork?'soft':'primary'):''}
      ${button('Controle registreren','periodEdit',p.id,'Pencil',!valid||p.balance===0||p.awaitingInvoice||reviewFirst&&!showWork?'primary':'soft')}
      </div>`}
  </section>`;
}
function serviceNotice(d){
  const active=d.periods.find(p=>creditState(p).toBook||creditState(p).inTransit)||d.periods.find(p=>budgetSoon(d,p,today)&&(p.balance!==0||p.awaitingInvoice||p.invoiced>p.paid));
  return active?serviceSignal(d,active,true):'';
}
function service(d){
  const ordered=[...d.periods].sort((a,b)=>Number(b.id===currentPeriod)-Number(a.id===currentPeriod)||
    Number(budgetSoon(d,b,today))-Number(budgetSoon(d,a,today))||Number(eligible(d,b,today))-Number(eligible(d,a,today))||deadline(a).localeCompare(deadline(b)));
  return (ordered.length?serviceSignal(d,ordered[0]):'')+
    `<div class="between"><h3>Budgetperiodes</h3>${button('Periode toevoegen','periodEdit','','Plus')}</div>`+
    ordered.map((p,i)=>`<section class="period"><div class="between"><b>${h(balance(p))}</b>${tag(p.status==='closed'?'Afgesloten':p.status==='transferred'?'Overgedragen':budgetSoon(d,p,today)?'Binnen 3 maanden':eligible(d,p,today)?'Geldig':'Te controleren',budgetSoon(d,p,today)?'orange':'mint')}</div>
    ${facts([['Begin',fmt(p.start)],['Geldig tot',fmt(p.end)],['Uiterste actie',fmt(deadline(p))],['Portaalcontrole',p.checked?fmt(p.checked)+' · '+p.by:'Nog te controleren'],['Afspraak',p.appointment?fmt(p.appointment):'Geen afspraak'],['Na contracteinde',p.afterEnd?'Bevestigd':'Geen bevestiging'],['Goedgekeurd',euros(p.approved)],['Factuur / betaald',euros(p.invoiced)+' / '+euros(p.paid)],['Contact',serviceResponses[p.response||'open']+(p.contactOn&&p.response!=='open'?' · '+fmt(p.contactOn):'')],['Contracteinde',fmt(d.end)],...(p.contactNote?[['Contactnotitie',p.contactNote]]:[])])}
    ${i?button('Periode bekijken','periodSelect',p.id,'Eye'):''}</section>`).join('')+
    summary('Werkplaats',expl('Laatste uitgevoerde beurt · '+(d.lastService?fmt(d.lastService):'Nog geen beurt geregistreerd'))+
    `<div class="row">${ordered[0]?.appointment&&ordered[0].appointment<=today&&eligible(d,ordered[0],today)?'':button('Beurt uitgevoerd','serviceDone','','Wrench')}${button('Onderhoudsmail','mail','service','Mail')}</div>`)+
    expl('Controleer saldo, voorwaarden en factuurtermijn in het dealerportaal. Een afspraak reserveert geen budget.');
}
function followService(d,p){
  modal('Opvolging aftersales',form('followService',
    expl(user(d).name+' · '+balance(p)+' · Uiterste actie op '+fmt(deadline(p)))+
    grid(choose('Verantwoordelijke','owner',staff,serviceOwner(d,p)),choose('Klantcontact','response',serviceResponses,p.response||'open'),
      inpt('Opnieuw contacteren op','followUp',p.followUp,'date'),inpt('Geplande beurt','appointment',p.appointment,'date'))+
    inpt('Contactnotitie','contactNote',p.contactNote)+
    expl('Bij een afspraak vervalt de terugbeltaak. Een afspraak verandert het restsaldo niet.'),'Opvolging bewaren',p.id));
}
function historyView(d){
  return button('Notitie toevoegen','note','','Plus')+`<div class="timeline">${[...d.history].reverse().sort((a,b)=>b.date.localeCompare(a.date)).map(x=>`<div><small>${fmt(x.date)} · ${h(x.by)}</small><p>${h(x.text)}</p></div>`).join('')}</div>`;
}
const contactFields=u=>grid(inpt('Tilroy-ID','customerId',u.id,'text',u.id?'readonly':'required'),inpt('Volledige naam','name',u.name,'text','required'),inpt('E-mailadres','email',u.email,'email'),inpt('Telefoon','phone',u.phone,'tel'))+
  inpt('Huidige werkgever','company',u.company)+check('E-mail over een nieuwe lease toegestaan','marketing',u.marketing)+check('Servicemails toegestaan','service',u.service);
const bikeFields=d=>grid(inpt('Merk','brand',d.brand),inpt('Model','model',d.model),choose('Leasepartner','partner',['Nog onbekend',...partners],d.partner),choose('Verkoper','seller',staff,d.seller||actor),choose('Interesse','heat',['Koud','Warm','Heet'],d.heat||'Warm'),inpt('Gewenste aankoopdatum','wanted',d.wanted,'date'),inpt('Fietsbudget (€)','budget',d.budget,'number'),inpt('Opmerking','remark',d.remark));
function newCase(id='',prev=null){
  const u=data.customers.find(x=>x.id===id);
  const known=Object.fromEntries([...data.customers].sort((a,b)=>a.name.localeCompare(b.name)).map(x=>[x.id,x.name+' · '+x.id]));
  modal(prev?'Nieuwe lease voorbereiden':'Nieuw dossier',form('new',
    expl('Gebruik alleen fictieve gegevens. Zoek je klant op of vul een test-ID uit Tilroy in.')+
    (prev?`<h3>${h(u.name)} · opvolger van ${h(prev.id)}</h3><input type="hidden" name="existing" value="${h(id)}">`:
    choose('Klant selecteren','existing',{'':'Nieuwe Tilroy-klant koppelen',...known},id)+
    `<div id="clientFields">${u?expl(u.company):contactFields({})}</div>`)+
    '<h3>Fiets en aanvraag</h3>'+bikeFields(prev?{seller:prev.seller,partner:prev.partner}:{}),'Dossier aanmaken',prev?.id));
}
function periodForm(d,pid){
  const p=d.periods.find(p=>p.id===pid)||{type:'bedrag',start:d.start,end:'',status:'open'};
  modal(pid?'Onderhoudsbudget controleren':'Budgetperiode toevoegen',form('period',
    expl('Vul het actuele restsaldo uit het dealerportaal in, ook na een factuur. Laat het saldo leeg als het onbekend is.')+
    grid(choose('Dekking','type',types,p.type),inpt('Bevestigd saldo (€)','balance',p.balance??'','number'),
    inpt('Start periode','start',p.start,'date','required'),inpt('Vervaldatum','end',p.end,'date','required'),
    inpt('Uiterste indiening','submitBy',p.submitBy,'date'),inpt('Uiterste factuurdatum','invoiceBy',p.invoiceBy,'date'))+
    check('Geldigheid na contracteinde bevestigd','afterEnd',p.afterEnd)+
    check('Vandaag in het portaal gecontroleerd','checked',false)+
    grid(inpt('Geplande beurt','appointment',p.appointment,'date'),choose('Status','status',{open:'Open',closed:'Afgesloten',transferred:'Overgedragen'},p.status),
    inpt('Goedgekeurd (€)','approved',p.approved??0,'number'),inpt('Gefactureerd (€)','invoiced',p.invoiced??0,'number'),inpt('Betaald (€)','paid',p.paid??0,'number'),inpt('Factuurnummer','invoice',p.invoice))+
    inpt('Pakket, verrichtingen of referentie','notes',p.notes),'Periode bewaren',pid));
}
function settings(){
  modal('Pilotinstellingen',expl((config.configured?'Tilroy is ingesteld voor het lezen van testklanten. ':'Gebruik uitsluitend fictieve gegevens. ')+'De pilot verstuurt geen aanvragen of mails en schrijft niets naar Tilroy. '+(sqlite?'Wijzigingen worden lokaal opgeslagen in SQLite.':'Wijzigingen blijven in deze browser op dit toestel.'))+
    form('settings',grid(choose('Test als medewerker','actor',staff,actor),inpt('Testdatum','date',today,'date','required'))+
    choose('Standaardverantwoordelijke voor onderhoudsbudgetten','budgetOwner',staff,defaultOwner(data))+
    expl('Dossiers die al aan iemand zijn toegewezen, behouden hun verantwoordelijke.')+
    check('Open Budgetopvolging als startpagina op dit toestel','budgetHome',localStorage.getItem('aerts.home')==='desk')+
    expl('Wijzig de datum om te zien welke contracten en budgetten opvolging vragen. Gewijzigde dossiers blijven bewaard. Gebruik “Vandaag” om de werkelijke datum te herstellen.')+
    button('Vandaag','now','','CalendarDays'),'Instellingen toepassen')+
    (config.configured||data.lastSync?.source==='api'?'':summary('Testgegevens',expl('Terugzetten verwijdert alle wijzigingen in deze pilot en maakt nieuwe voorbeelddossiers aan.')+button('Voorbeelden terugzetten','reset','','RotateCcw','danger'))));
}
function mailPreview(d,kind){
  const u=user(d),enabled=canMail(u,kind);
  const stop=(kind==='renew'&&(terminal(d)||today<months(d.end,-3)))||(kind==='survey'&&(d.survey||today<days(d.start,7)));
  const body=message(u,d,kind);
  const txt=`${expl('Naar '+(u.email||'geen e-mailadres')+' · Dit is een simulatie. Er wordt geen e-mail verstuurd.')}<div class="mailtext">${h(body)}</div>`;
  modal('Mailvoorbeeld',!enabled?expl('Geblokkeerd. Controleer het e-mailadres en de communicatievoorkeur van de klant.'):stop?txt+expl('Nog niet aan de beurt of al afgewerkt.'):form('mail',txt,'Simulatie registreren',kind));
}
function manage(t){
  modal('Taak beheren',form('manage',`<h3>${h(t.name)}</h3>${expl(user(t.d).name+' · Taak sinds '+fmt(t.when))}`+choose('Toegewezen aan','owner',staff,t.owner)+inpt('Resultaat of notitie','text')+(['receipt','credit'].includes(t.code)?expl('De taak sluit automatisch na registratie bij Inning en klanttegoed.'):check('Taak afgerond door '+actor,'done')),'Taak opslaan',t.key));
}
function contractForm(d,newDelivery){
  modal(newDelivery?'Fiets afleveren':'Contract bijwerken',form(newDelivery?'delivery':'contract',
    (newDelivery?check('Montage en accessoires gecontroleerd','bike',false,true)+check('Bestelbon en documenten nagekeken','docs',false,true):'')+
    grid(choose('Leasepartner','partner',partners,d.partner),choose('Afleveraar','deliveryBy',staff,d.deliveryBy||actor),
      inpt('Ontvangstdatum','start',d.start||today,'date',newDelivery?'required':'readonly'),
      inpt('Contracteinde','end',d.end,'date'),
      inpt('Contractnummer','contractNo',d.contractNo),inpt('Framenummer','frame',d.frame))+
    (newDelivery?check('Klant heeft de fiets ontvangen','received',false,true):check('Contract voortijdig stopgezet','terminated',d.terminated))+
    expl('Ontbrekende gegevens blijven als taak zichtbaar. Leg de onderhoudsperiode afzonderlijk vast in Onderhoud.'),newDelivery?'Ontvangst bevestigen':'Contract opslaan'));
}

// Eén actie per bewaring. Bij een fout blijft het actieve formulier intact.
const nextId=(db)=>'D-'+(1+Math.max(1000,...db.cases.map(d=>Number(d.id.slice(2))||0)));
function log(d,text,periodId){d.history.push({date:today,by:actor,text,...(periodId?{periodId}:{})})}
function closeTask(d,key,text){
  if(key){d.done??={};d.done[key]={by:actor,date:today,text};}
}
const personFrom=v=>({id:v.customerId,name:v.name,email:v.email,phone:v.phone,company:v.company,marketing:!!v.marketing,service:!!v.service});
function validatePerson(u){
  if(!u.name||!u.id||(!u.email&&!u.phone))throw Error('Vul de klantnaam, Tilroy-ID en een e-mailadres of telefoonnummer in.');
}
function fields(v){return {seller:v.seller,brand:v.brand,model:v.model,heat:v.heat,partner:v.partner,wanted:v.wanted,budget:v.budget,remark:v.remark}}
document.addEventListener('submit',async e=>{
  e.preventDefault();if(busy)return;
  const f=e.target,{form:action,id}=f.dataset;
  const err=f.querySelector('.error');err.textContent='';
  const v=Object.fromEntries([...new FormData(f)].map(([k,s])=>[k,s.trim()]));
  const db=structuredClone(data);
  let d=db.cases.find(x=>x.id===currentId),tab=currentTab,finish='',tip='Wijzigingen opgeslagen',task=currentTask;
  const old=d, t=action==='manage'?tasks.find(item=>item.key===id&&item.d.id===currentId):getTask();let period=currentPeriod;
  busy=true;
  try{
    if(action==='sync'){
      const synced=tilroy.confirm(data,version,today,actor);
      await persist(synced);
      const {added,updated,conflicts}=synced.lastSync;
      tilroy.clear();go('tilroy');
      toast(added+' nieuw · '+updated+' bijgewerkt · '+conflicts+' te controleren');return;
    }
    if(action==='desk'){
      const kind=f.dataset.kind, next=e.submitter?.dataset.next==='1';
      const who=db.cases.find(item=>item.id===JSON.parse(id)[0]);
      saveBudget(db,id,kind,v,today,actor);
      await persist(db);
      desk.saved(id,next,kind);pop.close();render();desk.afterRender();
      const savedName=findCustomer(db,who).name;
      toast(savedName+' · '+({claim:'Aanvraag geregistreerd',receipt:'Ontvangst geregistreerd',credit:'Boeking bevestigd',rejected:'Weigering geregistreerd',contact:'Contact bewaard',work:'Beurt geregistreerd',check:'Saldo bijgewerkt',finance:'Facturatie bewaard',owner:'Toewijzing bewaard',note:'Notitie bewaard'})[kind]);
      return;
    }else if(action==='new'){
      let u=db.customers.find(x=>x.id===v.existing);
      if(!u){
        u=personFrom(v);validatePerson(u);
        if(db.customers.some(x=>x.id.toLowerCase()===u.id.toLowerCase()))throw Error('Deze Tilroy-ID bestaat al. Kies de bestaande klant.');
        db.customers.push(u);
      }
      d={...createCase(nextId(db),u,v,today),...fields(v)};
      if(id){
        if(!old||old.id!==id||old.customerId!==u.id||terminal(old))throw Error('Controleer het voorgaande contract.');
        d.previousId=id;old.renewal='linked';log(old,'Vervolgdossier '+d.id+' aangemaakt.');
      }
      log(d,id?'Nieuwe aanvraag via '+id:'Aanvraag geregistreerd.');
      db.cases.unshift(d);tab='sales';period='';task='';tip='Dossier '+d.id+' aangemaakt';
    }else if(action==='settings'){
      db.testDate=v.date===dateNow()?'':v.date;
      db.budgetOwner=v.budgetOwner;
      finish='settings';tip='Pilotinstellingen toegepast';
    }else if(action==='reset'){
      if(config.configured||data.lastSync?.source==='api')throw Error('Gebruik voor de voorbeelden een aparte database.');
      await persist(seed(dateNow()));actor='Warre';go('today');toast('Voorbeelddossiers teruggezet');return;
    }else if(action==='editUser'){
      const u=personFrom(v);validatePerson(u);
      if(u.id!==d.customerId)throw Error('De Tilroy-ID kan niet gewijzigd worden.');
      Object.assign(findCustomer(db,d),u);if(d.stage!=='active')d.company=u.company;
      log(d,'Klantgegevens en contactvoorkeuren gecontroleerd.');
    }else if(action==='editLead'){
      Object.assign(d,fields(v));log(d,'Aanvraag gewijzigd. Interesse '+d.heat+'.');
    }else if(action==='offer'){
      if(!v.number||v.sent>today||v.sent<d.created||v.sent<(d.offers.at(-1)?.sent||''))throw Error('Controleer het nummer en de verzenddatum.');
      if(d.offers.some(o=>o.number===v.number))throw Error('Dit offertenummer staat al in dit dossier.');
      d.offers.push({number:v.number,sent:v.sent});d.stage='offer';d.approval={client:false,partner:false};log(d,'Offerte '+v.number+' geregistreerd.');task='';
    }else if(action==='approve'){
      confirmOrder(db,d,{client:!!v.client,partner:!!v.partner},today);
      if(d.stage==='confirmed'){d.confirmedOn=today;task='';}
      log(d,d.stage==='confirmed'?'Beide akkoorden ontvangen. Bestelling bevestigd.':'Status van de akkoorden bijgewerkt.');
    }else if(action==='lose'){
      d.stage='lost';d.reason=v.reason;log(d,'Verloren verkoop. '+v.reason);
      const prev=db.cases.find(x=>x.id===d.previousId);
      if(prev){prev.renewal='declined';log(prev,'Vervolgaanvraag afgesloten. '+v.reason);}
      task='';
    }else if(action==='delivery'||action==='contract'){
      const props={start:v.start,end:v.end,contractNo:v.contractNo,frame:v.frame,partner:v.partner,deliveryBy:v.deliveryBy};
      if(action==='delivery'){
        delivery(db,d,props,today);d.checks={bike:true,docs:true,received:true};tab='service';
        log(d,'Fiets ontvangen op '+fmt(v.start)+' via '+v.deliveryBy+'. Verkoop geregistreerd.');tip='Afgeleverd. Registreer nu de budgetperiode.';
      }else{
        if(!uniqueContract(db,{...d,...props}))throw Error('Dit contractnummer bestaat al bij deze maatschappij.');
        if(v.end&&v.end<=d.start)throw Error('De einddatum moet na de start vallen.');
        if(v.end!==d.end||v.partner!==d.partner||v.terminated){
          d.periods.forEach(p=>{p.afterEnd=false});d.announced='';d.responded=false;
          log(d,'Looptijd of partner gewijzigd. Controleer de geldigheid van de budgetten opnieuw.');
        }
        Object.assign(d,props,{terminated:!!v.terminated});log(d,d.terminated?'Contract stopgezet.':'Contract bijgewerkt.');
      }
      task='';
    }else if(action==='followService'){
      const p=d.periods.find(x=>x.id===id);
      updateService(d,p,v,today);
      log(d,'Aftersales · '+p.owner+' · '+serviceResponses[p.response]+
        (p.appointment?' · Beurt op '+fmt(p.appointment):p.followUp?' · Opvolgen op '+fmt(p.followUp):'')+
        (v.contactNote?' · '+v.contactNote:''),p.id);
      tab='service';period=id;task='';tip='Opvolging bewaard';
    }else if(action==='period'){
      const orig=d.periods.find(x=>x.id===id);
      const cleared=v.type==='bedrag'&&v.balance===''&&orig?.balance!=null;
      if(orig&&((!cleared&&orig.balance!==(v.type==='bedrag'&&v.balance!==''?Number(v.balance):null))||orig.type!==v.type)&&!v.checked)throw Error('Bevestig de portaalcontrole bij een aangepast saldo of pakket.');
      if(!orig&&v.type==='bedrag'&&v.balance!==''&&!v.checked)throw Error('Bevestig de portaalcontrole of laat het saldo leeg.');
      if(d.periods.some(x=>x.id!==id&&x.status==='open'&&v.status==='open'&&x.start<=v.end&&x.end>=v.start))throw Error('Deze periode overlapt met een bestaande open periode.');
      const p=validatePeriod({...orig,...v,id:id||'P-'+Date.now(),
        followUp:v.appointment?'':orig?.followUp||'',balance:v.balance===''?null:Number(v.balance),afterEnd:!!v.afterEnd,
        approved:Number(v.approved),invoiced:Number(v.invoiced),paid:Number(v.paid),by:v.checked?actor:cleared?'':(orig?.by||''),checked:v.checked?today:cleared?'':(orig?.checked||'')},d);
      reconcilePeriod(p,orig,v.checked);
      if(orig)Object.assign(orig,p);else d.periods.push(p);
      period=p.id;
      log(d,'Onderhoud tot '+fmt(p.end)+' bijgewerkt. '+balance(p)+'. '+(v.checked?'Portaal gecontroleerd.':''),p.id);
      tab='service';
    }else if(action==='reply'){
      if(v.appointment&&v.appointment<today)throw Error('Kies een afspraak vanaf vandaag.');
      d.renewal=v.renewal;d.responded=v.renewal!=='open';d.responseOn=today;d.renewalVisit=v.appointment;
      log(d,outcomes[v.renewal]+(v.appointment?' · '+fmt(v.appointment):'')+' '+v.text);
      if(terminal(d))task='';
      tip='Klantreactie opgeslagen';
    }else if(action==='manage'){
      if(!t||t.key!==id)throw Error('De taak is intussen gewijzigd.');
      task=t.key;
      if(v.done&&['receipt','credit'].includes(t.code))throw Error('Registreer eerst de ontvangst of de boeking bij Inning en klanttegoed. De taak sluit automatisch.');
      if(v.done&&!v.text)throw Error('Noteer eerst de uitkomst.');
      d.assign??={};d.assign[id]=v.owner;
      if(t.p&&t.code!=='bill')d.periods.find(p=>p.id===t.p.id).owner=v.owner;
      if(v.done){closeTask(d,id,v.text);task=''}
      log(d,t.name+' · '+v.owner+' · '+(v.done?'afgerond':'toegewezen')+'. '+v.text);
    }else if(action==='note'){
      if(!v.text)throw Error('Schrijf eerst een notitie.');log(d,v.text);
    }else if(action==='mail'){
      if(!canMail(findCustomer(db,d),id))throw Error('E-mail niet toegelaten.');
      if(id==='renew'){d.announced=today;d.responded=false}
      if(id==='survey')d.survey=today;
      if(id==='offer')d.offers.at(-1).replied=true;
      log(d,'Mailsimulatie · '+({renew:'Nieuwe leasefiets',service:'Onderhoud',offer:'Offerte',survey:'Tevredenheid'})[id]+'. Geen mail verzonden.');
      tip='Simulatie opgeslagen. Geen mail verzonden.';
    }else if(action==='serviceDone'){
      if(v.date>today||v.date<d.start||(d.lastService&&v.date<d.lastService))throw Error('Kies een geldige onderhoudsdatum.');
      recordService(d,v.date);
      log(d,'Onderhoud uitgevoerd op '+fmt(v.date)+'. '+v.text,period);
    }else throw Error('Onbekende actie.');
    await persist(db);
    if(finish==='settings'){
      actor=v.actor;localStorage.setItem('aerts.actor',actor);
      localStorage.setItem('aerts.home',v.budgetHome?'desk':'today');
      if(v.budgetHome&&location.hash==='#vandaag')history.replaceState(null,'',location.pathname+location.search);
    }
    pop.close();render();if(!finish)showCase(d.id,tab,task,period);toast(tip);
  }catch(error){err.textContent=error.message;err.scrollIntoView({block:'nearest'});}
  finally{busy=false;}
});
function openList(title,ds){
  modal(title,ds.length?ds.map(d=>`<button class="line" ${listButton(d)}>${person(d)}${tag(phase(d))}${I('ChevronRight')}</button>`).join(''):empty('Geen dossiers','Er zijn geen aflopende contracten voor deze maand.'));
}
function download(values){
  const quote=x=>{let s=String(x??'');if(/^[\s]*[=+\-@]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};
  const rows=values.map(row=>row.map(quote).join(';'));
  if(!rows.length){toast('Er zijn geen rijen om te exporteren.');return}
  const link=document.createElement('a');link.href=URL.createObjectURL(new Blob(['\ufeff'+rows.join('\r\n')],{type:'text/csv;charset=utf-8'}));
  link.download='Aerts-'+nav[route][0]+'-'+today+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}
function exportCSV(){
  if(route==='tilroy')return tilroy.exportRows();
  if(route==='desk')return desk.exportRows();
  download([...document.querySelectorAll('table tr')].map(r=>[...r.cells].slice(0,-1).map(cell=>cell.innerText.replaceAll('\n',' · '))));
}
const tilroy=createTilroy({h,I,fmt,euros,button,tag,stats,table,tr,toolbar,sel,searchbox,empty,avatar,summary,expl,facts,modal,form,download});
const desk=createDesk({profile:id=>tilroy.profile(data,id),h,I,fmt,euros,button,avatar,selectOpts,inpt,choose,grid,check,empty,modal,toast,showCase,download});
function click(e){
  const el=e.target.closest('[data-action]'),act=el?.dataset.action,v=el?.dataset.v;
  if(!e.target.closest('.quick')&&$('#results'))$('#results').hidden=true;
  if(el?.closest('#results'))$('#quick').value='';
  if(!act){if(e.target===pop||e.target===drawer){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close()}return;}
  if(busy)return;
  const d=dossier(currentId);
  if(act.startsWith('desk-'))return desk.click(act.slice(5),v);
  switch(act){
    case 'tl-info':tilroy.info(config);break;
    case 'tl-preview':{
      busy=true;el.disabled=true;el.querySelector('span').textContent='Klanten ophalen…';
      tilroy.prepare({data,version,config,today}).catch(error=>toast(error.message,true)).finally(()=>{
        busy=false;el.disabled=false;el.querySelector('span').textContent=config.configured?'Klanten ophalen':'Proefimport starten';
      });break;
    }
    case 'tl-conflicts':tilroy.conflicts();break;
    case 'tl-page':tilroy.setPage(v);paint();window.scrollTo(0,0);break;
    case 'tl-profile':tilroy.profile(data,v);break;
    case 'creditOpen':go('desk','any','',v);desk.afterRender();break;
    case 'menu':document.body.classList.toggle('menu');break;
    case 'go':go(v,['contracts','service'].includes(v)?'soon':'');break;
    case 'soon':go(v,'soon');break;
    case 'close':(pop.open?pop:drawer).close();break;
    case 'settings':document.body.classList.remove('menu');settings();break;
    case 'now':pop.querySelector('[name=date]').value=dateNow();break;
    case 'task':{const t=tasks.find(t=>t.key===v);if(t)showCase(t.d.id,t.tab,v);break;}
    case 'case':showCase(v,el.dataset.tab||'sales');break;
    case 'period':showCase(v,'service','',el.dataset.period);break;
    case 'periodSelect':showCase(currentId,'service','',v);break;
    case 'followService':followService(d,d.periods.find(p=>p.id===v));break;
    case 'periodEdit':periodForm(d,v);break;
    case 'tab':showCase(currentId,v,currentTask,currentPeriod);break;
    case 'team':team=v;paint();break;
    case 'choose':filter=v;paint();break;
    case 'alltasks':{const keep=team;go('tasks');team=keep;paint();break;}
    case 'month':go('contracts',v);break;
    case 'company':openList(v,data.cases.filter(a=>a.company===v));break;
    case 'group':openList(v,data.cases.filter(a=>a[filter||'seller']===v));break;
    case 'new':newCase(v);break;
    case 'successor':newCase(d.customerId,d);break;
    case 'editUser':modal('Klantgegevens',form('editUser',contactFields(user(d))));break;
    case 'editLead':modal('Aanvraag wijzigen',form('editLead',bikeFields(d)));break;
    case 'offer':modal('Tilroy-offerte',form('offer',inpt('Offertenummer','number','','text','required')+inpt('Verzonden op','sent',today,'date','required')+expl('Een nieuwe versie vervangt de open opvolging en de voorgaande akkoorden.'),'Offerte bewaren'));break;
    case 'deliver':contractForm(d,true);break;
    case 'contract':contractForm(d,false);break;
    case 'mail':mailPreview(d,v);break;
    case 'manage':manage(tasks.find(t=>t.key===v));break;
    case 'note':modal('Notitie toevoegen',form('note',inpt('Contactmoment of notitie','text','','text','required')));break;
    case 'lose':modal('Verkoop afsluiten',form('lose',choose('Reden','reason',['Andere winkel','Budget','Werkgever gestopt','Timing','Geen interesse','Onbekend']),'Afsluiten'));break;
    case 'serviceDone':modal('Onderhoud afmelden',form('serviceDone',inpt('Datum uitvoering','date',today,'date','required')+inpt('Werkbon of verrichting','text'),'Onderhoud afmelden'));break;
    case 'reset':modal('Testgegevens terugzetten?',form('reset',expl('Alle pilotwijzigingen verdwijnen. Deze stap kan je niet ongedaan maken.'),'Ja, terugzetten'));break;
    case 'weekly':{
      const list=expiringBudgets(data,today);
      modal('Weekoverzicht aftersales',expl('Uiterste actie van '+rangeLabel()+' · '+money(list)+' bekend restsaldo. Dit overzicht wordt niet verstuurd.')+
        (list.map(({p,d,limit})=>`<button class="line" data-action="period" data-v="${h(d.id)}" data-period="${h(p.id)}">${person(d)}<span>${fmt(limit)} · ${h(balance(p))}<small>${h(budgetAction(d,p,today))}</small></span></button>`).join('')||empty('Geen aflopende periodes','')));break;}
    case 'export':exportCSV();break;
  }
}
document.addEventListener('click',click);
document.addEventListener('change',e=>{
  const x=e.target;
  if(route==='desk')desk.change(x);
  if(x.name==='existing'&&$('#clientFields')){
    const u=data.customers.find(a=>a.id===x.value);
    $('#clientFields').innerHTML=u?expl(u.company):contactFields({});
  }
  if(x.dataset.select){if(route==='tilroy')tilroy.setPage(0);if(x.dataset.select==='filter')filter=x.value;else partner=x.value;paint()}
});
document.addEventListener('input',e=>{
  const el=e.target;
  if(route==='desk')desk.input(el);
  if(el.id==='filterText'){if(route==='tilroy')tilroy.setPage(0);query=el.value;const pos=el.selectionStart;paint();$('#filterText').focus();$('#filterText').setSelectionRange(pos,pos)}
  if(el.id==='quick'){
    const key=el.value.trim(),r=$('#results');
    const hits=data.cases.filter(d=>eq([user(d).name,user(d).email,d.id,d.company,d.customerId,d.contractNo,d.frame,d.partner,titleOf(d),...d.offers.map(x=>x.number)].join(' '),key)).slice(0,7);
    r.hidden=!key;r.innerHTML=hits.map(d=>`<button class="line" ${listButton(d)}>${person(d)}${tag(d.id)}</button>`).join('')||empty('Geen dossier gevonden','Probeer een andere naam of referentie.');
  }
});
document.addEventListener('keydown',e=>{
  if(pop.open||drawer.open)return;
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();$('#quick').focus()}
  if(e.key==='Escape'){$('#results').hidden=true;document.body.classList.remove('menu')}
  if(e.key==='Enter'&&e.target.id==='quick'){e.preventDefault();$('#results:not([hidden]) button')?.click();}
  if(e.target.matches('tr')&&['Enter',' '].includes(e.key)){e.preventDefault();e.target.click()}
});
window.addEventListener('hashchange',()=>go(location.hash==='#tilroy'?'tilroy':location.hash==='#budgetopvolging'?'desk':'today'));
load().catch(error=>{$('#main').innerHTML=`<h2>De pilot kon niet openen</h2>${expl(error.message)}<p>Controleer je lokale opslag en herlaad de pagina.</p>`});

