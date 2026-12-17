import {creditState,validateEntries} from './credit.js';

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

// Contracten en onderhoud hebben elk een eigen klok. Een afgewerkte taak
// verandert de einddatum, de geldigheid of het resterende saldo niet.
export function expiringContracts(data,day) {
  const until=months(day,3);
  return data.cases.filter(d=>live(d,day)&&d.end<=until).sort((a,b)=>a.end.localeCompare(b.end));
}
export const budgetSoon=(d,p,day)=>eligible(d,p,day)&&deadline(p)<=months(day,3);
export function expiringBudgets(data,day) {
  return data.cases.flatMap(d=>d.periods.filter(p=>budgetSoon(d,p,day))
    .map(p=>({d,p,limit:deadline(p)}))).sort((a,b)=>a.limit.localeCompare(b.limit));
}
export function budgetOverview(rows) {
  let cents=0,count=0,unknown=0;
  for(const {p} of rows){
    if(p.type!=='bedrag')continue;
    if(p.balance==null)unknown++;
    else if(p.balance>0){cents+=Math.round(p.balance*100);count++;}
  }
  return {available:cents/100,count,unknown};
}

export const serviceResponses={open:'Nog te contacteren',attempt:'Niet bereikt',contact:'Klant gecontacteerd',declined:'Geen onderhoud gewenst'};
export function updateService(d,p,values,day){
  if(!eligible(d,p,day)||!staff.includes(values.owner)||!Object.hasOwn(serviceResponses,values.response))
    throw Error('Controleer de periode en de verantwoordelijke.');
  const {owner,response,appointment,contactNote}=values;
  const followUp=appointment||response==='declined'?'':values.followUp;
  if((followUp&&followUp<day)||(appointment&&appointment<day&&appointment!==p.appointment))
    throw Error('Kies een datum vanaf vandaag.');
  if(appointment&&response==='attempt')throw Error('Kies een passend klantcontact bij een afspraak.');
  const next=validatePeriod({...p,owner,response:appointment&&response==='open'?'contact':response,
    appointment,contactNote,followUp,contactOn:day},d);
  Object.assign(p,next);
  for(const key of Object.keys(d.assign||{}))if(key.endsWith('|'+p.id))d.assign[key]=owner;
}

// Een factuur, betaling of afspraak is geen nieuw bevestigd portaalbedrag.
export function recordService(d,date){
  d.lastService=date;
  for(const p of d.periods){
    if(!eligible(d,p,date)||p.appointment>date)continue;
    p.appointment='';p.followUp='';
    if(p.type!=='bedrag'||p.balance!==0){
      p.workOn=date;p.awaitingInvoice=true;
    }
  }
}
export function budgetAction(d,p,day) {
  const {toBook,inTransit}=creditState(p);
  if(toBook)return 'Tegoed op Tilroy-fiche zetten';
  if(inTransit)return 'Ontvangst nakijken';
  if(p.status==='closed')return 'Afgesloten';
  if(p.status==='transferred')return 'Overgedragen';
  if(deadline(p)&&deadline(p)<day)return 'Vervallen';
  if(!eligible(d,p,day))return 'Geldigheid controleren';
  if(p.awaitingInvoice)return 'Onderhoud factureren';
  if(p.appointment)return p.appointment>day?'Onderhoud gepland':'Uitvoering nakijken';
  if(p.type==='bedrag'&&p.balance==null)return 'Saldo opvragen';
  if(p.type==='bedrag'&&p.balance===0)return p.invoiced>p.paid?'Betaling opvolgen':'Geen saldo';
  if(p.response==='declined')return serviceResponses.declined;
  if(p.response==='attempt')return 'Opnieuw contacteren';
  if(p.workOn&&p.invoiced>0&&!p.followUp&&p.type==='bedrag')return 'Restsaldo opvolgen';
  if(p.response==='contact')return 'Afspraak vastleggen';
  if(p.type!=='bedrag')return 'Dekking nakijken';
  if(!p.checked)return 'Saldo controleren';
  return budgetSoon(d,p,day)?'Inning controleren':'Lopend';
}
export const canMail = (u,kind)=>!!u?.email?.trim() && (kind==='renew' ? u.marketing : u.service)===true;
export function contractTiming(end,day){
  if(!end)return 'Einddatum ontbreekt';
  const left=diff(day,end);
  if(left<0)return 'Leasecontract afgelopen';
  if(left===0)return 'Leasecontract eindigt vandaag';
  if(left===1)return 'Leasecontract eindigt morgen';
  return 'Leasecontract eindigt over '+left+' dagen';
}
export function renewalAction(d,u,day){
  if(terminal(d))return outcomes[d.renewal];
  if(d.renewalVisit)return d.renewalVisit<day?'Uitkomst afspraak noteren':'Afspraak voorbereiden';
  if(d.renewal==='appointment')return 'Afspraak inplannen';
  if(d.renewal==='interested')return 'Vervolgdossier aanmaken';
  if(d.renewal==='contact')return 'Contactverzoek beantwoorden';
  if(!canMail(u,'renew'))return 'Contactvoorkeur controleren';
  if(day>=d.end)return 'Hernieuwing of afsluiting bespreken';
  return d.announced?'Interesse in een nieuwe leasefiets navragen':'Nieuwe leasefiets voorstellen';
}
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
export function validatePeriod(p,d) {
  validateEntries(p);
  if(!p.start||!p.end||p.end<p.start || (p.invoiceBy&&p.invoiceBy<p.start) || (p.submitBy&&p.submitBy<p.start)) throw Error('Controleer de begin- en einddatums van de periode.');
  if(p.balance!=null && (!Number.isFinite(p.balance)||p.balance<0)) throw Error('Voer een geldig saldo in.');
  if(p.type!=='bedrag') p.balance=null;
  if([p.approved,p.invoiced,p.paid].some(n=>n!=null&&(!Number.isFinite(n)||n<0)) || (p.paid??0)>(p.invoiced??0)) throw Error('Controleer de bedragen. De betaling mag de factuur niet overschrijden.');
  if(p.appointment&&(p.appointment<p.start||p.appointment>deadline(p))) throw Error('Plan de beurt binnen de beschikbare termijn.');
  if(p.followUp&&(p.followUp<p.start||p.followUp>deadline(p))) throw Error('Kies een opvolgdatum binnen de beschikbare termijn.');
  if(p.appointment&&p.response==='declined')throw Error('Pas de klantreactie aan voordat je een afspraak maakt.');
  if(d?.end&&!p.afterEnd&&(p.appointment>d.end||p.followUp>d.end))throw Error('Bevestig eerst de geldigheid na contracteinde in het dealerportaal.');
  return p;
}
export function reconcilePeriod(p,orig,checked){
  const invoiceChanged=p.invoiced>0&&(p.invoiced!==orig?.invoiced||p.invoice!==orig?.invoice);
  if(invoiceChanged&&p.type==='bedrag'&&p.balance!=null&&!checked)
    throw Error('Bevestig het restsaldo na facturatie in het portaal of laat het saldo leeg.');
  if(p.awaitingInvoice&&(invoiceChanged||p.balance===0))p.awaitingInvoice=false;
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
      list.push({key,code,when,name,tab,d,u,p,team,rank,owner:d.assign?.[key]||(team==='Verkoop'?d.seller:p?.owner||data.budgetOwner||'Berten')});
    };
    if(day<d.created)continue;
    if(d.stage==='lead')add('lead',d.created,'Fietskeuze bespreken');
    if(d.stage==='offer'){
      const o=d.offers.at(-1);
      if(o&&!o.replied&&!d.approval.client)add('offer',days(o.sent,7),'Offerte opvolgen','sales',null,2);
    }
    if(d.stage==='confirmed')add('delivery',d.confirmedOn||d.created,'Aflevering voorbereiden');
    if(d.stage!=='active'||d.start>day)continue;
    let pendingCredit=false;
    for(const p of d.periods){
      const {toBook,inTransit}=creditState(p);
      if(!toBook&&!inTransit)continue;
      pendingCredit=true;
      const date=p.creditEntries.at(-1).date;
      if(toBook)add('credit',date,'Tegoed op Tilroy-fiche zetten','service',p,1);
      if(inTransit)add('receipt',date,'Ontvangst nakijken','service',p,2);
    }
    if(d.terminated)continue;
    if(!d.end||!d.contractNo||!d.frame||!d.periods.length)add('missing',d.start,'Dossier vervolledigen','sales',null,1);
    if(!d.survey&&live(d,day))add('survey',days(d.start,7),canMail(u,'survey')?'Tevredenheidsmail bekijken':'Controleer mailvoorkeur','sales');
    if(d.end&&!terminal(d)){
      const touch=months(d.end,-3), followUpStart=days(d.end,-28);
      const interested=['contact','appointment','interested'].includes(d.renewal);
      const action=renewalAction(d,u,day);
      // De bestaande sleutel 'alarm' bewaart eerdere toewijzingen en afgevinkte taken.
      if(day>=d.end)add('end',d.end,action,'renew',null,0);
      else if(day>=followUpStart)add('alarm',followUpStart,action,'renew',null,0);
      else if(interested)add('contact',d.responseOn||d.announced||touch,action,'renew',null,1);
      else if(!d.announced)add('renew',touch,action,'renew',null,2);
      else if(!d.responded)add('follow',days(d.announced,7),action,'renew',null,2);
    }
    let serviceDue=pendingCredit;
    for(const p of d.periods) {
      if(p.start>day)continue;
      if((p.invoiced||0)>(p.paid||0))add('bill',p.paymentCheck||p.checked||p.start,'Betaling opvolgen','service',p,2);
      const {toBook,inTransit}=creditState(p);
      if((toBook||inTransit)&&!p.awaitingInvoice&&!p.appointment&&!p.followUp)continue;
      if(['closed','transferred'].includes(p.status))continue;
      const limit=deadline(p);
      if(!limit||!d.end||(day>d.end&&!p.afterEnd)){
        add('verify',p.start,'Geldigheid controleren','service',p,1);continue;
      }
      if(limit<day){add('expired',limit,'Budgetperiode afrekenen','service',p,1);continue}
      if(p.awaitingInvoice) {
        add('invoice',p.workOn||day,'Onderhoud factureren','service',p,1);
        serviceDue=true;continue;
      }
      if(p.appointment) {
        add('appointment',p.appointment,'Uitvoering en factuur nakijken','service',p,1);
        serviceDue=true;continue;
      }
      if(p.response==='declined'){serviceDue=true;continue;}
      if(p.type==='bedrag'&&p.balance===0)continue;
      if(budgetSoon(d,p,day)||p.followUp){
        const action=budgetAction(d,p,day);
        add('budget',p.followUp||months(limit,-3),action==='Lopend'?'Onderhoudsbudget opvolgen':action,'service',p,1);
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

