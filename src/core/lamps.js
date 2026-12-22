const p=(r,t,o)=>o&&!(r||[]).includes(t)?[...r||[],t]:[...r||[]],e=r=>Array.isArray(r&&r.lamps)?r.lamps.filter(t=>typeof t=="string"):[];export{p as keepLamp,e as loadLamps};
