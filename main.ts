import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import assert from 'node:assert/strict';

// Original illustration. All geometry is in final-image coordinates; rasterize at 2x.
const W = 1024, H = 1024, S = 2, N = W * S;
const pixels = new Uint8Array(N * N * 3);
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * clamp(t));
const rgb = s => s.match(/[a-f\d]{2}/gi).map(v => parseInt(v, 16));
const cream = rgb('fff5d9'), mint = rgb('a5d1b9'), ink = rgb('344b49');
let seed = 71429;
function random() { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }
function blend(x, y, color, alpha = 1) {
  const i = (y * N + x) * 3;
  for (let c = 0; c < 3; c++) pixels[i + c] = Math.round(pixels[i + c] * (1 - alpha) + color[c] * alpha);
}
function ellipse(cx, cy, rx, ry, color, alpha = 1, angle = 0) {
  const co = Math.cos(angle), si = Math.sin(angle), bound = Math.max(rx, ry) + 1;
  const x0 = Math.max(0, Math.floor((cx - bound) * S)), x1 = Math.min(N, Math.ceil((cx + bound) * S));
  const y0 = Math.max(0, Math.floor((cy - bound) * S)), y1 = Math.min(N, Math.ceil((cy + bound) * S));
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const dx = (x + .5) / S - cx, dy = (y + .5) / S - cy;
    const u = (dx * co + dy * si) / rx, v = (-dx * si + dy * co) / ry;
    if (u * u + v * v <= 1) blend(x, y, typeof color === 'function' ? color((x + .5) / S, (y + .5) / S) : color, alpha);
  }
}
function glow(cx, cy, rx, ry, color, alpha) {
  const x0 = Math.max(0, Math.floor((cx-rx)*S)), x1 = Math.min(N, Math.ceil((cx+rx)*S));
  const y0 = Math.max(0, Math.floor((cy-ry)*S)), y1 = Math.min(N, Math.ceil((cy+ry)*S));
  for (let y=y0;y<y1;y++) for(let x=x0;x<x1;x++) {
    const d=((x/S-cx)/rx)**2+((y/S-cy)/ry)**2;
    if(d<1) blend(x,y,color,alpha*(1-d)**2);
  }
}
function path(commands) {
  const points=[]; let p=[0,0];
  for (const c of commands) {
    if(c[0]==='M'||c[0]==='L') {p=[c[1],c[2]];points.push(p);}
    else if(c[0]==='C') {
      const start=p, steps=40;
      for(let i=1;i<=steps;i++){ const t=i/steps,u=1-t;
        points.push([u*u*u*start[0]+3*u*u*t*c[1]+3*u*t*t*c[3]+t*t*t*c[5],u*u*u*start[1]+3*u*u*t*c[2]+3*u*t*t*c[4]+t*t*t*c[6]]);
      } p=[c[5],c[6]];
    }
  } return points;
}
function fill(points, color, alpha=1) {
  const ymin=Math.max(0,Math.floor(Math.min(...points.map(p=>p[1]))*S));
  const ymax=Math.min(N,Math.ceil(Math.max(...points.map(p=>p[1]))*S));
  for(let y=ymin;y<ymax;y++) {
    const yy=(y+.5)/S, xs=[];
    for(let j=0,k=points.length-1;j<points.length;k=j++) {
      const a=points[k],b=points[j];
      if((a[1]>yy)!==(b[1]>yy)) xs.push(a[0]+(yy-a[1])*(b[0]-a[0])/(b[1]-a[1]));
    } xs.sort((a,b)=>a-b);
    for(let j=0;j+1<xs.length;j+=2) for(let x=Math.max(0,Math.ceil(xs[j]*S-.5));x<Math.min(N,Math.ceil(xs[j+1]*S-.5));x++)
      blend(x,y,typeof color==='function'?color((x+.5)/S,yy):color,alpha);
  }
}
const shape=(commands,color,alpha=1)=>fill(path(commands),color,alpha);
function stroke(points, width, color, alpha=1) {
  const mask=new Map(), r=width/2;
  for(let i=1;i<points.length;i++) {
    const [ax,ay]=points[i-1],[bx,by]=points[i],dx=bx-ax,dy=by-ay,d=dx*dx+dy*dy;
    for(let y=Math.max(0,Math.floor((Math.min(ay,by)-r)*S));y<Math.min(N,Math.ceil((Math.max(ay,by)+r)*S));y++)
      for(let x=Math.max(0,Math.floor((Math.min(ax,bx)-r)*S));x<Math.min(N,Math.ceil((Math.max(ax,bx)+r)*S));x++) {
        const xx=(x+.5)/S,yy=(y+.5)/S,t=clamp(((xx-ax)*dx+(yy-ay)*dy)/(d||1));
        if((xx-ax-t*dx)**2+(yy-ay-t*dy)**2<=r*r) mask.set(y*N+x,1);
      }
  }
  for(const i of mask.keys()) blend(i%N,Math.floor(i/N),color,alpha);
}
const line=(commands,width,color,alpha=1)=>stroke(path(commands),width,color,alpha);
const shade=(top,bottom,y0,y1)=>(x,y)=>mix(top,bottom,(y-y0)/(y1-y0));

// Quiet kitchen, warm light, broad wooden worktop.
for(let y=0;y<N;y++) for(let x=0;x<N;x++) {
  let color=mix(rgb('fff5df'),rgb('e6ae88'),y/N);
  const d=((x/S-510)/650)**2+((y/S-430)/660)**2;
  color=mix(color,rgb('fff9da'),.65*Math.max(0,1-d));
  const i=(y*N+x)*3; pixels.set(color.map(Math.round),i);
}
for(const [x,y,r] of [[118,224,16],[858,307,22],[155,610,12],[889,584,11],[226,108,10]]) glow(x,y,r*2,r*2,cream,.28);
line([['M',814,0],['L',814,69]],3,rgb('b68f72'),.5);
shape([['M',755,116],['C',759,52,870,52,876,116],['L',755,116]],rgb('c58e61'),.5);
ellipse(815,115,60,9,cream,.8);
glow(814,155,135,190,rgb('fff4ca'),.25);
shape([['M',0,850],['L',1024,850],['L',1024,1024],['L',0,1024]],shade(rgb('d39d70'),rgb('af7753'),850,1024));
line([['M',0,851],['C',320,847,710,850,1024,851]],4,rgb('f8d0a1'));
for(const y of [895,941,995]) line([['M',0,y],['C',250,y-9,675,y+11,1024,y-4]],1.5,rgb('875a3f'),.17);
glow(514,910,275,47,rgb('674c3b'),.45);
glow(514,914,178,25,rgb('5e483b'),.28);

// Feet and rounded enamel torso.
ellipse(438,882,52,34,rgb('405954'),1,-.12);
ellipse(586,882,52,34,rgb('405954'),1,.12);
ellipse(437,872,49,24,shade(mint,rgb('7ba991'),850,900));
ellipse(587,872,49,24,shade(mint,rgb('7ba991'),850,900));
shape([['M',394,656],['C',368,702,360,807,388,851],['C',421,900,591,904,634,855],['C',663,807,654,707,623,656]],ink);
shape([['M',398,655],['C',376,706,371,801,395,842],['C',429,886,586,888,625,846],['C',651,802,641,703,617,655]],(x,y)=>{
  const base=mix(rgb('e2edcc'),rgb('80b8a1'),(y-650)/230);
  return mix(base,rgb('fcf4d4'),.25*Math.max(0,1-((x-457)/160)**2));
});
line([['M',401,731],['C',389,771,390,807,403,829]],6,cream,.5);
ellipse(512,814,61,12,rgb('6c9f8c'),.25);
line([['M',476,814],['L',548,814]],3,rgb('e2e8c8'),.65);
ellipse(604,774,8,8,rgb('618978'));
ellipse(602,772,3,3,cream);

// Stubby raised arms, behind head and loaf.
for(const side of [-1,1]) {
  const x=512+side*150;
  ellipse(x,672,31,34,rgb('627e70'));
  line([['M',x,665],['C',512+side*218,613,512+side*215,478,512+side*196,407]],57,ink);
  line([['M',x,663],['C',512+side*218,606,512+side*211,477,512+side*196,406]],46,rgb('b4d6bd'));
  line([['M',x-side*6,650],['C',512+side*197,604,512+side*196,492,512+side*184,436]],10,cream,.7);
  ellipse(512+side*198,462,28,17,rgb('779e8c'));
  ellipse(512+side*196,455,27,17,rgb('e3e8c8'));
}

// Antenna with a glowing tip; wide, soft head.
line([['M',558,500],['C',577,479,589,470,584,450]],9,ink);
line([['M',558,498],['C',575,478,585,469,581,451]],4,rgb('ebdfb4'));
glow(582,446,28,28,rgb('fff3a2'),.6);
ellipse(582,446,13,13,rgb('df9f51'));
ellipse(579,443,9,9,rgb('fff1a2'));
ellipse(342,591,30,42,rgb('6a9887'));
ellipse(682,591,30,42,rgb('6a9887'));
ellipse(339,585,19,31,rgb('c8ddbc'));
ellipse(685,585,19,31,rgb('c8ddbc'));
const head=[['M',344,514],['C',365,460,650,454,679,515],['C',697,552,698,637,672,671],['C',630,717,392,716,351,668],['C',328,640,326,553,344,514]];
shape(head,ink);
shape([['M',350,516],['C',376,467,643,465,672,518],['C',690,554,690,631,665,664],['C',627,704,398,707,359,662],['C',338,632,334,555,350,516]],(x,y)=>{
  let c=mix(rgb('e6f0d3'),rgb('91bfa7'),(y-470)/235);
  return mix(c,cream,.26*Math.max(0,1-((x-439)/170)**2-((y-524)/125)**2));
});
line([['M',358,533],['C',379,492,448,490,482,490]],7,cream,.6);
// Inset face, big eyes looking up toward the bread.
shape([['M',386,533],['C',424,512,598,512,637,538],['C',660,558,662,619,638,646],['C',600,677,420,677,385,644],['C',363,618,364,556,386,533]],rgb('739787'));
shape([['M',390,537],['C',430,520,597,520,634,542],['C',653,562,654,616,633,640],['C',598,667,425,669,391,638],['C',372,613,372,559,390,537]],shade(rgb('f8eccf'),rgb('e9d7b4'),525,672));
for(const [x,y,angle] of [[441,582,-.08],[584,582,.08]]) {
  ellipse(x,y,36,43,rgb('b6aa8f'),1,angle);
  ellipse(x,y-3,33,40,rgb('223d3c'),1,angle);
  ellipse(x-3,y-12,24,26,rgb('132e31'));
  ellipse(x-9,y-21,11,12,rgb('fffdf2'));
  ellipse(x+13,y-5,5,5,rgb('d8eee0'));
  ellipse(x+4,y+23,16,5,rgb('57958b'),.6);
}
line([['M',409,528],['C',425,519,442,517,454,520]],6,rgb('597b6c'));
line([['M',571,520],['C',586,516,603,522,615,531]],6,rgb('597b6c'));
ellipse(400,625,24,12,rgb('e8a18b'),.75,-.08);
ellipse(626,625,24,12,rgb('e8a18b'),.75,.08);
shape([['M',482,625],['C',501,638,526,638,545,624],['C',543,669,492,673,482,625]],rgb('65483e'));
shape([['M',496,651],['C',506,639,526,639,535,651],['C',525,661,506,664,496,651]],rgb('dc8d7d'));
line([['M',481,625],['C',504,636,526,634,545,624]],3,rgb('546b59'));

// Bread: enormous left dome, flat little right tail. Proudly held as a trophy.
glow(505,440,220,35,rgb('71553b'),.2);
const loaf=[['M',275,371],['C',252,330,266,251,307,223],['C',351,184,430,196,469,226],['C',510,253,502,310,553,325],['C',606,341,675,313,719,337],['C',754,351,764,383,743,402],['C',705,436,611,413,552,421],['C',455,441,304,432,275,371]];
shape(loaf,rgb('885034'));
shape([['M',281,365],['C',261,327,274,257,313,230],['C',354,194,425,202,464,231],['C',505,259,499,317,550,333],['C',602,349,673,322,716,344],['C',748,357,754,380,735,395],['C',699,423,608,405,551,414],['C',455,433,309,424,281,365]],(x,y)=>{
  let c=mix(rgb('edb963'),rgb('a05a30'),(y-210)/215);
  c=mix(c,rgb('ffe0a0'),.35*Math.max(0,1-((x-346)/140)**2-((y-268)/90)**2));
  return c;
});
// Refinement: toasted pores and flour freckles give the crust a baked surface.
for(let i=0;i<210;i++) {
  const x=295+random()*178,y=244+random()*145;
  if(((x-381)/96)**2+((y-321)/93)**2<1)
    ellipse(x,y,.5+random()*1.8,.45+random(),i%4===0?cream:rgb('90532b'),i%4===0?.33:.17);
}
line([['M',289,290],['C',297,253,323,229,352,225]],4,rgb('ffe2a3'),.45);
// Dark baked base, pale ears of sourdough scoring.
line([['M',292,384],['C',361,426,461,420,550,406],['C',612,398,694,418,733,387]],8,rgb('8f512c'),.58);
for(const [x,y,dx] of [[310,284,30],[352,268,39],[404,274,44]]) {
  line([['M',x,y+46],['C',x-2,y+24,x+dx*.5,y+8,x+dx,y]],15,rgb('a15e30'));
  line([['M',x-5,y+39],['C',x-7,y+18,x+dx*.45,y+3,x+dx-2,y-3]],9,rgb('f8d89c'));
}
line([['M',559,359],['C',602,369,637,361,676,365]],5,rgb('b67940'),.8);
// Palms wrap over lower crust, fingers support both sides.
for(const [x,y,a] of [[306,416,-.3],[715,411,.3]]) {
  ellipse(x,y,33,25,rgb('47685d'),1,a);
  ellipse(x,y-5,31,24,shade(rgb('edf0d2'),rgb('95bda3'),y-28,y+24),1,a);
  ellipse(x+(x<512?-13:13),y-16,13,23,rgb('d4dfbd'),1,a);
  for(let i=0;i<2;i++) line([['M',x-11+i*12,y+2],['L',x-8+i*12,y+12]],2,rgb('759a86'),.7);
}
// Steam stays clear of the silhouette.
for(const [x,y] of [[341,174],[422,174],[630,296]]) {
  line([['M',x,y],['C',x+22,y-20,x-22,y-33,x-2,y-58]],6,rgb('fff8e7'),.65);
}

// Flour patches and a handprint, not a second prop.
// Broad, near-white forehead smudge survives thumbnail downsampling.
ellipse(397,503,38,13,rgb('fffdf5'),.95,-.15);
ellipse(378,509,19,10,rgb('fffdf5'),.9);
ellipse(638,615,10,5,cream,.8,.15);
ellipse(363,581,9,15,cream,.65);
ellipse(306,426,11,7,cream,.8);
ellipse(711,422,12,6,cream,.8);
ellipse(505,752,22,25,cream,.82,-.25);
for(const [x,y,a] of [[476,740,-.65],[485,721,-.3],[501,715,-.1],[518,723,.25]]) ellipse(x,y,6,16,cream,.85,a);
for(let i=0;i<95;i++) {
  const x=385+random()*244,y=700+random()*137;
  if(random()<.5) ellipse(x,y,.65+random()*2.2,.6+random()*1.5,cream,.5+random()*.4);
}
for(let i=0;i<48;i++) {
  const x=357+random()*300,y=492+random()*35;
  ellipse(x,y,.6+random()*1.6,.6+random(),cream,.7);
}
glow(385,897,104,31,cream,.38);
glow(638,896,86,24,cream,.25);
for(let i=0;i<45;i++) ellipse(350+random()*320,894+random()*36,.7+random()*2.2,.6+random(),cream,.6);
// A few falling crumbs. The one on the antenna is the only extra comic beat.
for(const [x,y,r] of [[755,442,3],[765,478,2],[741,520,2.5]]) ellipse(x,y,r,r*.7,rgb('b4773e'),1,.3);
ellipse(582,432,7,4,rgb('af7137'),1,-.2);
ellipse(580,430,4,2,rgb('efd092'));
// Keep the antenna's crumb readable in the gap beneath the slumped loaf.
assert(432-4>421 && 446+13<470);

// Box downsample: every final pixel averages four independent subpixels.
const image=Buffer.alloc(W*H*3);
for(let y=0;y<H;y++) for(let x=0;x<W;x++) for(let c=0;c<3;c++) {
  const i=(y*2*N+x*2)*3+c;
  image[(y*W+x)*3+c]=Math.round((pixels[i]+pixels[i+3]+pixels[i+N*3]+pixels[i+N*3+3])/4);
}
function paeth(a,b,c) {const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;}
const stride=W*3, raw=Buffer.alloc((stride+1)*H);
for(let y=0;y<H;y++) {
  raw[y*(stride+1)]=4;
  for(let x=0;x<stride;x++) {
    const i=y*stride+x;
    raw[y*(stride+1)+1+x]=(image[i]-paeth(x>=3?image[i-3]:0,y?image[i-stride]:0,y&&x>=3?image[i-stride-3]:0))&255;
  }
}
const table=Uint32Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
function crc32(data) {let c=0xffffffff;for(const b of data)c=table[(c^b)&255]^(c>>>8);return(c^0xffffffff)>>>0;}
function chunk(type,data) {
  const body=Buffer.concat([Buffer.from(type),data]),out=Buffer.alloc(data.length+12);
  out.writeUInt32BE(data.length,0);body.copy(out,4);out.writeUInt32BE(crc32(body),out.length-4);return out;
}
const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(W,0);ihdr.writeUInt32BE(H,4);ihdr[8]=8;ihdr[9]=2;
const png=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(raw,{level:9})),chunk('IEND',Buffer.alloc(0))]);
assert(W===1024&&H===1024&&W<=1024&&H<=1024);
assert(png.length<=1048576,`PNG too large: ${png.length}`);
assert(png.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])));
const output=process.env.MAKEFUN_OUTPUT_DIR||'/output';mkdirSync(output,{recursive:true});
writeFileSync(join(output,'entry.png'),png);
writeFileSync(join(output,'entry.txt'),'It rose. Mostly on one side.\n');
console.log(`${png.length} bytes; ${W}x${H}`);
