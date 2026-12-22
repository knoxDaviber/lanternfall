function r(o,t){const n=o.filter(e=>e.hp<=0).length;return{chest:t?1:0,runs:n,face:n>=2?"calm":"void",wax:[1,.75,.45,0][Math.min(3,n)]}}export{r as bossLook};
