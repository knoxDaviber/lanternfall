const o=.3,r=.06;function e(t){if(!(t>0)||t>=.3)return 0;const n=t/.3;return Math.min(1,Math.sin(Math.PI*Math.pow(n,.5))*(1-n)*1.6)}export{r as HITSTOP,o as JOLT,e as joltCurve};
