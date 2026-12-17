// Alle kalenderberekeningen gebruiken datumwaarden zonder lokale klok of zomertijd.
export const partners = ['B2Bike','o2o','Cyclis','Lease a Bike','KBC','Cyclobility','Joule','Cycle Valley'];
export const staff = ['Warre','Marcel','Berten','Krista'];
export const stages = {lead:'Aanvraag',offer:'Offerte',confirmed:'Bevestigd',active:'Afgeleverd',lost:'Verloren'};
export const outcomes = {open:'Open',contact:'Contact gevraagd',appointment:'Afspraak gevraagd',interested:'Nieuwe fiets',declined:'Geen interesse',stopped:'Werkgever gestopt',linked:'Vervolgdossier'};
export const types = {bedrag:'Bedrag',pakket:'Onderhoudspakket',onbeperkt:'Onbeperkt'};
export const dateNow = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Brussels'}).format(new Date());
export function days(iso,n) {
  const d = new Date(iso+'T00:00:00Z');
  d.setUTCDate(d.getUTCDate()+n);
  return d.toISOString().slice(0,10);
}
export function months(iso,n) {
  const d = new Date(iso+'T00:00:00Z'), day=d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth()+n+1, 0);
  d.setUTCDate(Math.min(day,d.getUTCDate()));
  return d.toISOString().slice(0,10);
}
export const diff = (from,to)=>Math.round((Date.parse(to)-Date.parse(from))/86400000);
export const terminal = d=>['declined','stopped','linked'].includes(d.renewal);
export const deadline = p=>[p.end,p.invoiceBy,p.submitBy].filter(Boolean).sort()[0]||'';
export const live = (d,day)=>d.stage==='active'&&!!d.start&&d.start<=day&&d.end>=day&&!d.terminated;
export const eligible = (d,p,day)=>d.stage==='active'&&!!d.start&&p.status!=='closed'&&p.status!=='transferred'&&p.start<=day&&!!deadline(p)&&deadline(p)>=day&&
  (live(d,day)||(p.afterEnd===true&&!!d.end&&day>d.end&&!d.terminated));
export const canMail = (u,kind)=>!!u?.email?.trim() && (kind==='renew' ? u.marketing : u.service)===true;
export const titleOf = d=>[d.brand,d.model].filter(Boolean).join(' ')||'Fiets nog te kiezen';
export const findCustomer = (data,d)=>data.customers.find(u=>u.id===d.customerId);
export function createCase(id,u,values,day) {
  return {id,customerId:u.id,company:u.company,seller:values.seller,brand:values.brand,model:values.model,
    partner:values.partner,heat:values.heat,stage:'lead',created:day,offers:[],approval:{client:false,partner:false},
    frame:'',contractNo:'',start:'',end:'',periods:[],lastService:'',renewal:'open',previousId:'',history:[]};
}
export function uniqueContract(data,d) {
  if(!d.contractNo) return true;
  return !data.cases.some(x=>x.id!==d.id&&x.partner===d.partner&&x.contractNo?.toUpperCase()===d.contractNo.toUpperCase());
}
export function confirmOrder(data,d,approval,day) {
  if(!d.offers.length || !['offer','confirmed'].includes(d.stage)) throw Error('Voeg eerst een offerte toe.');
  const prev=data.cases.find(x=>x.id===d.previousId);
  if(prev&&approval.client&&approval.partner&&(!prev.end||day<prev.end)) throw Error('Bevestigen kan pas op de einddatum van de vorige lease.');
  d.approval=approval;
  d.stage=approval.client&&approval.partner?'confirmed':'offer';
}
export function delivery(data,d,fields,day) {
  if(d.stage!=='confirmed'||!d.approval.client||!d.approval.partner) throw Error('Beide akkoorden zijn nodig.');
  if(!fields.start||fields.start>day||fields.start<d.created|| (fields.end&&fields.end<=fields.start)) throw Error('Controleer de ontvangstdatum en einddatum.');
  const prev=data.cases.find(x=>x.id===d.previousId);
  if(prev&&(!prev.end||fields.start<prev.end)) throw Error('De vorige lease loopt nog.');
  const candidate={...d,...fields};
  if(!uniqueContract(data,candidate)) throw Error('Dit contractnummer bestaat al bij deze maatschappij.');
  Object.assign(d,fields,{stage:'active'});
}
export function validatePeriod(p) {
  if(!p.start||!p.end||p.end<p.start || (p.invoiceBy&&p.invoiceBy<p.start) || (p.submitBy&&p.submitBy<p.start)) throw Error('Controleer de begin- en einddatums van de periode.');
  if(p.balance!=null && (!Number.isFinite(p.balance)||p.balance<0)) throw Error('Voer een geldig saldo in.');
  if(p.type!=='bedrag') p.balance=null;
  if([p.approved,p.invoiced,p.paid].some(n=>n!=null&&(!Number.isFinite(n)||n<0)) || (p.paid??0)>(p.invoiced??0)) throw Error('Controleer de bedragen. De betaling mag de factuur niet overschrijden.');
  if(p.appointment&&(p.appointment<p.start||p.appointment>deadline(p))) throw Error('Plan de beurt binnen de beschikbare termijn.');
  return p;
}
// Afgeleide werkvoorraad. De sleutel is stabiel bij een herlaadbeurt en bevat de brontermijn.
export function queue(data,day) {
  const list=[];
  for(const d of data.cases){
    const u=findCustomer(data,d);
    const add=(code,when,name,tab='sales',p=null,rank=3)=>{
      if(!when||when>day)return;
      const key=[d.id,code,when,p?.id||''].join('|');
      if(d.done?.[key])return;
      const team=tab==='service'?'Aftersales':'Verkoop';
      list.push({key,code,when,name,tab,d,u,p,team,rank,owner:d.assign?.[key]||(team==='Verkoop'?d.seller:'Berten')});
    };
    if(day<d.created)continue;
    if(d.stage==='lead')add('lead',d.created,'Fietskeuze bespreken');
    if(d.stage==='offer'){
      const o=d.offers.at(-1);
      if(o&&!o.replied&&!d.approval.client)add('offer',days(o.sent,7),'Offerte opvolgen','sales',null,2);
    }
    if(d.stage==='confirmed')add('delivery',d.confirmedOn||d.created,'Aflevering voorbereiden');
    if(d.stage!=='active'||d.start>day||d.terminated)continue;
    if(!d.end||!d.contractNo||!d.frame||!d.periods.length)add('missing',d.start,'Dossier vervolledigen','sales',null,1);
    if(!d.survey&&live(d,day))add('survey',days(d.start,7),canMail(u,'survey')?'Tevredenheidsmail bekijken':'Controleer mailvoorkeur','sales');
    if(d.end&&!terminal(d)){
      const touch=months(d.end,-3), alarm=days(d.end,-28);
      const interested=['contact','appointment','interested'].includes(d.renewal);
      if(day>=d.end)add('end',d.end,interested?'Nieuwe bestelling bespreken':'Contract afgelopen','renew',null,0);
      else if(day>=alarm)add('alarm',alarm,interested?'Klantreactie opvolgen':'Alarm · 4 weken','renew',null,0);
      else if(interested)add('contact',d.responseOn||d.announced||touch,'Klantvraag opvolgen','renew',null,1);
      else if(!d.announced)add('renew',touch,canMail(u,'renew')?'Nieuwe leasefiets voorstellen':'Contactvoorkeur controleren','renew',null,2);
      else if(!d.responded)add('follow',days(d.announced,7),'Aankondiging opvolgen','renew',null,2);
    }
    let serviceDue=false;
    for(const p of d.periods) {
      if(['closed','transferred'].includes(p.status)||p.start>day)continue;
      const limit=deadline(p);
      if(!limit||!d.end||(day>d.end&&!p.afterEnd)){
        add('verify',p.start,'Geldigheid controleren','service',p,1);continue;
      }
      if(limit<day){add('expired',limit,'Budgetperiode afrekenen','service',p,1);continue}
      if(p.appointment) {
        add('appointment',p.appointment,'Uitvoering en factuur nakijken','service',p,1);
        serviceDue=true;continue;
      }
      if((p.invoiced||0)>(p.paid||0))add('bill',p.checked||p.start,'Betaling opvolgen','service',p,2);
      if(p.type==='bedrag'&&p.balance===0)continue;
      if(day>=months(limit,-3)){
        add('budget',months(limit,-3),p.type==='pakket'?'Dekking nakijken':p.type==='bedrag'&&p.balance==null?'Saldo opvragen':'Onderhoudsbudget opvolgen','service',p,1);
        serviceDue=true;
      }
    }
    if(!serviceDue&&live(d,day))add('annual',months(d.lastService||d.start,12),'Jaarlijks onderhoud','service');
  }
  return list.sort((a,b)=>a.rank-b.rank||a.when.localeCompare(b.when)||a.d.id.localeCompare(b.d.id));
}
export function calendar(data,day) {
  return Array.from({length:6},(_,i)=>{
    const start=months(day.slice(0,7)+'-01',i);
    return {start,items:data.cases.filter(d=>live(d,day)&&d.end.startsWith(start.slice(0,7)))};
  });
}
export function message(u,d,kind) {
  const bike=titleOf(d), first=u.name.split(' ')[0];
  const end=d.end?.split('-').reverse().join('/');
  const body={
    renew:`Op ${end} loopt de lease van je ${bike} af. Denk je aan een volgende fiets? Vertel ons wat je graag wil behouden of veranderen. Dan bekijken we samen de mogelijkheden.\n\nWil je opnieuw leasen, een afspraak maken of liever geen verder contact hierover? Laat het ons weten.`,
    offer:`Heb je de offerte voor je ${bike} goed ontvangen? We helpen je graag verder als je nog vragen hebt.`,
    survey:`Hoe bevalt je ${bike}? We horen graag hoe de eerste ritten verliepen. Laat gerust weten wat we nog kunnen bijstellen.`,
    service:`Zullen we samen bekijken welk onderhoud je ${bike} nodig heeft? We controleren de dekking bij je leasepartner en spreken vooraf af welke werken we uitvoeren.`
  };
  return `Dag ${first},\n\n${body[kind]}\n\nSportieve groeten,\n${d.seller||'Team'} · Aerts Action Bike`;
}

