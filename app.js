const API='https://site.api.espn.com/apis/site/v2/sports/basketball/nba';
const WEB='https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba';
const $=id=>document.getElementById(id);
const state={teams:[],games:[],players:[],logs:new Map(),selected:null,props:[],loaded:false};
const statNames={PTS:'points',REB:'rebounds',AST:'assists',STL:'steals',BLK:'blocks'};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function setStatus(t,ok=false){$('connection').textContent=t;$('connection').style.borderColor=ok?'#28764a':'#806b35'}
const WORKER='https://easy-dimes-proxy.kolineb0315.workers.dev';

async function get(url){
  const source=new URL(url);
  const path=source.pathname+source.search;
  const proxy=`${WORKER}/?path=${encodeURIComponent(path)}`;
  const r=await fetch(proxy,{headers:{'Accept':'application/json'}});
  if(!r.ok)throw new Error(`HTTP ${r.status}`);
  return r.json();
}
function eventDate(s){try{return new Date(s).toLocaleString([], {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}catch{return s||''}}
function flattenTeams(d){let out=[];for(const c of d.sports||[])for(const l of c.leagues||[])for(const t of l.teams||[])out.push(t.team||t);return out}
function getCompetitors(ev){return ev.competitions?.[0]?.competitors||[]}
function teamOfPlayer(p){return p.team?.abbreviation||p.team?.displayName||p.team||''}
async function loadBase(){
 setStatus('Loading ESPN…');
 try{
  const [td,sd]=await Promise.all([get(API+'/teams?limit=100'),get(API+'/scoreboard?limit=100')]);
  state.teams=flattenTeams(td).sort((a,b)=>(a.displayName||'').localeCompare(b.displayName||''));
  state.games=(sd.events||[]).sort((a,b)=>new Date(a.date)-new Date(b.date));
  $('teamFilter').innerHTML='<option value="">All NBA teams</option>'+state.teams.map(t=>`<option value="${esc(t.abbreviation)}">${esc(t.displayName||t.name)}</option>`).join('');
  renderGames(); setStatus('ESPN connected',true);state.loaded=true;
  $('dateLine').textContent=`${state.games.length} games on current scoreboard · player logs load when selected`;
  $('lastRefresh').textContent=new Date().toLocaleString();
  await loadTeamRosters();
 }catch(e){setStatus('ESPN unavailable');$('cards').innerHTML=`<div class="empty error">Could not load ESPN data (${esc(e.message)}). Try Refresh. Some public ESPN endpoints may block direct browser requests; app is ready to use when the feed is reachable.</div>`;throw e}
}
async function loadTeamRosters(){
 const cached=localStorage.getItem('ed_players');if(cached){try{state.players=JSON.parse(cached)}catch{}}
 if(!state.players.length){
  const chunks=await Promise.allSettled(state.teams.map(t=>get(`${API}/teams/${t.id}/roster`)));
  let list=[];
  chunks.forEach((r,i)=>{if(r.status!=='fulfilled')return;const team=state.teams[i];const athletes=r.value.athletes||r.value.roster||[];athletes.forEach(x=>{const a=x.athlete||x;if(a.id)list.push({...a,team:{abbreviation:team.abbreviation,displayName:team.displayName}})})});
  state.players=list;try{localStorage.setItem('ed_players',JSON.stringify(list))}catch{}
 }
 fillPlayerSelects();renderCards();
}
function fillPlayerSelects(){
 const opts=state.players.slice().sort((a,b)=>a.displayName.localeCompare(b.displayName)).map(p=>`<option value="${p.id}">${esc(p.displayName)} · ${esc(teamOfPlayer(p))}</option>`).join('');
 ['builderPlayer','predictPlayer'].forEach(id=>$(id).innerHTML='<option value="">Choose a player</option>'+opts);
}
function extractEvents(raw){
 const out=[];const seen=new Set();
 function walk(o){
  if(!o||typeof o!=='object')return;
  if(Array.isArray(o)){o.forEach(walk);return}
  if(o.eventId&&o.stats&&Array.isArray(o.stats)){const k=String(o.eventId);if(!seen.has(k)){seen.add(k);out.push(o)}}
  Object.values(o).forEach(walk);
 }walk(raw);return out;
}
function labelsFrom(raw){let labels=[];function walk(o){if(!o||typeof o!=='object')return;if(Array.isArray(o)){o.forEach(walk);return}if(Array.isArray(o.names))labels=o.names;if(Array.isArray(o.labels))labels=o.labels;Object.values(o).forEach(walk)}walk(raw);return labels}
function normalizeLog(raw){
 let events=extractEvents(raw);
 const labels=labelsFrom(raw);
 return events.map(e=>{
  const s=e.stats.map(v=>Number(v));const obj={};
  labels.forEach((l,i)=>obj[String(l).toLowerCase()]=s[i]);
  const pick=(...keys)=>{for(const k of keys){const v=obj[k.toLowerCase()];if(Number.isFinite(v))return v}return null};
  const direct=e.statistics||e;
  const stat=(key,idx)=>pick(key)??(Number.isFinite(Number(s[idx]))?Number(s[idx]):null);
  return {date:e.eventDate||e.date||e.gameDate||'',opponent:e.opponent?.abbreviation||e.opponent||'',homeAway:e.homeAway||'',PTS:stat('points',0),REB:stat('rebounds',1),AST:stat('assists',2),STL:stat('steals',3),BLK:stat('blocks',4),FG3M:pick('three pointers made','3pm','threepointfieldgoalsmade')};
 }).filter(g=>[g.PTS,g.REB,g.AST,g.STL,g.BLK].some(v=>v!==null)).sort((a,b)=>new Date(a.date)-new Date(b.date));
}
async function loadLog(id){
 if(state.logs.has(String(id)))return state.logs.get(String(id));
 const raw=await get(`${WEB}/athletes/${id}/gamelog`);
 let rows=normalizeLog(raw);
 if(!rows.length)rows=normalizeFallback(raw);
 state.logs.set(String(id),rows);return rows;
}
function normalizeFallback(raw){
 const rows=[];
 function scan(o){if(!o||typeof o!=='object')return;if(Array.isArray(o)){o.forEach(scan);return}
  const stats=o.stats||o.statistics;if(Array.isArray(stats)&&stats.length>=5){const n=stats.map(Number);rows.push({date:o.eventDate||o.date||'',PTS:n[0],REB:n[1],AST:n[2],STL:n[3],BLK:n[4],opponent:o.opponent?.abbreviation||''})}
  Object.values(o).forEach(scan)
 }scan(raw);return rows.sort((a,b)=>new Date(a.date)-new Date(b.date));
}
function valueFor(g,market){const p=g.PTS||0,r=g.REB||0,a=g.AST||0;switch(market){case'PTS':return g.PTS;case'REB':return g.REB;case'AST':return g.AST;case'STL':return g.STL;case'BLK':return g.BLK;case'PA':return g.PTS!=null&&g.AST!=null?p+a:null;case'PR':return g.PTS!=null&&g.REB!=null?p+r:null;case'RA':return g.REB!=null&&g.AST!=null?r+a:null;case'PRA':return g.PTS!=null&&g.REB!=null&&g.AST!=null?p+r+a:null;default:return null}}
function recent(rows,n){return rows.filter(x=>x.PTS!=null||x.REB!=null||x.AST!=null).slice(-n)}
function hitSummary(rows,market,line){const vals=rows.map(g=>valueFor(g,market)).filter(Number.isFinite);return {vals,hits:vals.filter(v=>v>=line).length,avg:vals.length?vals.reduce((a,b)=>a+b,0)/vals.length:0,median:vals.length?[...vals].sort((a,b)=>a-b)[Math.floor(vals.length/2)]:0}}
function renderCards(){
 const team=$('teamFilter').value,search=$('playerSearch').value.toLowerCase(),market=$('stat').value,line=Number($('line').value)||0,n=Number($('window').value);
 const list=state.players.filter(p=>(!team||teamOfPlayer(p)===team)&&p.displayName.toLowerCase().includes(search)).slice(0,80);
 if(!list.length){$('cards').innerHTML='<div class="empty">No players found. Check the team filter or search another name.</div>';return}
 $('cards').innerHTML=list.map(p=>{
  const rows=state.logs.get(String(p.id))||[];const sum=hitSummary(recent(rows,n),market,line);
  const vals=sum.vals.slice(-n);const pct=vals.length?Math.round(sum.hits/vals.length*100):null;
  return `<article class="card"><div class="player-top"><div class="avatar">${esc((p.firstName||p.displayName||'?')[0]+(p.lastName||'')[0])}</div><div><div class="pname">${esc(p.displayName)}</div><div class="meta">${esc(teamOfPlayer(p))} · ${rows.length?rows.length+' logged games':'Log not loaded'}</div></div><div class="metric"><strong>${pct===null?'—':pct+'%'}</strong><div class="meta">${sum.hits}/${vals.length} hits</div></div></div><div class="meta" style="margin-top:12px"><b style="color:var(--gold)">${line}+ ${market}</b> · Last ${n} games</div><div class="hitrow">${Array.from({length:n},(_,i)=>{const v=vals[i];return `<div class="hit ${v==null?'na':v>=line?'yes':'no'}" title="${v==null?'No data':v}">${v==null?'·':Number.isInteger(v)?v:v.toFixed(1)}</div>`}).join('')}</div><div class="foot"><span>Oldest</span><span>${rows.length?'Newest game '+eventDate(rows[rows.length-1].date):'Tap Load log'}</span></div><div class="row-actions"><button class="btn" data-load="${p.id}">Load / view log</button><span class="pill">${sum.avg?`Avg ${sum.avg.toFixed(1)}`:'No stat data yet'}</span></div></article>`
 }).join('');
 $('cards').querySelectorAll('[data-load]').forEach(b=>b.onclick=()=>selectPlayer(b.dataset.load));
}
async function selectPlayer(id){
 const p=state.players.find(x=>String(x.id)===String(id));if(!p)return;state.selected=p;document.querySelector('[data-tab="players"]').click();
 $('playerDetail').innerHTML='<div class="empty">Loading game log…</div>';
 try{const rows=await loadLog(id);renderCards();renderPlayerDetail(p,rows)}catch(e){$('playerDetail').innerHTML=`<div class="empty error">Unable to load this game log: ${esc(e.message)}</div>`}
}
function renderPlayerDetail(p,rows){
 const market=$('stat').value,line=Number($('line').value)||0,n=Number($('window').value),r=recent(rows,n),s=hitSummary(r,market,line);
 $('playerDetail').innerHTML=`<div class="player-top"><div class="avatar">${esc((p.firstName||p.displayName||'?')[0]+(p.lastName||'')[0])}</div><div><div class="pname">${esc(p.displayName)}</div><div class="meta">${esc(teamOfPlayer(p))} · ESPN athlete ID ${p.id}</div></div></div><div class="stats"><div class="statbox"><b>${s.avg.toFixed(1)}</b><small>Last ${n} avg ${market}</small></div><div class="statbox"><b>${s.hits}/${s.vals.length}</b><small>Line hits</small></div><div class="statbox"><b>${s.vals.length?Math.round(s.hits/s.vals.length*100):0}%</b><small>Hit rate</small></div><div class="statbox"><b>${s.median.toFixed(1)}</b><small>Median</small></div></div><div class="table-wrap" style="margin-top:15px"><table class="data-table"><thead><tr><th>Date</th><th>Opponent</th><th>PTS</th><th>REB</th><th>AST</th><th>STL</th><th>BLK</th><th>PA</th><th>PR</th><th>RA</th><th>PRA</th></tr></thead><tbody>${rows.slice(-20).reverse().map(g=>`<tr><td>${eventDate(g.date)}</td><td>${esc(g.opponent||'—')}</td>${['PTS','REB','AST','STL','BLK'].map(k=>`<td>${g[k]??'—'}</td>`).join('')}<td>${valueFor(g,'PA')??'—'}</td><td>${valueFor(g,'PR')??'—'}</td><td>${valueFor(g,'RA')??'—'}</td><td>${valueFor(g,'PRA')??'—'}</td></tr>`).join('')}</tbody></table></div>`;
}
function renderGames(){
 const events=state.games.slice(0,30);$('games').innerHTML=events.length?events.map(ev=>{const c=getCompetitors(ev),away=c.find(x=>x.homeAway==='away')?.team,home=c.find(x=>x.homeAway==='home')?.team;return `<div class="card"><div class="meta">${eventDate(ev.date)} · ${esc(ev.status?.type?.detail||'Scheduled')}</div><div style="display:flex;justify-content:space-between;gap:10px;margin-top:12px"><b>${esc(away?.displayName||'Away')}</b><strong style="color:var(--gold)">vs</strong><b>${esc(home?.displayName||'Home')}</b></div><div class="meta" style="margin-top:9px">${esc(ev.name||'NBA matchup')}</div></div>`}).join(''):'<div class="empty">No games on ESPN scoreboard feed right now.</div>';
}
function opponentNext(p){
 const teamId=p.team?.id;const teamAbbr=teamOfPlayer(p);
 for(const ev of state.games){const c=getCompetitors(ev);const match=c.find(x=>x.team?.abbreviation===teamAbbr);if(match){const opp=c.find(x=>x!==match);return {event:ev,opponent:opp?.team,homeAway:match.homeAway}}}return null;
}
async function predict(){
 const id=$('predictPlayer').value,p=state.players.find(x=>String(x.id)===id);if(!p){$('predictionResult').innerHTML='<p class="error">Select a player first.</p>';return}
 const market=$('predictStat').value,line=Number($('predictLine').value);
 $('predictionResult').innerHTML='<p>Loading game log and matchup…</p>';
 try{
  const rows=await loadLog(id),last10=recent(rows,10),last5=recent(rows,5),all=rows.map(g=>valueFor(g,market)).filter(Number.isFinite),v10=last10.map(g=>valueFor(g,market)).filter(Number.isFinite),v5=last5.map(g=>valueFor(g,market)).filter(Number.isFinite);
  const avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
  const a10=avg(v10),a5=avg(v5),season=avg(all),projection=a10==null?null:(a5==null?a10:a10*.65+a5*.35);
  const hits=v10.filter(v=>v>=line).length,rate=v10.length?hits/v10.length:null,match=opponentNext(p);
  const label=rate==null?'Insufficient sample':rate>=.8?'Strong recent hit rate':rate>=.6?'Positive recent hit rate':rate>=.4?'Mixed recent results':'Low recent hit rate';
  $('predictionResult').innerHTML=`<div class="stats"><div class="statbox"><b>${projection==null?'—':projection.toFixed(1)}</b><small>Projected ${market}</small></div><div class="statbox"><b>${rate==null?'—':Math.round(rate*100)+'%'}</b><small>Last 10 hit rate</small></div><div class="statbox"><b>${a5==null?'—':a5.toFixed(1)}</b><small>Last 5 average</small></div><div class="statbox"><b>${season==null?'—':season.toFixed(1)}</b><small>Loaded log average</small></div></div><div class="card" style="margin-top:12px"><b>${esc(p.displayName)} · ${market}</b><p style="color:var(--gold);font-size:22px;font-weight:900;margin:5px 0">${projection==null?'No projection':projection.toFixed(1)+' projected vs '+line+' line'}</p><p>${label} · ${hits}/${v10.length} last-10 games reached ${line}+</p><p class="meta">${match?`Next listed game: ${esc(match.event.name)} · ${match.homeAway==='home'?'Home':'Away'} vs ${esc(match.opponent?.displayName||'opponent')} · ${eventDate(match.event.date)}`:'No upcoming game found on the current scoreboard.'}</p><p class="meta">Model: 65% last-10 average + 35% last-5 average. Hit rate is historical frequency, not a calibrated probability. Opponent adjustment is not applied unless opponent-specific game logs are reliably available.</p></div>`;
 }catch(e){$('predictionResult').innerHTML=`<p class="error">Prediction unavailable: ${esc(e.message)}</p>`}
}
function renderProps(){$('propList').innerHTML=state.props.length?state.props.map((p,i)=>`<div class="prop"><strong>${esc(p.name)}</strong> · ${p.stat} ${p.line}+ <button data-remove="${i}" style="background:none;border:0;color:#ff9999">×</button></div>`).join(''):'<span class="meta">No selections yet.</span>';$('propList').querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{state.props.splice(Number(b.dataset.remove),1);renderProps()})}
document.querySelectorAll('.tab').forEach(b=>b.onclick=()=>{document.querySelectorAll('.tab').forEach(x=>x.classList.toggle('active',x===b));['consistency','players','matchups','builder','predictor'].forEach(id=>$(id).classList.toggle('hide',id!==b.dataset.tab))});
['teamFilter','playerSearch','stat','line','window'].forEach(id=>$(id).addEventListener('input',()=>{renderCards();if(state.selected){const rows=state.logs.get(String(state.selected.id))||[];renderPlayerDetail(state.selected,rows)}}));
$('refresh').onclick=()=>{state.logs.clear();state.players=[];localStorage.removeItem('ed_players');loadBase().catch(()=>{})};
$('addProp').onclick=()=>{const p=state.players.find(x=>String(x.id)===$('builderPlayer').value);if(!p)return alert('Choose a player');state.props.push({name:p.displayName,stat:$('builderStat').value,line:Number($('builderLine').value)});renderProps()};
$('clearProps').onclick=()=>{state.props=[];renderProps()};
$('runPrediction').onclick=predict;
renderProps();loadBase().catch(()=>{});
/* This is an add-on patch for the current Easy Dimes app.js. */

/* Easy Dimes: daily scoreboard + real game-summary player logs.
   This override keeps the existing interface and replaces the blocked gamelog endpoint. */
const ED_SEASON_START = '20261001';
const ED_MAX_PARALLEL = 4;
const ED_SLEEP = ms => new Promise(resolve => setTimeout(resolve, ms));

function edDateKey(d) {
  return `${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}`;
}
function edDates(start, end) {
  const out = [];
  const d = new Date(`${start.slice(0,4)}-${start.slice(4,6)}-${start.slice(6,8)}T12:00:00`);
  const last = new Date(`${end.slice(0,4)}-${end.slice(4,6)}-${end.slice(6,8)}T12:00:00`);
  while (d <= last) { out.push(edDateKey(d)); d.setDate(d.getDate()+1); }
  return out;
}
async function edPool(items, limit, task) {
  let next = 0;
  const workers = Array.from({length:Math.min(limit,items.length)}, async () => {
    while (next < items.length) {
      const index = next++;
      await task(items[index], index);
    }
  });
  await Promise.all(workers);
}
function edReadCache(key) {
  try { const value=localStorage.getItem(key); return value ? JSON.parse(value) : null; } catch { return null; }
}
function edWriteCache(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}
async function edScoreboard(date) {
  const key=`ed_score_${date}`;
  const cached=edReadCache(key);
  if (cached) return cached;
  const data=await get(`${API}/scoreboard?dates=${date}&limit=100`);
  const events=Array.isArray(data.events)?data.events:[];
  edWriteCache(key,events);
  return events;
}
function edCompleted(ev) {
  return ev?.competitions?.[0]?.status?.type?.completed === true ||
         ev?.status?.type?.completed === true;
}
function edStatsFromSummary(summary, playerId) {
  const rows=[];
  const competitors=summary.header?.competitions?.[0]?.competitors ||
                    summary.boxscore?.teams || [];
  const playerGroups=summary.boxscore?.players || [];
  for (const group of playerGroups) {
    const team=group.team || {};
    const names=group.names || group.labels || [];
    const statGroup=(group.statistics || [])[0];
    const statNames=statGroup?.names || names;
    for (const item of statGroup?.athletes || group.athletes || []) {
      const athlete=item.athlete || {};
      if (String(athlete.id)!==String(playerId) || item.didNotPlay) continue;
      const values=item.stats || [];
      const raw={};
      statNames.forEach((name,i)=>{ raw[String(name).toUpperCase()]=values[i]; });
      const number=(...keys)=>{
        for (const k of keys) {
          const v=raw[k];
          if (v!==undefined && v!==null && v!=='' && Number.isFinite(Number(v))) return Number(v);
        }
        return null;
      };
      const comp=competitors.find(c=>String(c.team?.id)===String(team.id));
      const opponent=competitors.find(c=>String(c.team?.id)!==String(team.id));
      const event=summary.header?.competitions?.[0] || summary.gameInfo || {};
      rows.push({
        date:event.date || summary.header?.competitions?.[0]?.date || '',
        opponent:opponent?.team?.abbreviation || opponent?.team?.displayName || '',
        homeAway:comp?.homeAway || '',
        PTS:number('PTS','POINTS'),
        REB:number('REB','REBOUNDS'),
        AST:number('AST','ASSISTS'),
        STL:number('STL','STEALS'),
        BLK:number('BLK','BLOCKS'),
        MIN:raw.MIN || raw.MINUTES || ''
      });
    }
  }
  return rows;
}
async function edSummary(eventId) {
  const key=`ed_box_${eventId}`;
  const cached=edReadCache(key);
  if (cached) return cached;
  const data=await get(`${API}/summary?event=${encodeURIComponent(eventId)}`);
  edWriteCache(key,data);
  return data;
}
async function loadLog(id) {
  const cacheKey=`ed_playerlog_${id}_${ED_SEASON_START}`;
  const cached=edReadCache(cacheKey);
  if (cached && Array.isArray(cached) && cached.length) {
    state.logs.set(String(id),cached);
    return cached;
  }
  const player=state.players.find(p=>String(p.id)===String(id));
  if (!player) throw new Error('Player not found in roster.');
  const teamId=player.team?.id;
  const teamAbbr=teamOfPlayer(player);
  if (!teamId && !teamAbbr) throw new Error('Player team is unavailable in the roster feed.');

  const today=edDateKey(new Date());
  const dates=edDates(ED_SEASON_START,today);
  const eventMap=new Map();
  let done=0;
  setStatus(`Finding ${player.displayName}'s games…`);
  await edPool(dates,ED_MAX_PARALLEL,async date=>{
    const events=await edScoreboard(date);
    for (const ev of events) {
      if (!edCompleted(ev)) continue;
      const competitors=getCompetitors(ev);
      const onTeam=competitors.some(c =>
        (teamId && String(c.team?.id)===String(teamId)) ||
        (!teamId && c.team?.abbreviation===teamAbbr)
      );
      if (onTeam && ev.id) eventMap.set(String(ev.id),ev);
    }
    done++;
    if (done%12===0 || done===dates.length) setStatus(`Finding games… ${done}/${dates.length} dates`);
  });

  const events=[...eventMap.values()].sort((a,b)=>new Date(a.date)-new Date(b.date));
  if (!events.length) throw new Error('No completed team games were found for this season.');
  const rows=[];
  let fetched=0;
  await edPool(events,ED_MAX_PARALLEL,async ev=>{
    // A short pause reduces burst pressure on ESPN's public endpoint.
    await ED_SLEEP(100);
    const summary=await edSummary(ev.id);
    const playerRows=edStatsFromSummary(summary,id);
    for (const row of playerRows) rows.push({...row,date:row.date||ev.date});
    fetched++;
    if (fetched%5===0 || fetched===events.length)
      setStatus(`Reading box scores… ${fetched}/${events.length}`);
  });
  rows.sort((a,b)=>new Date(a.date)-new Date(b.date));
  if (!rows.length) throw new Error('No player box-score entries found. The player may have changed teams or ESPN may have returned incomplete summaries.');
  state.logs.set(String(id),rows);
  edWriteCache(cacheKey,rows);
  setStatus('ESPN connected · player history loaded',true);
  return rows;
}
/* Easy Dimes: automatically load the first 10 visible player logs.
   Remaining players can still be loaded manually with their button. */

const edOriginalLoadTeamRosters = loadTeamRosters;

loadTeamRosters = async function() {
  await edOriginalLoadTeamRosters();
  await edAutoLoadFirstCards();
};

async function edAutoLoadFirstCards() {
  const buttons = [...document.querySelectorAll('#cards [data-load]')].slice(0, 10);
  if (!buttons.length) return;

  setStatus('Automatically loading the first 10 player logs…');
  let loaded = 0;

  for (const button of buttons) {
    const id = button.dataset.load;
    try {
      await loadLog(id);
      loaded++;
      renderCards();
      setStatus(`Auto-loaded ${loaded}/${buttons.length} player logs…`);
    } catch (error) {
      console.warn('Easy Dimes auto-load skipped a player:', error);
    }
  }

  setStatus(`ESPN connected · ${loaded} of ${buttons.length} player logs auto-loaded`, true);
}
/* Easy Dimes: reload the first 10 visible player logs after filtering/searching. */
let edAutoLoadGeneration = 0;
let edAutoLoadDebounce = null;

async function edAutoLoadFirstCards() {
  const generation = ++edAutoLoadGeneration;
  const buttons = [...document.querySelectorAll('#cards [data-load]')].slice(0, 10);
  if (!buttons.length) return;
  setStatus('Loading logs for the first 10 visible players…');
  let loaded = 0;
  for (const button of buttons) {
    if (generation !== edAutoLoadGeneration) return;
    try {
      await loadLog(button.dataset.load);
      if (generation !== edAutoLoadGeneration) return;
      loaded++;
      renderCards();
      setStatus(`Loaded ${loaded}/${buttons.length} visible player logs…`);
    } catch (error) {
      console.warn('Easy Dimes could not auto-load a player log:', error);
    }
  }
  if (generation === edAutoLoadGeneration) {
    setStatus(`ESPN connected · ${loaded} of ${buttons.length} visible player logs loaded`, true);
  }
}
function edScheduleVisiblePlayerLogs() {
  clearTimeout(edAutoLoadDebounce);
  edAutoLoadDebounce = setTimeout(edAutoLoadFirstCards, 300);
}
$('teamFilter').addEventListener('change', edScheduleVisiblePlayerLogs);
$('playerSearch').addEventListener('input', edScheduleVisiblePlayerLogs);
/* Easy Dimes: refresh current team rosters and load every player for a selected team.
   On All NBA Teams, keep automatic loading to 10 players to limit ESPN requests. */

async function edRefreshCurrentRosters() {
  const cached = edReadCache('ed_players');
  const freshPlayers = [];
  const teams = state.teams || [];

  await edPool(teams, 4, async team => {
    try {
      const data = await get(`${API}/teams/${team.id}/roster`);
      const athletes = data.athletes || data.roster || [];
      for (const entry of athletes) {
        const athlete = entry.athlete || entry;
        if (!athlete.id) continue;
        freshPlayers.push({
          ...athlete,
          team: {
            id: String(team.id),
            abbreviation: team.abbreviation,
            displayName: team.displayName || team.name
          }
        });
      }
    } catch (error) {
      console.warn(`Roster refresh failed for ${team.abbreviation}:`, error);
    }
  });

  if (freshPlayers.length) {
    state.players = freshPlayers;
    edWriteCache('ed_players', freshPlayers);
  } else if (Array.isArray(cached) && cached.length) {
    state.players = cached;
  }

  fillPlayerSelects();
  renderCards();
}

loadTeamRosters = async function() {
  setStatus('Refreshing current NBA team rosters…');
  await edRefreshCurrentRosters();
  await edAutoLoadFirstCards();
};

async function edAutoLoadFirstCards() {
  const generation = ++edAutoLoadGeneration;
  const buttons = [...document.querySelectorAll('#cards [data-load]')];
  const selectedTeam = $('teamFilter').value;
  const targets = selectedTeam ? buttons : buttons.slice(0, 10);

  if (!targets.length) return;
  setStatus(selectedTeam
    ? `Loading all ${targets.length} players on ${selectedTeam}…`
    : 'Loading the first 10 players across the NBA…');

  let loaded = 0;
  for (const button of targets) {
    if (generation !== edAutoLoadGeneration) return;
    try {
      await loadLog(button.dataset.load);
      if (generation !== edAutoLoadGeneration) return;
      loaded++;
      renderCards();
      setStatus(`Loaded ${loaded}/${targets.length} player logs…`);
    } catch (error) {
      console.warn('Easy Dimes could not auto-load a player log:', error);
    }
  }

  if (generation === edAutoLoadGeneration) {
    setStatus(`ESPN connected · ${loaded}/${targets.length} player logs loaded`, true);
  }
}

