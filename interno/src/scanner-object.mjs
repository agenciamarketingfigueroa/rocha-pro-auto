import {SAMPLE_SIZE,foregroundAnalysis} from './scanner-vision.mjs';

const BACKGROUND=245;

// Pixel centers are shared by browser capture and offline indexing. A crop may
// extend beyond the source: neutral padding keeps an edge part centered rather
// than stretching or shifting it to fit the original frame.
function squareSample(source,n,left,top,side,size,{padding=false,opaque=false}={}) {
  const result=new Uint8ClampedArray(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    let sx=left+(x+.5)*side/size-.5,sy=top+(y+.5)*side/size-.5;
    if(!padding){sx=Math.max(0,Math.min(n-1,sx));sy=Math.max(0,Math.min(n-1,sy));}
    const x0=Math.floor(sx),y0=Math.floor(sy),dx=sx-x0,dy=sy-y0;
    const neighbors=[[x0,y0,(1-dx)*(1-dy)],[x0+1,y0,dx*(1-dy)],
      [x0,y0+1,(1-dx)*dy],[x0+1,y0+1,dx*dy]];
    const target=(y*size+x)*4;
    for(let c=0;c<(opaque?3:4);c++){
      let value=0;
      for(const [px,py,weight] of neighbors){
        if(px<0||py<0||px>=n||py>=n){value+=(c===3?255:BACKGROUND)*weight;continue;}
        const index=(py*n+px)*4,alpha=source[index+3]/255;
        value+=(opaque?source[index+c]*alpha+BACKGROUND*(1-alpha):source[index+c])*weight;
      }
      result[target+c]=value;
    }
    if(opaque)result[target+3]=255;
  }
  return result;
}

// Normalize visible framing only. This does not infer millimeters, part code,
// material, or hidden geometry. Unreliable foregrounds keep the legacy view.
export function objectSample(rgba,{size=224,margin=1.3}={}) {
  const n=Math.sqrt(rgba?.length/4);
  if(!Number.isInteger(n)||n<8||!Number.isInteger(size)||size<1||!Number.isFinite(margin)||margin<=0)return null;
  const thumbnail=squareSample(rgba,n,0,0,n,SAMPLE_SIZE);
  const quality=foregroundAnalysis(thumbnail,SAMPLE_SIZE);
  if(quality.state!=='ready'||!quality.bounds)return null;
  const [left,top,width,height]=quality.bounds;
  const side=Math.max(width,height)*margin*n;
  const x=(left+width/2)*n-side/2,y=(top+height/2)*n-side/2;
  return squareSample(rgba,n,x,y,side,size,{padding:true,opaque:true});
}
