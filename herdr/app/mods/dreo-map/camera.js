// Camera translation is in viewport pixels; graph coordinates never change
// during a gesture. A world point under the pointer stays there while zooming.
export class Camera {
  x=0; y=0; zoom=0.9; width=900; height=600; drag=null; moved=false;
  center() { return {x:this.width/2,y:this.height/2}; }
  zoomAt(next, at=this.center()) {
    next=Math.min(3,Math.max(Math.min(0.15,this.zoom),next));
    const scale=next/this.zoom;
    this.x=at.x-(at.x-this.x)*scale; this.y=at.y-(at.y-this.y)*scale; this.zoom=next;
  }
  go(point) { this.x=this.width/2-point.x*this.zoom; this.y=this.height/2-point.y*this.zoom; }
  fit(g) {
    this.zoom=Math.min(1.25,this.width/g.w,this.height/g.h)*0.94;
    this.go({x:g.w/2,y:g.h/2});
  }
  down(e) { this.moved=false; this.drag={button:e.button,at:e.position,x:this.x,y:this.y}; }
  move(e) {
    const d=this.drag;
    if (!d) return false;
    if (e.pressed_button!==d.button) { this.drag=null; return true; }
    const dx=e.position.x-d.at.x,dy=e.position.y-d.at.y;
    if (!this.moved && Math.hypot(dx,dy)<4) return false;
    this.moved=true; this.x=d.x+dx; this.y=d.y+dy; return true;
  }
  up(button) { if (this.drag?.button!==button) return false; this.drag=null; return true; }
  wheel(e) {
    const {x,y}=e.delta,mods=e.modifiers||{};
    if (mods.control || mods.platform || (e.delta_lines && !mods.shift && !x)) this.zoomAt(this.zoom*Math.exp(Math.max(-1,Math.min(1,y/220))),e.local_position);
    else if (mods.shift && !x) this.x+=y;
    else { this.x+=x; this.y+=y; }
  }
}
