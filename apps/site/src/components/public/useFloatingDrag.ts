'use client';
import { useEffect, type RefObject } from 'react';

// Shared by the music widget, Robin launcher and Robin window; controls keep their own gestures.
export function useFloatingDrag(ref:RefObject<HTMLElement | null>, key:string, handle?:string, enabled=true) {
  useEffect(()=>{
    const el=ref.current;if(!el||!enabled)return;
    const events=new AbortController(),{signal}=events;
    let position:{x:number;y:number}|null=null;
    let drag:{id:number;x:number;y:number;left:number;top:number;moved:boolean;capture:Element}|undefined;
    let suppressClick=false;
    const save=()=>{try{localStorage.setItem(key,JSON.stringify(position));}catch{}};
    const place=(left:number,top:number)=>{
      const x=Math.max(8,Math.min(left,innerWidth-el.offsetWidth-8));
      const y=Math.max(8,Math.min(top,innerHeight-el.offsetHeight-8));
      Object.assign(el.style,{position:'fixed',left:x+'px',top:y+'px',right:'auto',bottom:'auto',margin:'0'});
      position={x:x/innerWidth,y:y/innerHeight};
    };
    const restore=()=>{if(position&&el.getClientRects().length)place(position.x*innerWidth,position.y*innerHeight);};
    try{const p=JSON.parse(localStorage.getItem(key)||'null');if(p&&Number.isFinite(p.x)&&Number.isFinite(p.y))position=p;}catch{}
    restore();
    el.addEventListener('pointerdown',e=>{
      const target=e.target as Element;
      if(e.button!==0||handle&&!target.closest(handle)||!handle&&target!==el&&target.closest('button,a,input,select,textarea'))return;
      if(handle&&target.closest('button,a,input,select,textarea')&&!target.closest(handle)?.matches('button')&&target.closest('button,a,input,select,textarea')!==el)return;
      const r=el.getBoundingClientRect();drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:r.left,top:r.top,moved:false,capture:handle?target.closest(handle)!:el};suppressClick=false;

    },{signal});
    el.addEventListener('pointermove',e=>{if(!drag||drag.id!==e.pointerId)return;const x=e.clientX-drag.x,y=e.clientY-drag.y;if(!drag.moved&&Math.hypot(x,y)<5)return;drag.moved=true;drag.capture.setPointerCapture(e.pointerId);el.classList.add('is-dragging');place(drag.left+x,drag.top+y);},{signal});
    el.addEventListener('touchmove',e=>{if(drag?.moved)e.preventDefault();},{passive:false,signal});
    const finish=(e:PointerEvent)=>{if(!drag||drag.id!==e.pointerId)return;suppressClick=drag.moved;if(drag.moved)save();const capture=drag.capture;drag=undefined;el.classList.remove('is-dragging');if(suppressClick&&capture.hasPointerCapture(e.pointerId))capture.releasePointerCapture(e.pointerId);};
    el.addEventListener('pointerup',finish,{signal});el.addEventListener('pointercancel',finish,{signal});el.addEventListener('lostpointercapture',e=>{if(e.target===drag?.capture)finish(e);},{signal});
    el.addEventListener('click',e=>{if(suppressClick){e.preventDefault();e.stopImmediatePropagation();suppressClick=false;}},{capture:true,signal});
    el.addEventListener('keydown',e=>{
      if(!e.altKey)return;
      if(e.key==='Home'){e.preventDefault();position=null;for(const prop of ['position','left','top','right','bottom','margin'])el.style.removeProperty(prop);save();return;}
      if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
      e.preventDefault();const r=el.getBoundingClientRect();place(r.left+(e.key==='ArrowRight'?20:e.key==='ArrowLeft'?-20:0),r.top+(e.key==='ArrowDown'?20:e.key==='ArrowUp'?-20:0));save();
    },{signal});
    window.addEventListener('resize',restore,{signal});const observer=new ResizeObserver(restore);observer.observe(el);
    return()=>{events.abort();observer.disconnect();};
  },[ref,key,handle,enabled]);
}
