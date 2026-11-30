(function(){
  var h=document.getElementById('name'),dl=[.9,2.0,2.7];
  h.classList.add('name-prepare');
  Array.prototype.forEach.call(h.querySelectorAll('.wd'),function(w,k){
    var t=w.textContent;w.textContent='';
    t.split('').forEach(function(ch,i){var s=document.createElement('span');s.className='c';s.style.setProperty('--fr',k==1?'25deg':'-25deg');s.style.setProperty('--d',(dl[k]+i*.09)+'s');s.textContent=ch;s.setAttribute('aria-hidden','true');w.appendChild(s)});
  });
  window.requestAnimationFrame(function(){
    var gx=innerWidth/2,gy=innerHeight*.42;
    h.querySelectorAll('.c').forEach(function(c){var r=c.getBoundingClientRect(),dx=gx-(r.left+r.width/2),dy=gy-(r.top+r.height/2);c.style.setProperty('--launch-x',dx+'px');c.style.setProperty('--launch-y',dy+'px');c.style.setProperty('--trail-angle',(Math.atan2(-dy,-dx)*180/Math.PI)+'deg')});
    h.classList.remove('name-prepare');
  });
  var ready=false,opened=false;
  var hero=document.getElementById('top'),fl=document.getElementById('flare'),st=document.getElementById('streak');
  function ig(el){el.classList.remove('on');void el.offsetWidth;el.classList.add('on')}
  setTimeout(function(){ig(st)},300);
  setTimeout(function(){h.classList.add('join')},4300);
  setTimeout(function(){ig(fl);ig(st)},5000);
  setTimeout(function(){hero.classList.add('reveal')},5300);
  setTimeout(function(){h.classList.add('ready');ready=true;document.getElementById('hint').classList.add('on')},7600);
  function burst(x,y){for(var k=0;k<20;k++){var d=document.createElement('div'),a=Math.random()*6.28,m=60+Math.random()*130;d.className='burst';d.style.left=x+'px';d.style.top=y+'px';d.style.setProperty('--x',Math.cos(a)*m+'px');d.style.setProperty('--y',Math.sin(a)*m+'px');document.body.appendChild(d);(function(n){setTimeout(function(){n.remove()},950)})(d)}}
  document.getElementById('skipIntro').addEventListener('click',function(){
    hero.classList.add('reveal');h.classList.add('join','ready');ready=true;
    document.getElementById('hint').classList.add('on');
    var site=document.getElementById('site');site.classList.add('on');document.body.classList.remove('locked');opened=true;
    requestAnimationFrame(function(){window.scrollTo({top:innerHeight,behavior:'smooth'})});
  });  document.getElementById('hint').addEventListener('click',function(e){
    if(!ready)return;burst(e.clientX,e.clientY);
    var site=document.getElementById('site');
    setTimeout(function(){
      site.classList.add('on');document.body.classList.remove('locked');opened=true;
      requestAnimationFrame(function(){window.scrollTo({top:innerHeight,behavior:'smooth'})});
    },opened?0:500);
  });
  document.getElementById('home').addEventListener('click',function(){window.scrollTo({top:0,behavior:'smooth'})});
  var p=document.getElementById('photo');
  window.addEventListener('pointermove',function(e){p.style.transform='translate('+((e.clientX/innerWidth-.5)*-18)+'px,'+((e.clientY/innerHeight-.5)*-14)+'px)'});
  var io=new IntersectionObserver(function(en){en.forEach(function(x){if(x.isIntersecting)x.target.classList.add('in')})},{threshold:.12});
  document.querySelectorAll('.rv').forEach(function(n){io.observe(n)});
})();

(function(){
  var f=document.getElementById('contactForm');if(!f)return;
  var m=document.getElementById('formMsg');
  f.addEventListener('submit',function(e){
    e.preventDefault();m.textContent='Sending…';
    var d={name:f.name.value.trim(),email:f.email.value.trim(),message:f.message.value.trim()};
    fetch('/api/contact',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(d)})
      .then(function(r){return r.json().then(function(j){return{ok:r.ok,j:j}})})
      .then(function(x){m.textContent=x.ok?'Thank you — your message was received.':(x.j.error||'Something went wrong.');if(x.ok)f.reset()})
      .catch(function(){m.textContent='Could not reach the server. Please email me directly.'});
  });
})();

(function(){
  var grid=document.getElementById('projectGrid');
  if(!grid)return;
  function node(tag,className,text){var el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=text;return el}
  function render(projects){
    grid.replaceChildren();
    if(!projects.length){grid.appendChild(node('p','empty-projects','Projects will appear here soon.'));return}
    projects.forEach(function(project){
      var card=node('article','project-card featured-project-card');
      if(project.image){var image=node('img','project-preview');image.src=project.image;image.alt=project.title+' project preview';image.loading='lazy';card.appendChild(image)}else{var placeholder=node('div','project-preview-placeholder');placeholder.setAttribute('aria-hidden','true');placeholder.appendChild(node('span','','PROJECT'));card.appendChild(placeholder)}
      var content=node('div','project-content');
      var top=node('div','project-top');top.appendChild(node('span','','PORTFOLIO PROJECT'));top.appendChild(node('span','project-mark','↗'));content.appendChild(top);
      content.appendChild(node('h3','',project.title));
      if(project.role)content.appendChild(node('p','project-role','Role: '+project.role));
      content.appendChild(node('p','',project.description));
      if(project.technologies&&project.technologies.length){var tags=node('div','project-tags');project.technologies.forEach(function(tag){tags.appendChild(node('span','',tag))});content.appendChild(tags)}
      if(project.links&&project.links.length){var links=node('div','project-links');project.links.forEach(function(link){var a=node('a','',link.label+' ↗');a.href=link.url;a.target='_blank';a.rel='noopener noreferrer';links.appendChild(a)});content.appendChild(links)}
      card.appendChild(content);grid.appendChild(card);
    });
  }
  fetch('/api/projects').then(function(response){if(!response.ok)throw new Error('Projects unavailable');return response.json()}).then(render).catch(function(){});
})();

(function(){
  var adminLinks=document.querySelectorAll('.admin-only-link');
  if(!adminLinks.length)return;
  function updateAdminLink(){
    fetch('/api/admin/session',{credentials:'same-origin',cache:'no-store'})
      .then(function(response){adminLinks.forEach(function(link){link.hidden=!response.ok})})
      .catch(function(){adminLinks.forEach(function(link){link.hidden=true})});
  }
  updateAdminLink();
  window.addEventListener('pageshow',updateAdminLink);
  document.addEventListener('visibilitychange',function(){if(!document.hidden)updateAdminLink()});
})();
