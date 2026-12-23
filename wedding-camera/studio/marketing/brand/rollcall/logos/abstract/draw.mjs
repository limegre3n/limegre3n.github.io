import fs from 'node:fs';
const T=Math.PI*2, f=n=>(+n.toFixed(2));
// closed smooth path through points; `sharp` marks corner indexes
export function smooth(pts,closed=true,sharp=new Set()){
  const n=pts.length,g=i=>closed?pts[(i+n)%n]:pts[Math.max(0,Math.min(n-1,i))];
  let d=`M${f(pts[0][0])} ${f(pts[0][1])}`;
  const m=closed?n:n-1;
  for(let i=0;i<m;i++){const a=g(i-1),b=g(i),c=g(i+1),e=g(i+2),k=1/6;
    const s1=sharp.has(i),s2=sharp.has((i+1)%n);
    const c1=s1?[b[0]+(c[0]-b[0])/3,b[1]+(c[1]-b[1])/3]:[b[0]+(c[0]-a[0])*k,b[1]+(c[1]-a[1])*k];
    const c2=s2?[c[0]-(c[0]-b[0])/3,c[1]-(c[1]-b[1])/3]:[c[0]-(e[0]-b[0])*k,c[1]-(e[1]-b[1])*k];
    d+=`C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(c[0])} ${f(c[1])}`;}
  return d+(closed?'Z':'');}
// ribbon: centreline function p(t), width w(t)
export function ribbon(p,w,n=90,t0=0,t1=1){const L=[],R=[];
  for(let i=0;i<=n;i++){const t=t0+(t1-t0)*i/n,e=1e-4,[x,y]=p(t),[x2,y2]=p(t+e),[x1,y1]=p(t-e);
    const dx=x2-x1,dy=y2-y1,l=Math.hypot(dx,dy),nx=-dy/l,ny=dx/l,h=w(t)/2;L.push([x+nx*h,y+ny*h]);R.push([x-nx*h,y-ny*h]);}
  const pts=[...L,...R.reverse()];return smooth(pts,true,new Set([0,n,n+1,2*n+1]));}
const svg=(body)=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${body}</svg>\n`;
const K='#111314',Y='#f8ed43',O='#f15a30',S='#bb7125',N='#fbe6a0';


// Coil of film; the loose end breaks into single frames, the last one answering in colour.
export function ripple({mono=false,small=false,dark=false,raw=false}={}){let b='';const pal=dark?[O,N,S,O,N,S,O]:[O,S,O,S,O,S,O];
  const cx=46.5,cy=49.5,a0=small?-0.62*Math.PI:-0.55*Math.PI,turns=small?1.86:2.0,r0=small?5:4.6,gap=small?17.2:14.6,W=small?10.5:9;
  const r=th=>r0+gap*Math.max(0,th)/T;
  const at=h=>[cx+r(h)*Math.cos(h+a0),cy+r(h)*Math.sin(h+a0)];
  b+=`<path d="${ribbon(t=>at(t*turns*T),()=>W,120)}"/><circle cx="${f(at(0)[0])}" cy="${f(at(0)[1])}" r="${W/2}"/>`;
  let th=turns*T;const cnt=small?4:7,L=[];
  for(let i=0;i<cnt;i++){const k=i/(cnt-1),R=r(th),g=(small?4.4+1.6*k:3+3.6*k)/R,len=(small?11.5:10.4)/R;th+=g;L.push([th,len]);th+=len;}
  L.forEach(([s,l],i)=>{b+=`<path${!mono?` fill="${pal[i]}"`:''} d="${ribbon(t=>at(s+l*t),()=>W,6)}"/>`});
  return raw?b:svg(b);}
// One stroke: curls tight, then opens wide like a voice.
export function horn({mono=false,acc=O}={}){
  const cx=41,cy=56,a0=Math.PI*0.55,tot=T*1.6,B=.7,R1=27;
  const sp=u=>{const v=Math.max(0,u),th=u*tot,R=3+(R1-3)*Math.pow(v,1.05);return[cx+R*Math.cos(th+a0),cy+R*Math.sin(th+a0)]};
  const [ex,ey]=sp(1),[e1,e2]=sp(.999),ang=Math.atan2(ey-e2,ex-e1);
  const p=t=>{if(t<=B)return sp(t/B);const s=(t-B)/(1-B)*46,k=-.012;
    return[ex+(Math.sin(ang+k*s)-Math.sin(ang))/k,ey-(Math.cos(ang+k*s)-Math.cos(ang))/k];};
  const w=t=>3.4+7.4*Math.min(1,t/B)+(t>.5?33*Math.pow((t-.5)/.5,1.9):0);
  const [tx,ty]=p(1),[ux,uy]=p(.999),ma=Math.atan2(ty-uy,tx-ux)*180/Math.PI,h=w(1)/2;
  const body=`<path d="${ribbon(p,w,150)}"/>`;
  const mouth=mono?`<ellipse cx="0" cy="0" rx="7.5" ry="${f(h)}"/><ellipse cx=".9" cy="0" rx="4.4" ry="${f(h-3.4)}" fill="#fff"/>`:`<ellipse cx="0" cy="0" rx="7.5" ry="${f(h)}" fill="${acc}"/>`;
  return svg(`<g transform="translate(50 52) rotate(-24) scale(.86) translate(-51 -49)">${mono?`<mask id="h"><rect x="-50" y="-50" width="220" height="220" fill="#fff"/><ellipse transform="translate(${f(tx)} ${f(ty)}) rotate(${f(ma)})" cx=".9" rx="4.4" ry="${f(h-3.4)}" fill="#000"/></mask><g mask="url(#h)">`:''}${body}<g transform="translate(${f(tx)} ${f(ty)}) rotate(${f(ma)})">${mono?mouth.replace(/<ellipse cx=".9".*$/,''):mouth}</g>${mono?'</g>':''}</g>`);}
function coilO(mono,dark){return `<g fill="${mono?'currentColor':dark?Y:K}" transform="translate(11.3 11) scale(.272) translate(-49 -50.5)">${ripple({mono,dark,small:true,raw:true})}</g>`;}
export function register({mono=false,dark=false,coil=false}={}){const Y2=dark?Y:O;
  const c=(k)=>mono?'currentColor':k, I=dark?N:K, hole=mono?null:1;
  const u=22,g=2.4,x0=(100-4*u-3*g)/2,y0=(100-2*u-g)/2;const P=(col,d)=>`<path fill="${c(col)}" fill-rule="evenodd" d="${d}"/>`;
  const cells=[
   // R: bowl + leg
   P(I,'M0 0H7V22H0Z')+P(O,'M8.6 0H15.2A6.4 6.4 0 0 1 15.2 12.8H8.6Z')+P(I,'M8.6 14.2L22 22H8.6Z'),
   // O: disc with an off-centre eye
   P(O,'M11 0A11 11 0 1 0 11 22A11 11 0 1 0 11 0ZM14.2 5.2A3.4 3.4 0 1 1 14.2 12A3.4 3.4 0 1 1 14.2 5.2Z'),
   // L: square bitten by a quarter circle
   P(dark?Y:K,'M0 0H6.5A15.5 15.5 0 0 0 22 15.5V22H0Z'),
   // L: bar + half disc
   P(O,'M0 0H7V22H0Z')+P(dark?Y:S,'M8.6 22A6.7 6.7 0 0 1 22 22Z'),
   // C: half disc, hollowed
   P(dark?Y:S,'M22 0H11A11 11 0 0 0 11 22H22V15.4H12.6A4.4 4.4 0 0 1 12.6 6.6H22Z'),
   // A: tent with an arch
   P(I,'M11 0L22 22H15.4A4.4 4.4 0 0 0 6.6 22H0Z'),
   // L: triangle
   P(O,'M0 0L22 22H0Z'),
   // L: quarter disc
   P(S,'M0 0A22 22 0 0 0 22 22H0Z')];
  if(coil)cells[1]=coilO(mono,dark);
  if(coil&&!mono)cells[2]=cells[2].replace(/fill="[^"]+"/,`fill="${dark?N:S}"`);
  return svg(cells.map((d,i)=>`<g transform="translate(${f(x0+(i%4)*(u+g))} ${f(y0+(i>3?u+g:0))})">${d}</g>`).join(''));}
const out={'coil':ripple(),'coil-dark':ripple({dark:true}),'coil-mono':ripple({mono:true}),'coil-small':ripple({small:true}),'coil-small-mono':ripple({small:true,mono:true}),'horn':horn(),'horn-mono':horn({mono:true}),'words':register(),'words-dark':register({dark:true}),'words-mono':register({mono:true}),'words-coil':register({coil:true}),'words-coil-dark':register({coil:true,dark:true}),'words-coil-mono':register({coil:true,mono:true})};
for(const k in out)fs.writeFileSync(new URL(`./${k}.svg`,import.meta.url),k.startsWith('words')?out[k].replace('0 0 100 100','1.6 24.6 96.8 49.4'):out[k]);
