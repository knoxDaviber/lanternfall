function u({shots:c=0,hits:n=0,heads:r=0,taken:a=0}={}){return[`ACCURACY ${c>0?Math.min(100,Math.round(n/c*100)):100}%`,`HEADSHOTS ${r}`,a?`HITS TAKEN ${a}`:"NOT TOUCHED"]}export{u as tallyLines};
