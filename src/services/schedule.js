import {DateTime} from 'luxon';
export const ZONE='America/Sao_Paulo';
export function parseRule(days,time){
 const weekdays=[...new Set(days.split(',').map(s=>Number(s.trim())))].sort();
 if(!days.trim()||weekdays.some(d=>!Number.isInteger(d)||d<1||d>7))throw new Error('Dias: 1=segunda até 7=domingo, separados por vírgula.');
 if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw new Error('Horário deve ser HH:mm, de 00:00 a 23:59.');
 return {weekdays,local_time:time,timezone:ZONE};
}
export function verified(e,now){return e.enabled&&e.region==='SA'&&e.verified_by&&e.source&&e.evidence&&new Date(e.verified_at).getTime()<=now.toMillis()&&new Date(e.valid_until).getTime()>now.toMillis()&&Boolean(e.verified_at);}
export function occurrences(e,from,to){
 const [hour,minute]=e.local_time.split(':').map(Number),result=[];
 for(let day=from.setZone(e.timezone).startOf('day');day<=to.setZone(e.timezone).startOf('day');day=day.plus({days:1})){
  if(!e.weekdays.includes(day.weekday))continue;
  const at=day.set({hour,minute,second:0,millisecond:0});if(at>=from&&at<=to)result.push(at.toUTC());
 }return result;
}
export function upcoming(events,now,days=7){return events.filter(e=>verified(e,now)).flatMap(e=>occurrences(e,now,now.plus({days})).filter(at=>at.toMillis()<new Date(e.valid_until).getTime()).map(at=>({event:e,at}))).sort((a,b)=>a.at-b.at);}
export function due(events,cfg,now){return events.filter(e=>verified(e,now)).flatMap(e=>occurrences(e,now.minus({seconds:90}).plus({minutes:cfg.lead_minutes}),now.plus({minutes:cfg.lead_minutes})).filter(at=>at>=(cfg.lead_minutes===0?now.minus({seconds:90}):now)&&at.toMillis()<new Date(e.valid_until).getTime()).map(at=>({event:e,at})));}
