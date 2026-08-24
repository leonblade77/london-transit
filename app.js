const map = L.map("map").setView([51.5074,-0.1278], 10.8);
L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:"© OpenStreetMap contributors"}).addTo(map);

let viaCount=0, markers=[], journeyLayer=null, networkLayers=[];
const modeButtons=[...document.querySelectorAll(".chip")];
modeButtons.forEach(b=>b.onclick=()=>b.classList.toggle("on"));

const modeNames={
 tube:"Underground",bus:"Bus",tram:"Tram",overground:"Overground",
 "elizabeth-line":"Elizabeth line",dlr:"DLR","national-rail":"National Rail",walking:"Walking"
};

function addVia(){
  viaCount++;
  const div=document.createElement("div"); div.className="via";
  div.innerHTML=`<input class="via-input" placeholder="Journey point ${viaCount}"/><button class="remove" onclick="this.parentElement.remove()">×</button>`;
  document.querySelector("#via-list").appendChild(div);
}

async function useLocation(target){
  if(!navigator.geolocation) return alert("Location is not available in this browser.");
  navigator.geolocation.getCurrentPosition(async p=>{
    const value=`${p.coords.latitude},${p.coords.longitude}`;
    document.querySelector("#"+target).value=value;
  },()=>alert("Could not get your location."));
}

function activeModes(){
  return modeButtons.filter(b=>b.classList.contains("on")).map(b=>b.dataset.mode).join(",");
}

function clearMap(){
  markers.forEach(m=>map.removeLayer(m)); markers=[];
  if(journeyLayer) map.removeLayer(journeyLayer);
  journeyLayer=null;
}

function pin(lat,lon,label,type){
  const color=type==="start"?"#1e8f5a":type==="end"?"#c73838":"#6d45c7";
  const m=L.circleMarker([lat,lon],{radius:8,weight:3,color:"#fff",fillColor:color,fillOpacity:1})
    .addTo(map).bindPopup(`<b>${label}</b>`);
  markers.push(m); return m;
}

function extractPoints(journey){
  const out=[];
  for(const leg of (journey.legs||[])){
    if(leg.path?.lineString){
      try{
        const geo=JSON.parse(leg.path.lineString);
        if(geo.coordinates) out.push(...geo.coordinates.map(c=>[c[1],c[0]]));
      }catch{}
    }
  }
  return out;
}

function renderJourney(journey, startLabel, endLabel){
  clearMap();
  const pts=extractPoints(journey);
  if(pts.length>1){
    journeyLayer=L.polyline(pts,{weight:6,opacity:.82}).addTo(map);
    map.fitBounds(journeyLayer.getBounds().pad(.12));
    pin(...pts[0],startLabel,"start"); pin(...pts[pts.length-1],endLabel,"end");
  }
  document.querySelector("#results").scrollIntoView({behavior:"smooth",block:"nearest"});
}

const TFL_KEY = localStorage.getItem("TFL_APP_KEY") || "";

async function tfl(pathname, params={}) {
  const url = new URL(`https://api.tfl.gov.uk${pathname}`);
  if (TFL_KEY) url.searchParams.set("app_key", TFL_KEY);
  Object.entries(params).forEach(([k,v]) => { if(v!==undefined && v!==null && v!=="") url.searchParams.set(k,v); });
  const r = await fetch(url);
  if (!r.ok) throw new Error(`TfL ${r.status}`);
  return r.json();
}

async function plan(){
  const start=document.querySelector("#start").value.trim();
  const end=document.querySelector("#end").value.trim();
  const vias=[...document.querySelectorAll(".via-input")].map(x=>x.value.trim()).filter(Boolean);
  if(!start||!end) return alert("Enter a start and end point.");
  const results=document.querySelector("#results");
  results.innerHTML='<div class="empty">Planning live journey…</div>';
  try{
    const stops=[start,...vias,end], all=[];
    for(let i=0;i<stops.length-1;i++){
      const data=await tfl(`/Journey/JourneyResults/${encodeURIComponent(stops[i])}/to/${encodeURIComponent(stops[i+1])}`, {mode: activeModes(), alternativeWalking:"true"});
      const journeys=data.journeys||[];
      if(!journeys.length) throw new Error(`No route found between ${stops[i]} and ${stops[i+1]}.`);
      all.push(journeys[0]);
    }
    const cards=all.map((j,i)=>{
      const legs=(j.legs||[]).map(l=>`<span class="leg">${modeNames[l.mode?.id]||l.mode?.name||"Transit"}${l.routeOptions?.[0]?.name?` · ${l.routeOptions[0].name}`:""}</span>`).join("");
      return `<div class="journey-card" onclick='renderJourney(${JSON.stringify(j)},${JSON.stringify(stops[i])},${JSON.stringify(stops[i+1])})'>
        <div class="journey-head"><div class="journey-time">${Math.round(j.duration)} min</div><div>${new Date(j.startDateTime).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})} → ${new Date(j.arrivalDateTime).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}</div></div>
        <div class="journey-meta">${stops[i]} → ${stops[i+1]} · ${j.fare?.totalCost ? "£"+(j.fare.totalCost/100).toFixed(2) : "fare varies"}</div>
        <div class="legs">${legs}</div>
      </div>`;
    }).join("");
    results.innerHTML=cards;
    renderJourney(all[0],start,end);
  }catch(e){ results.innerHTML=`<div class="empty">Could not plan this journey: ${e.message}</div>`; }
}

async function refreshStatus(){
  try{
    const data=await tfl(`/Line/Mode/tube,overground,dlr,elizabeth-line,bus,tram,national-rail/Status`, {detail:"true"});
    const el=document.querySelector("#status-list");
    const seen=new Set();
    el.innerHTML=data.map(x=>{
      const name=x.name, state=x.lineStatuses?.[0]?.statusSeverityDescription||"Unknown";
      if(seen.has(name)) return ""; seen.add(name);
      const cls=state==="Good Service"?"good":/suspend|severe|closed/i.test(state)?"bad":"warn";
      return `<div class="status ${cls}"><div class="name">${name}</div><div class="state">${state}</div></div>`;
    }).join("");
    document.querySelector("#updated").textContent=`updated ${new Date().toLocaleTimeString()}`;
  }catch(e){ document.querySelector("#updated").textContent="status unavailable"; }
}

async function loadNetwork(mode){
  clearNetwork();
  try{
    const lines = await tfl(`/Line/Mode/${encodeURIComponent(mode)}`);
    const data=[];
    for(const line of lines.slice(0, mode==="bus"?40:30)){
      try{
        const seq=await tfl(`/Line/${encodeURIComponent(line.id)}/Route/Sequence/All`);
        const coords=(seq?.stopPointSequences||[]).flatMap(s=>(s.stopPoint||[]).map(p=>[p.lat,p.lon]));
        if(coords.length>1) data.push({id:line.id,name:line.name,coords});
      }catch{}
    }
    data.forEach(line=>{
      const layer=L.polyline(line.coords,{weight:mode==="bus"?2.2:4,opacity:.55}).addTo(map);
      layer.bindTooltip(line.name,{sticky:true}); networkLayers.push(layer);
    });
  }catch(e){ alert("Network route data could not be loaded."); }
}
function clearNetwork(){ networkLayers.forEach(x=>map.removeLayer(x)); networkLayers=[]; }

refreshStatus();
setInterval(refreshStatus,30000);
