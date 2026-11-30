/* Four flat carousel faces with no time-driven rotation. Horizontal input
   rotates one shared scene, and the host can suspend all hidden work. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');

class Node {
  constructor(){
    this.dataset={};this.attributes={};this.children=[];this.listeners=new Map();this.queries=new Map();this.matches=new Set();
    const values=new Map();this.style={setProperty:(key,value)=>values.set(key,String(value)),getPropertyValue:key=>values.get(key)||'',getPropertyPriority:()=>'',removeProperty:key=>values.delete(key)};
    const classes=new Set();this.classList={add:name=>classes.add(name),remove:name=>classes.delete(name),contains:name=>classes.has(name)};
    this.offsetWidth=360;this.offsetHeight=420;
  }
  setAttribute(name,value){this.attributes[name]=String(value);}
  removeAttribute(name){delete this.attributes[name];}
  append(node){node.parent=this;this.children.push(node);}
  remove(){if(this.parent)this.parent.children.splice(this.parent.children.indexOf(this),1);}
  get firstElementChild(){return this.children[0];}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  querySelectorAll(selector){return this.queries.get(selector)||[];}
  addEventListener(name,fn){if(!this.listeners.has(name))this.listeners.set(name,[]);this.listeners.get(name).push(fn);}
  removeEventListener(name,fn){this.listeners.set(name,(this.listeners.get(name)||[]).filter(value=>value!==fn));}
  dispatchEvent(event){for(const fn of this.listeners.get(event.type)||[])fn(event);return !event.defaultPrevented;}
  contains(node){return node===this||this.children.some(child=>child.contains(node));}
  closest(selector){return selector.split(',').some(value=>this.matches.has(value.trim()))?this:this.parent?.closest(selector)||null;}
  focus(options){this.ownerDocument.focusCalls.push({node:this,options});if(!options?.preventScroll)this.ownerDocument.autoScrolls++;this.ownerDocument.activeElement=this;}
  getBoundingClientRect(){return{left:0,top:0,width:480,height:420};}
  setPointerCapture(id){this.capture=id;}
  hasPointerCapture(id){return this.capture===id;}
  releasePointerCapture(){this.capture=null;}
}
const root=new Node(),deck=new Node(),doc=new Node(),view=new Node();
deck.offsetWidth=480;
root.append(deck);doc.defaultView=view;doc.hidden=false;doc.fonts={ready:Promise.resolve()};doc.focusCalls=[];doc.autoScrolls=0;
doc.createElement=()=>create();doc.activeElement=doc;
const create=()=>{const node=new Node();node.ownerDocument=doc;return node;};
root.ownerDocument=deck.ownerDocument=doc;
function slot(parent,selector){const node=create();node.matches.add(selector);parent.append(node);parent.queries.set(selector,[node]);return node;}
root.queries.set('[data-services-deck]',[deck]);
for(const selector of['[data-services-counter]','[data-services-status]'])slot(root,selector);
const serviceIds=['web','app','motion','web-repeat'];
const positions=['active','next','rear','previous'];
const cards=serviceIds.map((id,index)=>{
  const card=create();card.matches.add('[data-service-id]');card.dataset={serviceId:id,title:id,position:positions[index]};deck.append(card);
  if(id==='web-repeat')card.dataset.servicesKind='web';
  for(const selector of['[data-services-hover]','.services-card__rotator','[data-services-side]','[data-services-front]','[data-services-back]','.services-card__image','.services-card__caption','.services-card__shadow','[data-services-select]','[data-services-flip]','[data-services-close]'])slot(card,selector);
  card.querySelector('[data-services-side]').append(create());
  for(const [control,face]of[['[data-services-flip]','[data-services-front]'],['[data-services-close]','[data-services-back]']]){
    const node=card.querySelector(control);node.remove();card.querySelector(face).append(node);
  }
  const description=slot(card.querySelector('[data-services-back]'),'.services-card__description');
  description.matches.add('[data-services-back] .services-card__description');
  return card;
});
root.queries.set('[data-service-id]',cards);
const words=serviceIds.slice(0,3).map(id=>{
  const word=create();word.dataset.servicesWord=id;root.append(word);return word;
});
root.queries.set('[data-services-word]',words);
root.queries.set('[data-services-surface]',cards.flatMap(card=>['[data-services-side]','[data-services-front]','[data-services-back]'].map(selector=>card.querySelector(selector))));
doc.querySelectorAll=selector=>selector==='[data-services]'?[root]:[];
let time=0;const raf=new Map(),timers=new Map(),observers=[],resizeObservers=[];
view.requestAnimationFrame=fn=>{const id=++view.nextFrame;raf.set(id,fn);return id;};view.nextFrame=0;
view.cancelAnimationFrame=id=>raf.delete(id);
view.setTimeout=(callback,delay)=>{const id=++view.nextFrame;timers.set(id,{callback,at:time+delay});return id;};
view.clearTimeout=id=>timers.delete(id);
const reduced=Object.assign(new Node(),{matches:false});
const fine=Object.assign(new Node(),{matches:true});
view.matchMedia=query=>query.includes('prefers-reduced-motion')?reduced:fine;
view.getSelection=()=>({isCollapsed:true});
let squircleCalls=0;
view.HeroSquircle={path(){squircleCalls++;return'M0,0';}};
const scope={window:view,document:doc,Element:Node,AbortController,performance:{now:()=>time},
  CustomEvent:class {constructor(type,options={}){Object.assign(this,{type},options);}},
  ResizeObserver:class {constructor(fn){resizeObservers.push(fn);}observe(){}disconnect(){}},
  IntersectionObserver:class {constructor(fn){this.fn=fn;observers.push(this);}observe(){}disconnect(){}}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../services.js'),'utf8'),scope);
const api=view.ServicesScreens.get(root);assert(api);assert.strictEqual(view.ServicesScreens.mount(root),api,'Mount remains idempotent');
const counter=root.querySelector('[data-services-counter]');
assert.equal(counter.textContent,'1 - 4','The first of four services is counted');
assert.deepEqual(cards.map(card=>card.dataset.position),positions,'The opposite card has its own position');
assert.equal(cards[2].querySelector('[data-services-select]').disabled,true,'The fully rear card is not a hidden tab stop');
assert.equal(squircleCalls,0,'Square card surfaces never acquire a runtime squircle clip');
assert.equal(raf.size,0,'Mounting far below the hero does not start a background clock');
api.setVisible(false);observers[0].fn([{isIntersecting:true}]);
assert.equal(raf.size,0,'A transformed tall panel intersecting behind Works stays asleep');
assert.equal(timers.size,0,'Hidden cards do not have an autoplay timer');
api.setVisible(true);assert.equal(raf.size,1);
function frame(){
  time+=1000/60;
  for(const [id,{callback,at}] of timers)if(at<=time){timers.delete(id);callback();}
  const jobs=[...raf.values()];raf.clear();for(const fn of jobs)fn(time);
}
function advance(frames){for(let index=0;index<frames;index++)frame();}
function settle(){for(let i=0;raf.size&&i<600;i++)frame();assert.equal(raf.size,0,'Spring settles without an idle RAF');}
function event(type,props={}){const e={type,target:deck,isPrimary:true,button:0,pointerId:1,pointerType:'touch',cancelable:true,defaultPrevented:false,preventDefault(){this.defaultPrevented=true;},stopPropagation(){},stopImmediatePropagation(){},...props};deck.dispatchEvent(e);return e;}
const phase=()=>Number(root.dataset.servicesPhase);
const hover=type=>event(type,{pointerType:'mouse',clientX:240,clientY:210});
settle();
const initialPhase=phase();
advance(330);
assert.equal(phase(),initialPhase,'A visible Services deck stays still without user input');
assert.equal(raf.size+timers.size,0,'An idle Services deck schedules no rotation');
const selectionSources=[];
root.addEventListener('services:change',event=>selectionSources.push(event.detail.source));
api.setScrollPhase(.25);
assert.equal(phase(),.25,'Vertical chapter progress paints an intermediate turn immediately');
assert.equal(api.activeId,'web','The nearest face stays selected below halfway');
api.setScrollPhase(.72);
assert.equal(phase(),.72,'The intermediate pose remains tied to vertical chapter progress');
assert.equal(api.activeId,'app','The next face becomes active beyond halfway');
api.setScrollPhase(.1);
assert.equal(api.activeId,'web','Reversing vertical chapter progress returns to the first face');
assert.deepEqual(selectionSources,['scroll','scroll'],'Vertical updates distinguish themselves from manual selection');
api.setScrollPhase(0);settle();
for(const id of serviceIds.slice(1)){
  api.select(id);settle();
  assert.equal(api.activeId,id,`Manual selection reaches ${id} in sequence`);
}
assert.equal(counter.textContent,'4 - 4','The duplicate has its own counter position');
assert.deepEqual(words.map(word=>word.dataset.active),['true','false','false'],'The duplicate highlights the shared web label');
const fourthPhase=phase();
hover('pointerenter');settle();
hover('pointerleave');settle();
advance(150);
assert.equal(phase(),fourthPhase,'Hover and pointer exit keep the aligned card still');
assert.equal(raf.size+timers.size,0,'Pointer exit does not schedule autoplay');
api.select('web');settle();
assert.equal(phase(),fourthPhase+1,'Selecting the first after the fourth takes the shortest forward turn');
api.setVisible(false);
const hiddenPhase=phase();
advance(150);
assert.equal(phase(),hiddenPhase,'The host stays at rest while Services is hidden');
assert.equal(raf.size+timers.size,0,'Hidden cards do not keep scheduling work');
api.setVisible(true);settle();
assert.equal(phase(),hiddenPhase,'The host stays at rest when Services returns');
reduced.matches=true;reduced.dispatchEvent({type:'change'});settle();
const reducedPhase=phase();
advance(150);
assert.equal(phase(),reducedPhase,'Reduced motion keeps the deck still');
assert.equal(reducedPhase,Math.round(reducedPhase),'Reduced motion presents a centered card');
hover('pointerenter');
reduced.matches=false;reduced.dispatchEvent({type:'change'});settle();
api.select('web');settle();assert.equal(api.activeId,'web');

const appSelect=cards[1].querySelector('[data-services-select]');
event('pointerdown',{target:appSelect,pointerType:'mouse',clientX:400,clientY:250});
assert(event('mousedown',{target:appSelect}).defaultPrevented,'Native mouse focus cannot scroll a partly visible side button into view');
event('pointerup',{target:appSelect,pointerType:'mouse',clientX:400,clientY:250});
const initialFocus=doc.focusCalls.length;
assert(event('click',{target:appSelect,detail:1}).defaultPrevented,'Handled side selection cancels the original button default');
settle();assert.equal(api.activeId,'app');
assert.equal(doc.focusCalls.length,initialFocus,'Pointer selection never focuses controls inside moving cards');
const appOpen=cards[1].querySelector('[data-services-flip]'),appClose=cards[1].querySelector('[data-services-close]');
assert(event('click',{target:appOpen,detail:1}).defaultPrevented);settle();
assert.equal(cards[1].dataset.flipped,'true');assert.equal(doc.focusCalls.length,initialFocus,'Pointer flip never moves focus into a turning face');
event('click',{target:appClose,detail:1});settle();

doc.activeElement=appOpen;
event('pointerdown',{target:appSelect,clientX:200,clientY:250});
assert.equal(doc.activeElement,deck,'An already focused moving child is parked on the stable deck without scrolling');
assert.equal(doc.focusCalls.at(-1).options.preventScroll,true);
event('pointercancel');settle();

const webSelect=cards[0].querySelector('[data-services-select]');
assert(event('click',{target:webSelect,detail:0}).defaultPrevented,'Keyboard button activation still selects a service');
settle();assert.equal(api.activeId,'web');assert.equal(doc.activeElement,cards[0].querySelector('[data-services-flip]'),'Keyboard selection transfers focus to the newly active control');
assert(event('click',{target:cards[0].querySelector('[data-services-flip]'),detail:0}).defaultPrevented);
settle();assert.equal(doc.activeElement,cards[0].querySelector('[data-services-close]'),'Keyboard flip reaches the opposite accessible control');

const description=cards[0].querySelector('[data-services-back]').querySelector('.services-card__description');
assert.equal(event('mousedown',{target:description}).defaultPrevented,false,'Description text retains native selection');
event('pointerdown',{target:description,clientX:150,clientY:200});
assert.equal(event('pointermove',{target:description,clientX:70,clientY:198}).defaultPrevented,false,'Dragging selected description text is not hijacked by the orbit');
event('pointercancel');settle();
const link=create();link.matches.add('a');description.append(link);
event('pointerdown',{target:link,clientX:150,clientY:200});
assert.equal(event('mousedown',{target:link}).defaultPrevented,false);
assert.equal(event('click',{target:link,detail:1}).defaultPrevented,false,'Links and editable controls keep their native actions');
const priorSelection=view.getSelection;
view.getSelection=()=>({isCollapsed:false,toString:()=> 'selected text',anchorNode:description});
assert.equal(event('click',{target:description,detail:1}).defaultPrevented,false,'Finishing text selection does not flip a card');
view.getSelection=priorSelection;
api.flip(false);settle();doc.activeElement=doc;
event('pointerdown',{clientX:200,clientY:300});
assert.equal(event('pointermove',{clientX:198,clientY:200}).defaultPrevented,false,'Vertical touch belongs to document scrolling');
event('pointercancel');settle();assert.equal(api.activeId,'web');
function swipe({dx,duration=600,pointerType='touch',pause=0,releaseDx=dx,cancel=null}){
  event('pointerdown',{pointerType,clientX:250,clientY:250});
  time+=duration;
  assert(event('pointermove',{pointerType,clientX:250+dx,clientY:248}).defaultPrevented,'Horizontal intent belongs to the carousel');
  time+=pause;
  if(cancel==='lostpointercapture')deck.releasePointerCapture(1);
  event(cancel||'pointerup',{pointerType,clientX:250+releaseDx,clientY:248});
}
for(const pointerType of['mouse','touch']){
  api.select('web');settle();
  swipe({pointerType,dx:-132});settle();
  assert.equal(api.activeId,'web',`${pointerType}: a slow drag below halfway returns to the current card`);
  swipe({pointerType,dx:-135});settle();
  assert.equal(api.activeId,'app',`${pointerType}: an exact halfway drag advances to the next card`);
  swipe({pointerType,dx:135});settle();
  assert.equal(api.activeId,'web',`${pointerType}: the opposite halfway tie also commits`);
  swipe({pointerType,dx:135});settle();
  assert.equal(api.activeId,'web-repeat',`${pointerType}: swiping backward from the first wraps to the fourth`);
  swipe({pointerType,dx:-135});settle();
  assert.equal(api.activeId,'web',`${pointerType}: swiping forward from the fourth wraps to the first`);
  swipe({pointerType,dx:-28,duration:35});
  assert.equal(api.activeId,'app',`${pointerType}: a short fast flick completes the next step`);
  assert(event('click',{target:appOpen,detail:1}).defaultPrevented,'The immediate compatibility click after a flick is suppressed');
  assert.equal(cards[1].dataset.flipped,'false','A flick never also flips the card');settle();
  swipe({pointerType,dx:28,duration:35});settle();
  assert.equal(api.activeId,'web',`${pointerType}: a short fast flick works in the opposite direction`);
  swipe({pointerType,dx:-28,duration:600});settle();
  assert.equal(api.activeId,'web',`${pointerType}: the same short movement made slowly does not commit`);
  swipe({pointerType,dx:-28,duration:35,pause:120});settle();
  assert.equal(api.activeId,'web',`${pointerType}: holding after a short flick expires its release velocity`);
  swipe({pointerType,dx:-15,duration:10});settle();
  assert.equal(api.activeId,'web',`${pointerType}: tiny fast movement cannot trigger a flick`);
  swipe({pointerType,dx:-70,releaseDx:-40,pause:35});settle();
  assert.equal(api.activeId,'web',`${pointerType}: a quick reversal cannot count as a flick in the displacement direction`);
  swipe({pointerType,dx:-170,cancel:'pointercancel'});settle();
  assert.equal(api.activeId,'web',`${pointerType}: cancellation does not commit a drag beyond halfway`);
  swipe({pointerType,dx:-170,cancel:'lostpointercapture'});settle();
  assert.equal(api.activeId,'web',`${pointerType}: losing capture restores the original destination`);
  swipe({pointerType,dx:-100,duration:600,releaseDx:-140,pause:300});settle();
  assert.equal(api.activeId,'app',`${pointerType}: final release coordinates can cross halfway after the last move`);
  api.select('web');settle();
  swipe({pointerType,dx:-150,releaseDx:-120,pause:300});settle();
  assert.equal(api.activeId,'web',`${pointerType}: retreating below halfway before release cancels the pending step`);
  swipe({pointerType,dx:-15,duration:600,releaseDx:-35,pause:20});settle();
  assert.equal(api.activeId,'app',`${pointerType}: a quick final release sample can complete a short flick`);
}
api.select('web');settle();
for(const card of cards){card.offsetWidth=250;card.offsetHeight=310;}
for(const resize of resizeObservers)resize();settle();
assert.equal(squircleCalls,0,'Phone resizing keeps card corners square');
swipe({dx:-90});settle();
assert.equal(api.activeId,'web','A phone drag just below halfway returns');
swipe({dx:-94});settle();
assert.equal(api.activeId,'app','A phone drag just beyond halfway commits');
swipe({dx:28,duration:35});settle();
assert.equal(api.activeId,'web','The same short fast flick works with phone geometry');
for(const card of cards){card.offsetWidth=360;card.offsetHeight=420;}
for(const resize of resizeObservers)resize();settle();
swipe({dx:-135});settle();assert.equal(api.activeId,'app');
assert(api.flip(true));settle();assert.equal(cards[1].dataset.flipped,'true');
assert.equal(cards[1].querySelector('[data-services-front]').inert,true);
assert.equal(cards[1].querySelector('[data-services-back]').inert,false);
assert(event('keydown',{key:'Home',target:deck}).defaultPrevented,'Focused Home belongs only to the carousel');
settle();assert.equal(api.activeId,'web');
assert(event('keydown',{key:'End',target:deck}).defaultPrevented,'Focused End belongs only to the carousel');
settle();assert.equal(api.activeId,'web-repeat');assert.equal(counter.textContent,'4 - 4');
assert(event('keydown',{key:'ArrowRight',target:deck}).defaultPrevented);
settle();assert.equal(api.activeId,'web','Right from the last card wraps forward');
assert(event('keydown',{key:'ArrowLeft',target:deck}).defaultPrevented);
settle();assert.equal(api.activeId,'web-repeat','Left from the first card wraps backward');
api.select('motion');assert(raf.size);api.setVisible(false);assert.equal(raf.size,0,'Leaving Services suspends an in-flight spring immediately');
api.setVisible(true);hover('pointerenter');settle();assert.equal(api.activeId,'motion');
assert.equal(doc.autoScrolls,0,'Every explicit focus transfer opts out of page scrolling');
assert(doc.focusCalls.every(call=>call.options?.preventScroll),'All pointer and keyboard focus transfers preserve page position');
assert.equal(view.listeners.get('wheel'),undefined,'The module adds no global wheel interception');
assert.equal(deck.listeners.get('wheel'),undefined,'The module adds no deck wheel interception');
api.destroy();assert.equal(raf.size+timers.size,0);assert.equal(view.ServicesScreens.get(root),undefined);
console.log('Services module checks passed: four-card count and wrap, vertical scrubbing, no autoplay, reduced and hidden motion, square surfaces, mouse/touch halfway snap and fast flicks, release samples/cancellation, phone resize, stable focus, native vertical/text/link gestures and inert sides.');
