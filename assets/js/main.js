/* Smart Mind Tutors — shared interactions */
(function () {
  var burger = document.getElementById('burger'), head = document.getElementById('site-head');
  function closeMenu(){head.classList.remove('mobile-open');burger.setAttribute('aria-expanded','false');}
  if(burger && head){
    burger.addEventListener('click',function(){var open=head.classList.toggle('mobile-open');burger.setAttribute('aria-expanded',String(open));});
    head.querySelectorAll('.nav-links a').forEach(function(a){a.addEventListener('click',closeMenu);});
    document.addEventListener('keydown',function(e){if(e.key==='Escape' && head.classList.contains('mobile-open')){closeMenu();burger.focus();}});
    window.addEventListener('resize',function(){if(innerWidth>1000)closeMenu();});
  }
  var reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var rot=document.querySelectorAll('.rotator span');
  if(rot.length && !reduce){
    var i=0;setInterval(function(){rot[i].classList.remove('in');i=(i+1)%rot.length;rot[i].classList.add('in');},2200);
  }
  var reveals=document.querySelectorAll('.reveal');
  if(reveals.length && 'IntersectionObserver' in window && !reduce){
    document.documentElement.classList.add('js');
    var io=new IntersectionObserver(function(entries){entries.forEach(function(e){if(e.isIntersecting){e.target.classList.add('show');io.unobserve(e.target);}});},{threshold:0.08});
    reveals.forEach(function(el){io.observe(el);});
  }
  document.querySelectorAll('.faq-q').forEach(function(q){
    q.addEventListener('click',function(){var item=q.closest('.faq-item'),panel=item.querySelector('.faq-a'),open=item.classList.toggle('open');q.setAttribute('aria-expanded',String(open));panel.inert=!open;panel.style.maxHeight=open?panel.scrollHeight+'px':null;});
  });
  var wa=document.getElementById('wa-toggle'), menu=document.getElementById('wa-menu');
  if(wa&&menu){
    function toggleWa(open){menu.hidden=!open;wa.setAttribute('aria-expanded',String(open));}
    wa.addEventListener('click',function(){toggleWa(menu.hidden);});
    document.addEventListener('keydown',function(e){if(e.key==='Escape'&&!menu.hidden){toggleWa(false);wa.focus();}});
    document.addEventListener('click',function(e){if(!menu.hidden&&!e.target.closest('.wa-float'))toggleWa(false);});
  }
  var form=document.getElementById('contact-form');
  if(form){
    var config=window.SMT_CONFIG||{},program=form.elements.program, stem=form.elements.stem;
    var selected=new URLSearchParams(location.search).get('program');
    if(selected&&Array.from(program.options).some(function(o){return o.value===selected;}))program.value=selected;
    function setStem(){document.getElementById('stem-field').hidden=program.value!=='stem';if(program.value!=='stem')stem.value='';}
    program.addEventListener('change',setStem);setStem();
    var connected=Boolean(config.inquiryEndpoint&&config.turnstileSiteKey);
    var note=document.getElementById('form-note'),submit=document.getElementById('submit-inquiry'),requestId=null,widget=null,token='';
    function feedback(message,kind){note.textContent=message;note.dataset.kind=kind;note.hidden=false;}
    document.getElementById('config-note').hidden=connected;
    submit.disabled=false;
    if(connected){
      var captcha=document.createElement('script');captcha.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';captcha.async=true;
      captcha.onload=function(){widget=window.turnstile.render('#captcha-container',{sitekey:config.turnstileSiteKey,callback:function(t){token=t;},'expired-callback':function(){token='';},'error-callback':function(){token='';feedback('Verification could not load. Please refresh or contact us directly.','error');}});};
      captcha.onerror=function(){feedback('Verification could not load. Please refresh or contact us directly.','error');};
      document.head.appendChild(captcha);
    }
    form.addEventListener('input',function(){requestId=null;});
    form.addEventListener('submit',async function(e){
      e.preventDefault();if(!form.reportValidity())return;
      if(!connected){feedback('Preview only: the inquiry service is not connected. Your information has not been sent or saved.','error');return;}
      if(!token){feedback('Complete the verification before submitting.','error');return;}
      submit.disabled=true;submit.textContent='Sending…';note.hidden=true;
      try{
        requestId=requestId||crypto.randomUUID();
        var payload=Object.fromEntries(new FormData(form).entries());payload.consent=form.elements.consent.checked;payload.turnstileToken=token;payload.requestId=requestId;
        var res=await fetch(config.inquiryEndpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),credentials:'omit'});
        var result=await res.json();
        if(!res.ok||!result.ok)throw new Error(result.message||'Unable to submit. Please try again.');
        feedback(result.emailStatus==='sent'?'Thank you. Your inquiry has been received. A confirmation email has been sent.':'Thank you. Your inquiry has been received. If the confirmation email does not arrive, contact our team.','success');
        form.reset();setStem();requestId=null;
      }catch(error){feedback('Unable to confirm submission. Please try again or contact us directly.','error');}
      finally{submit.disabled=false;submit.textContent='Send inquiry';token='';if(widget!==null&&window.turnstile)window.turnstile.reset(widget);}
    });
  }
})();