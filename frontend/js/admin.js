(function(){
  var loginView=document.getElementById('loginView'),dashboard=document.getElementById('dashboardView');
  var loginForm=document.getElementById('loginForm'),projectForm=document.getElementById('projectForm');
  var loginNotice=document.getElementById('loginNotice'),formNotice=document.getElementById('formNotice'),pageNotice=document.getElementById('pageNotice');
  var projectList=document.getElementById('projectList'),projectId=document.getElementById('projectId');
  var messageList=document.getElementById('messageList'),messageCount=document.getElementById('messageCount');
  function message(el,text,type){el.textContent=text||'';el.className='notice'+(type?' '+type:'')}
  function showDashboard(){loginView.hidden=true;dashboard.hidden=false;loadProjects();loadMessages()}
  function showLogin(){dashboard.hidden=true;loginView.hidden=false}
  async function request(url,options){
    options=options||{};options.credentials='same-origin';options.headers=Object.assign({'Content-Type':'application/json'},options.headers||{});
    var response=await fetch(url,options),payload={};try{payload=await response.json()}catch(_){}
    if(!response.ok)throw new Error(payload.error||'The request could not be completed.');
    return payload;
  }
  function make(tag,className,text){var el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=text;return el}
  function resetForm(){projectForm.reset();projectId.value='';document.getElementById('editorTitle').textContent='Add a project';document.getElementById('saveProjectButton').textContent='Add project';document.getElementById('cancelEditButton').hidden=true;message(formNotice,'','')}
  function startEdit(project){
    projectId.value=project.id;projectForm.elements.title.value=project.title||'';projectForm.elements.role.value=project.role||'';projectForm.elements.description.value=project.description||'';projectForm.elements.technologies.value=(project.technologies||[]).join(', ');projectForm.elements.image.value=project.image||'';projectForm.elements.links.value=(project.links||[]).map(function(link){return link.label+' | '+link.url}).join('\n');
    document.getElementById('editorTitle').textContent='Edit project';document.getElementById('saveProjectButton').textContent='Save changes';document.getElementById('cancelEditButton').hidden=false;message(formNotice,'','');document.getElementById('projectTitle').focus();window.scrollTo({top:0,behavior:'smooth'});
  }
  function renderProjects(projects){
    projectList.replaceChildren();document.getElementById('projectCount').textContent=String(projects.length);
    if(!projects.length){projectList.appendChild(make('p','empty-list','No projects yet. Add your first project using the form.'));return}
    projects.forEach(function(project){
      var card=make('article','managed-project'),title=make('h3','',project.title),description=make('p','',project.description);card.appendChild(title);card.appendChild(description);
      var links=make('div','managed-links');(project.links||[]).forEach(function(link){var a=make('a','',link.label);a.href=link.url;a.target='_blank';a.rel='noopener noreferrer';links.appendChild(a)});if(links.childElementCount)card.appendChild(links);
      var actions=make('div','managed-actions'),edit=make('button','','Edit'),remove=make('button','delete-button','Delete');edit.type='button';remove.type='button';edit.addEventListener('click',function(){startEdit(project)});remove.addEventListener('click',function(){deleteProject(project)});actions.appendChild(edit);actions.appendChild(remove);card.appendChild(actions);projectList.appendChild(card);
    });
  }
  function renderMessages(messages){
    messageList.replaceChildren();messageCount.textContent=String(messages.length);
    if(!messages.length){messageList.appendChild(make('p','empty-list','No messages yet. Messages sent through your contact form will appear here.'));return}
    messages.forEach(function(item){
      var card=make('article','managed-message'),top=make('div','message-top'),sender=make('div','message-sender'),name=make('h3','',item.name),email=make('a','',item.email),date=make('time','',new Date(item.created_at).toLocaleString()),body=make('p','message-body',item.message),actions=make('div','managed-actions'),remove=make('button','delete-button','Delete');
      email.href='mailto:'+item.email;email.rel='noopener noreferrer';email.setAttribute('aria-label','Email '+item.name);date.dateTime=item.created_at;
      sender.appendChild(name);sender.appendChild(email);top.appendChild(sender);top.appendChild(date);remove.type='button';remove.addEventListener('click',function(){deleteMessage(item)});actions.appendChild(remove);card.appendChild(top);card.appendChild(body);card.appendChild(actions);messageList.appendChild(card);
    });
  }
  async function loadMessages(){
    try{renderMessages(await request('/api/admin/messages',{method:'GET',headers:{}}))}
    catch(error){if(error.message.indexOf('sign in')!==-1){showLogin();return}messageList.replaceChildren(make('p','empty-list',error.message))}
  }
  async function deleteMessage(item){
    if(!window.confirm('Delete the message from “'+item.name+'”? This cannot be undone.'))return;
    try{await request('/api/admin/messages/'+encodeURIComponent(item.id),{method:'DELETE',headers:{}});await loadMessages()}
    catch(error){message(pageNotice,error.message,'error')}
  }
  async function loadProjects(){
    try{renderProjects(await request('/api/admin/projects',{method:'GET',headers:{}}));message(pageNotice,'','')}
    catch(error){if(error.message.indexOf('sign in')!==-1){showLogin();return}message(pageNotice,error.message,'error')}
  }
  async function deleteProject(project){
    if(!window.confirm('Delete “'+project.title+'”? This cannot be undone.'))return;
    try{await request('/api/admin/projects/'+encodeURIComponent(project.id),{method:'DELETE',headers:{}});message(pageNotice,'Project deleted.','success');if(projectId.value===project.id)resetForm();await loadProjects()}
    catch(error){message(pageNotice,error.message,'error')}
  }
  loginForm.addEventListener('submit',async function(event){
    event.preventDefault();message(loginNotice,'Signing in…','');
    try{await request('/api/admin/login',{method:'POST',body:JSON.stringify({password:loginForm.elements.password.value})});loginForm.reset();message(loginNotice,'','');showDashboard()}
    catch(error){message(loginNotice,error.message,'error')}
  });
  projectForm.addEventListener('submit',async function(event){
    event.preventDefault();message(formNotice,'Saving…','');
    var links=[];
    var raw=projectForm.elements.links.value.split(/\r?\n/).map(function(line){return line.trim()}).filter(Boolean);
    for(var i=0;i<raw.length;i++){var split=raw[i].split('|');if(split.length<2){message(formNotice,'Write each link as: Label | https://...','error');return}links.push({label:split.shift().trim(),url:split.join('|').trim()})}
    var body={title:projectForm.elements.title.value,role:projectForm.elements.role.value,description:projectForm.elements.description.value,image:projectForm.elements.image.value,technologies:projectForm.elements.technologies.value.split(',').map(function(x){return x.trim()}).filter(Boolean),links:links};
    var id=projectId.value;
    try{await request(id?'/api/admin/projects/'+encodeURIComponent(id):'/api/admin/projects',{method:id?'PUT':'POST',body:JSON.stringify(body)});resetForm();message(pageNotice,id?'Project updated.':'Project added.','success');await loadProjects()}
    catch(error){message(formNotice,error.message,'error')}
  });
  document.getElementById('clearFormButton').addEventListener('click',resetForm);
  document.getElementById('cancelEditButton').addEventListener('click',resetForm);
  document.getElementById('refreshMessagesButton').addEventListener('click',loadMessages);
  document.getElementById('logoutButton').addEventListener('click',async function(){try{await request('/api/admin/logout',{method:'POST'});showLogin()}catch(error){message(pageNotice,error.message,'error')}});
  request('/api/admin/session',{method:'GET',headers:{}}).then(showDashboard).catch(showLogin);
})();

