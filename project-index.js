import { t, versionCount, language } from "./language.js";
import { projects } from "./project-data.js";
import { createIndexLettering } from "./index-lettering.js";
import { interruptScrollMotion } from "./scroll-motion.js";

const clamp = (x, a=0, b=1) => Math.min(b, Math.max(a, x));
const ease = x => x*x*(3-2*x);
const fmt = n => String(n).padStart(2,"0");

// Station zero is the orbit; each subsequent station is an actual shared
// project. Orbit and every cover get one equal scroll interval and use the
// same staged spring. Scroll selects a destination; animation owns the handoff.
export function mountProjectIndex(stage) {
  const entries = projects.slice(0,6);
  const panel = stage.querySelector(".index-panel");
  if (!entries.length) { panel.hidden = stage.querySelector(".index-legend").hidden = true; return null; }
  const seq = stage.closest(".home-sequence");
  const stationCount=entries.length+1;
  seq.style.setProperty("--index-count",stationCount);
  const choices = stage.querySelector(".deck-choices"), deck = stage.querySelector(".project-deck");
  const copy = stage.querySelector(".hero-copy"), instrument = stage.querySelector(".instrument");
  const count = panel.querySelector("[data-index-count]"), title = panel.querySelector("[data-index-title]");
  const link = panel.querySelector("[data-index-link]"), cover = panel.querySelector("[data-index-cover]");
  const windowEl = cover.querySelector(".index-image-window"), plateNumber = cover.querySelector("[data-plate-number]");
  const lettering = createIndexLettering(title);
  const fine = matchMedia("(hover:hover) and (pointer:fine)");
  const reduce = matchMedia("(prefers-reduced-motion:reduce)");
  const motion = () => !reduce.matches && !document.documentElement.classList.contains("motion-paused");
  const images = entries.map(item=>{ const img=new Image(); img.alt="";img.draggable=false;img.decoding="async";img.src=item.thumbnail;return img; });
  choices.style.setProperty("--stations", entries.length+1);
  const measure = document.createElement("canvas").getContext("2d");
  let active = -1, presentedProject = -1, shown = false, raw = 0, pair = "", lastTitle = null, fromTextWidth = 0;
  let transitionFrame = 0, manual = null, expectedY = 0, hoverTimer = 0, swipe = null;
  let settled = 0, desired = 0, natural = 0, flight = null;
  let layoutKey = "";
  const peers = [panel.querySelector(".index-kicker"),link,cover];
  const adjustments = new WeakMap();

  function fitTitle() {
    if (!title.clientWidth || !measure || !title.textContent) return;
    title.style.removeProperty("font-size");
    const style = getComputedStyle(title), base = parseFloat(style.fontSize);
    measure.font = style.fontWeight+" "+style.fontSize+" "+style.fontFamily;
    const longest = Math.max(...title.textContent.split(/\s+/u).map(w=>measure.measureText(w).width+Math.max(0,w.length-1)*(parseFloat(style.letterSpacing)||0)));
    if (longest > title.clientWidth) title.style.fontSize = base*title.clientWidth/longest*.985+"px";
  }
  new ResizeObserver(([e])=>{if(e.contentRect.width!==fromTextWidth){fromTextWidth=e.contentRect.width;fitTitle();}}).observe(panel.querySelector(".index-copy"));
  document.fonts?.ready.then(fitTitle);

  function projectCaption() {
    const project = entries[presentedProject-1];
    if (!project) return;
    link.setAttribute("aria-label", t("openTitle", project));
    count.textContent = fmt(presentedProject) + " / " + fmt(entries.length) +
      (project.group ? " · " + versionCount(project.group.versions.length) : "");
  }

  function scene(from,to,phase) {
    const t = clamp(phase), moving = from!==to && t>0 && t<1;
    const blend = from===0 ? (to===0 ? 0 : t) : to===0 ? 1-t : 1;
    stage.style.setProperty("--index-blend",blend.toFixed(5));
    stage.classList.toggle("has-index-sheet",blend>0);
    shown = blend>=.5;
    stage.classList.toggle("is-inspecting",shown);
    panel.inert = !shown; copy.inert = shown; instrument.inert = blend >= .999;
    // Orbit has no project image. Its fade must use the requested project on
    // both sides, including direct jumps to covers other than project one.
    const a = Math.max(1,from || to), b = Math.max(1,to || from);
    const current = t<.5 ? from : to;
    const projectNumber = Math.max(1,current || from || to), project = entries[projectNumber-1];
    const layout = [from,to,moving,current].join(":");
    const oldPositions = layout!==layoutKey && lastTitle && motion() && from>0 && to>0 ? peers.map(n=>n.getBoundingClientRect().top) : null;
    layoutKey=layout;
    if (current!==active) {
      active = current;
      for(const [i,button] of [...choices.children].entries()){
        button.setAttribute("aria-pressed",String(i===current));button.tabIndex=i===current?0:-1;
      }
    }
    if (projectNumber!==presentedProject) {
      presentedProject=projectNumber;
      link.href = cover.href = "#projects/"+project.id;
      projectCaption();
      plateNumber.textContent = fmt(projectNumber);
    }
    const mark = from+(to-from)*t;
    choices.style.setProperty("--active-slot",mark.toFixed(5));
    // Only one title is ever readable. Its baseline rises through the shared
    // horizontal mask; on a reading hold both rectangle and lettering rest.
    const direction = to >= from ? 1 : -1;
    const wipe = moving && from>0 && to>0;
    const startTitle = entries[a-1].title, endTitle = entries[b-1].title;
    lettering.show(wipe ? endTitle : project.title, {fromText:startTitle,progress:t,direction,animate:wipe});
    const lift = wipe ? (t<.5 ? -t*2 : (1-t)*2)*14 : 0;
    title.style.setProperty("--label-rise",lift.toFixed(2)+"px");
    title.style.setProperty("--letter-alpha", wipe ? (Math.abs(t-.5)*2).toFixed(4) : "1");
    if (lastTitle!==title.textContent) {
      lastTitle=title.textContent;
      title.classList.toggle("index-title-long",lastTitle.length>18);
      fitTitle();
    }
    if (oldPositions) peers.forEach((n,i)=>{
      adjustments.get(n)?.cancel();
      const dy=oldPositions[i]-n.getBoundingClientRect().top;
      if (Math.abs(dy)>1) adjustments.set(n,n.animate([{translate:"0 "+dy+"px"},{translate:"0 0"}],{duration:580,easing:"cubic-bezier(.18,.75,.2,1)"}));
    });
    const startImage = images[a-1], endImage = images[b-1];
    const pairKey = a+":"+b;
    if (pair!==pairKey) {
      pair=pairKey;
      if(a===b) windowEl.replaceChildren(startImage);
      else windowEl.replaceChildren(startImage,endImage);
    }
    startImage.style.clipPath = "none";
    startImage.style.transform = "none";
    startImage.toggleAttribute("data-active-photo",current===a || a===b);
    if(a!==b) {
      endImage.toggleAttribute("data-active-photo",current===b);
      endImage.style.clipPath = direction>0 ? "inset(0 0 0 "+((1-t)*100).toFixed(3)+"%)" : "inset(0 "+((1-t)*100).toFixed(3)+"% 0 0)";
      endImage.style.transform = "scale("+(1+.045*(1-t)).toFixed(5)+")";
    }
  }
  function stopTween() {
    cancelAnimationFrame(transitionFrame); transitionFrame=0; flight=null;
  }
  function rest(station) {
    stopTween(); settled=desired=station; scene(station,station,1);
  }
  function turn(station) {
    desired=station;
    if (!motion() || document.hidden || stage.closest("[hidden]")) { rest(station); return; }
    if (flight) {
      // Record endpoint intent now, even if another selection arrives before
      // the next frame. A third destination must not erase a chosen reversal.
      if (station===flight.from || station===flight.to) flight.end=Number(station===flight.to);
      return; // Keep only the latest destination; never queue stages.
    }
    if (settled===station) return;
    const f = flight = {from:settled,to:station,p:0,v:0,last:performance.now(),end:1};
    function tick(now) {
      if (flight!==f) return;
      if (!motion() || document.hidden || stage.closest("[hidden]")) { rest(desired); return; }
      // Finish the handoff already underway, then go straight to the latest
      // request. A skipped station must not rewind the current animation.
      // Only explicitly selecting its source reverses the existing handoff;
      // further skipped stations retain that intentional direction.
      const redirected=desired!==f.from && desired!==f.to;
      if (!redirected) f.end=Number(desired===f.to);
      const end=f.end;
      const dt=Math.max(0, (now-f.last)/1000); f.last=now;
      const rate=redirected ? 16 : 4.7;
      const offset=f.p-end, slope=f.v+rate*offset, decay=Math.exp(-rate*dt);
      f.p=end+(offset+slope*dt)*decay; f.v=(f.v-rate*slope*dt)*decay;
      const p=ease(clamp(f.p));
      scene(f.from,f.to,p);
      if (Math.abs(f.p-end)>.014 || Math.abs(f.v)>.078) {
        transitionFrame=requestAnimationFrame(tick);
      } else {
        settled=end ? f.to : f.from; flight=null; transitionFrame=0;
        scene(settled,settled,1);
        if(desired!==settled) turn(desired);
      }
    }
    transitionFrame=requestAnimationFrame(tick);
  }
  function scrollScene(value, immediate=false) {
    // Each integer interval belongs to one station, including Orbit at zero.
    // The same small hysteresis applies at every boundary in both directions.
    natural=clamp(natural,0,entries.length);
    while(natural<entries.length && value>=natural+1.04) natural++;
    while(natural>0 && value<=natural-.04) natural--;
    if(immediate) rest(natural); else turn(natural);
  }
  function cancelHover() {
    clearTimeout(hoverTimer);
    hoverTimer=0;
  }
  function override(station) {
    cancelHover();
    manual={station};
    turn(station);
  }
  function stationAnchor(station) {
    const distance=seq.offsetHeight-stage.offsetHeight;
    if (!motion() || distance<=1) return null;
    const start=scrollY+seq.getBoundingClientRect().top-document.querySelector(".site-header").offsetHeight;
    return Math.max(0,Math.round(start+(station ? station+.5 : 0)*distance/stationCount));
  }
  function choose(index, moveFocus=false) {
    // Hover has no click/keydown event to relinquish an older wheel glide.
    // Clear that accumulator before anchoring any control-driven selection.
    interruptScrollMotion();
    const station = index+1;
    const header = document.querySelector(".site-header").offsetHeight;
    const anchor = stationAnchor(station);
    expectedY = scrollY;
    if (anchor!==null) {
      expectedY=anchor;
      // The scene is pinned at both positions. Move its document coordinate
      // directly; the selection animates only the two requested projects.
      window.scrollTo({top:expectedY,behavior:"instant"});
      expectedY=scrollY;
    } else {
      const clipped=stage.getBoundingClientRect().top-header;
      if(clipped < -1) window.scrollBy({top:clipped,behavior:"instant"});
      expectedY=scrollY;
    }
    natural=station;
    override(station);
    const button=choices.children[station];
    if(moveFocus) button.focus({preventScroll:true});
    const left=button.offsetLeft,right=left+button.offsetWidth;
    if(left<choices.scrollLeft)choices.scrollLeft=left;
    else if(right>choices.scrollLeft+choices.clientWidth)choices.scrollLeft=right-choices.clientWidth;
  }
  for (const [i, item] of [null, ...entries].entries()) {
    const index = i - 1;
    const button = document.createElement("button");
    button.type = "button";
    const number = document.createElement("span");
    number.className = "deck-number";
    number.textContent = item ? fmt(i) : "◎";
    const label = document.createElement("span");
    label.className = "deck-label";
    label.dir = "auto";
    if (item) label.textContent = item.title;
    button.append(number, label); choices.append(button);
    button.addEventListener("click", () => choose(index));
    button.addEventListener("pointerleave", cancelHover);
  }
  // WebKit can send pointermove at the same coordinates after a scroll or
  // reflow. Only real motion into a station may override keyboard or scroll.
  let pointerX, pointerY;
  window.addEventListener("pointermove", event => {
    if (event.pointerType !== "mouse" || (event.clientX === pointerX && event.clientY === pointerY)) return;
    pointerX = event.clientX;
    pointerY = event.clientY;
    if (!fine.matches || event.buttons || hoverTimer || !choices.contains(event.target)) return;
    const station = [...choices.children].indexOf(event.target.closest("button"));
    if (station < 0 || station === desired) return;
    if ((choices.contains(document.activeElement) && document.activeElement.matches(":focus-visible")) || panel.contains(document.activeElement)) return;
    hoverTimer = setTimeout(() => choose(station - 1), 110);
  }, { passive: true });
  function translateIndex() {
    cancelHover();
    projectCaption();
    [...choices.children].forEach((button, i) => {
      button.setAttribute("aria-label", i ? t("previewTitle", entries[i-1]) : t("showOrbit"));
      if (!i) button.querySelector(".deck-label").textContent = t("orbit");
    });
    fitTitle();
  }
  translateIndex();
  window.addEventListener("studio-language", translateIndex);
  choices.addEventListener("keydown", event => {
    const i = [...choices.children].indexOf(event.target);
    if (i < 0 || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "Enter" && i && (manual?.station === i || shown && active === i)) {
      if (active!==i) rest(i);
      event.preventDefault();
      link.click();
      return;
    }
    const n = choices.children.length;
    const step = language.dir === "rtl" ? -1 : 1;
    const next = {ArrowRight:(i+n+step) % n, ArrowLeft:(i+n-step) % n, Home:0, End:n-1}[event.key];
    if (next === undefined) return;
    event.preventDefault(); choose(next - 1, true);
  });
  stage.addEventListener("pointerleave", cancelHover);
  // Physical scrolling takes precedence over a delayed hover. Ignore the
  // programmatic anchor scroll generated by choosing a station itself.
  window.addEventListener("wheel", cancelHover, {capture:true,passive:true});
  window.addEventListener("touchstart", cancelHover, {passive:true});
  window.addEventListener("scroll", () => {
    if (!manual || Math.abs(scrollY-expectedY)>=2) cancelHover();
  }, {passive:true});
  // The displayed cover is also a directly scrubbable stack on a phone.
  cover.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0) return;
    swipe = {id:event.pointerId, x:event.clientX, y:event.clientY, moved:false};
  });
  cover.addEventListener("dragstart", event => event.preventDefault());
  cover.addEventListener("pointermove", event => {
    if (!swipe || event.pointerId !== swipe.id) return;
    const dx = event.clientX - swipe.x, dy = event.clientY - swipe.y;
    if (!swipe.moved) {
      if (Math.abs(dx) < 8) return;
      if (Math.abs(dx) < Math.abs(dy)) { swipe = null; return; }
      swipe.moved = true; cover.setPointerCapture(event.pointerId);
    }
    if (motion()) windowEl.style.setProperty("--scrub", Math.max(-22, Math.min(22, dx*.18))+"px");
  });
  let cancelClick = false;
  function endSwipe(event) {
    if (!swipe || event.pointerId !== swipe.id) return;
    const dx = event.clientX - swipe.x;
    cancelClick = swipe.moved && event.type === "pointerup";
    const step = (dx < 0) !== (language.dir === "rtl") ? 1 : -1;
    if (cancelClick && Math.abs(dx) > 30) choose((Math.max(0,active-1) + step + entries.length) % entries.length);
    swipe = null; windowEl.style.removeProperty("--scrub");
  }
  cover.addEventListener("pointerup",endSwipe);
  cover.addEventListener("pointercancel",endSwipe);
  cover.addEventListener("pointerdown",() => { cancelClick = false; });
  cover.addEventListener("click",event => { if (cancelClick) {event.preventDefault(); cancelClick = false;} });
  deck.hidden = false;
  scrollScene(0);
  return {
    travel(progress) {
      raw=clamp(progress)*stationCount;
      if(manual && Math.abs(scrollY-expectedY) < 2) return;
      if(manual && !motion()) return;
      manual=null;
      const offscreen=stage.getBoundingClientRect().bottom <= document.querySelector(".site-header").offsetHeight;
      scrollScene(raw,offscreen);
    },
    snapshot(sourceId) {
      const source=entries.findIndex(project=>project.id===sourceId)+1;
      const station=source || (manual?.station ?? natural);
      const state={index:station-1,indexManual:source>0 || !!manual};
      // A link may be activated while the old cover is still exiting. Back
      // must restore that clicked cover, not the newer scroll destination.
      // Align only this interrupted source to its own document interval.
      if (source && source!==natural) {
        const anchor=stationAnchor(source);
        if (anchor!==null) state.top=anchor;
      }
      return state;
    },
    restore(state) {
      stopTween(); clearTimeout(hoverTimer); manual=null;
      if (state && Number.isInteger(state.index) && (state.indexManual !== false || !motion())) {
        expectedY=scrollY; const station=clamp(state.index+1,0,entries.length);
        manual={station};natural=station;rest(station);
      } else scrollScene(raw,true);
    }
  };
}
