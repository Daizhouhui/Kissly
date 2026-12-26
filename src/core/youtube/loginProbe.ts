/**
 * YouTube 登录探测的纯字符串资源与 URL 白名单。
 * 这些内容原本内联在 app/youtube-account.tsx 与 src/ui/youtube-login-probe-*.ts，
 * 属于与 React 组件无关的纯逻辑，集中放在 youtube-data 模块便于复用与审查。
 */

export const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
export const IOS_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';

export const LOGIN_URL = 'https://m.youtube.com/feed/channels?hl=zh-CN';
export const YOUTUBE_LOGIN_PROBE_URL = LOGIN_URL;

export const ALLOWED_YOUTUBE_PROBE_HOSTS = [
  'youtube.com',
  'google.com',
  'gstatic.com',
  'googleusercontent.com',
  'ggpht.com',
  'youtube-nocookie.com',
] as const;

function isAllowedHost(host: string): boolean {
  return ALLOWED_YOUTUBE_PROBE_HOSTS.some(
    (allowed) => host === allowed || host.endsWith(`.${allowed}`),
  );
}

/**
 * The hidden login probe shares cookies with the player, so it must never
 * navigate to an arbitrary page that merely contains "youtube.com" in its
 * path or query string.
 */
export function isAllowedYoutubeProbeUrl(rawUrl: string): boolean {
  const value = String(rawUrl ?? '').trim();
  if (!value) return false;
  if (/^about:(?:blank|srcdoc)?$/i.test(value)) return true;
  const match = value.match(/^https:\/\/([^/?#]+)(?:[/?#]|$)/i);
  if (!match) return false;
  const host = match[1].replace(/:\d+$/, '').toLowerCase();
  return isAllowedHost(host);
}

/**
 * The hidden login WebView is expensive (a full YouTube page on a 3-hour TTL)
 * and can burn 12 seconds on a cold start when the network cannot reach Google.
 * Only mount it while the "me" tab is actually visible.
 */
export function shouldProbeYoutubeLogin(pathname: string): boolean {
  const clean = (pathname || '').split('?')[0].replace(/\/+$/, '');
  return clean === '/me' || clean.endsWith('/me');
}

export const LOGIN_EARLY = `
(function(){
  try {
    Object.defineProperty(navigator, 'webdriver', { get: function(){ return false; } });
    window.chrome = window.chrome || { runtime: {} };
    var ua = navigator.userAgent || '';
    if (ua.indexOf('wv') >= 0) {
      Object.defineProperty(navigator, 'userAgent', {
        get: function(){ return ua.replace(/; wv\\)/, ')').replace(/ wv\\./, '.'); }
      });
    }
  } catch(e) {}
})();
true;
`;

export const CHANNEL_BRIDGE = `
(function(){
  function post(payload){ try{ window.ReactNativeWebView.postMessage(JSON.stringify(payload)); }catch(e){} }
  function textOf(value){
    if (!value) return '';
    if (typeof value === 'string') return value;
    if (typeof value.content === 'string') return value.content;
    if (value.simpleText) return value.simpleText;
    if (value.runs && value.runs.length) return value.runs.map(function(r){return r.text||'';}).join('');
    return '';
  }
  function normalizeUrl(url){
    var value=String(url||'');
    if (!value) return '';
    return value.indexOf('//')===0 ? 'https:'+value : value;
  }
  function thumbOf(value){
    var found='';
    function scan(node, depth){
      if(found || !node || depth>9) return;
      if(Array.isArray(node)){ for(var i=0;i<node.length;i++) scan(node[i], depth+1); return; }
      if(typeof node!=='object') return;
      var list=node.thumbnails || node.sources;
      if(Array.isArray(list) && list.length){
        for(var j=list.length-1;j>=0;j--){
          if(list[j] && list[j].url){ found=normalizeUrl(list[j].url); return; }
        }
      }
      for(var key in node){
        if(key==='thumbnails'||key==='sources') continue;
        if(node[key] && typeof node[key]==='object') scan(node[key], depth+1);
      }
    }
    scan(value,0);
    return found;
  }
  function parseData(){
    var items=[];
    var seen={};
    var byId={};
    var byHandle={};
    var dataCount=0;
    var domCount=0;
    var domLinks=0;
    var channelIdRe=/^UC[\\w-]{22}$/;
    function decodePart(value){
      var text=String(value||'');
      try{ return decodeURIComponent(text); }catch(e){ return text; }
    }
    function normalizeHandle(value){
      var handle=String(value||'').trim();
      if(!handle) return '';
      if(handle.indexOf('/@')===0) handle=handle.slice(1);
      if(handle.charAt(0)!=='@') handle='@'+handle;
      return '@'+decodePart(handle.slice(1));
    }
    function channelIdOf(value){
      var found='';
      function scan(node, depth){
        if(found || !node || depth>10) return;
        if(Array.isArray(node)){ for(var i=0;i<node.length;i++) scan(node[i], depth+1); return; }
        if(typeof node!=='object') return;
        var candidates=[node.channelId,node.contentId,node.browseId,node.externalId];
        for(var c=0;c<candidates.length;c++){
          var candidate=String(candidates[c]||'');
          if(channelIdRe.test(candidate)){ found=candidate; return; }
        }
        for(var key in node){
          if(key==='channelId'||key==='contentId'||key==='browseId'||key==='externalId') continue;
          if(node[key] && typeof node[key]==='object') scan(node[key], depth+1);
        }
      }
      scan(value,0);
      return found;
    }
    function handleOf(value){
      var found='';
      function scan(node, depth){
        if(found || !node || depth>9) return;
        if(Array.isArray(node)){ for(var i=0;i<node.length;i++) scan(node[i], depth+1); return; }
        if(typeof node!=='object') return;
        if(typeof node.canonicalBaseUrl==='string' && node.canonicalBaseUrl.indexOf('/@')===0){
          found=node.canonicalBaseUrl; return;
        }
        if(typeof node.url==='string'){
          var match=node.url.match(/\\/@([^/?#]+)/);
          if(match){ found='/@'+match[1]; return; }
        }
        for(var key in node){
          if(key==='canonicalBaseUrl'||key==='url') continue;
          if(node[key] && typeof node[key]==='object') scan(node[key], depth+1);
        }
      }
      scan(value,0);
      return normalizeHandle(found);
    }
    function titleOf(value){
      var title=textOf(value.title) || textOf(value.channelTitle) ||
        textOf(value.channelName) || textOf(value.name);
      if(title) return title;
      var metadata=value.metadata && value.metadata.lockupMetadataViewModel;
      return textOf(metadata && metadata.title);
    }
    function isChannelNode(node){
      if(!node || typeof node!=='object') return false;
      var type=String(node.contentType||'');
      if(type.indexOf('CHANNEL')>=0 && channelIdRe.test(String(node.contentId||''))) return true;
      if(channelIdRe.test(String(node.contentId||'')) && (titleOf(node)||handleOf(node))) return true;
      if(channelIdRe.test(String(node.channelId||''))) return true;
      return false;
    }
    function add(raw, source){
      if(!raw) return;
      var id=String(raw.channelId||'');
      if(!channelIdRe.test(id)) id='';
      var handle=normalizeHandle(raw.handle);
      var title=String(raw.title||'').trim();
      if(!id && !handle) return;
      if(!title) title=handle || id;
      var handleKey=handle.toLowerCase();
      var existing=(id && byId[id]) || (handleKey && byHandle[handleKey]) || null;
      if(existing){
        if(!existing.channelId && id){ existing.channelId=id; byId[id]=existing; seen[id]=true; }
        if(!existing.handle && handle){ existing.handle=handle; byHandle[handleKey]=existing; }
        if(!existing.title && title) existing.title=title;
        if(!existing.avatar && raw.avatar) existing.avatar=normalizeUrl(raw.avatar);
        return;
      }
      var key=id || ('h:'+handleKey);
      if(seen[key]) return;
      seen[key]=true;
      if(handleKey) seen['h:'+handleKey]=true;
      var item={ channelId:id, title:title, handle:handle, avatar:normalizeUrl(raw.avatar) };
      items.push(item);
      if(id) byId[id]=item;
      if(handleKey) byHandle[handleKey]=item;
      if(source==='data') dataCount++;
      if(source==='dom') domCount++;
    }
    function walk(node, depth){
      if(!node || depth>20) return;
      if(Array.isArray(node)){ for(var i=0;i<node.length;i++) walk(node[i], depth+1); return; }
      if(typeof node!=='object') return;
      if(isChannelNode(node)){
        add({ channelId:channelIdOf(node), title:titleOf(node), handle:handleOf(node), avatar:thumbOf(node) }, 'data');
      }
      for(var key in node){
        if(key==='channelId'||key==='contentId'||key==='title'||key==='channelTitle'||key==='thumbnail'||key==='navigationEndpoint'||key==='metadata'||key==='image') continue;
        if(node[key] && typeof node[key]==='object') walk(node[key], depth+1);
      }
    }
    function closestChannel(node){
      var selector='yt-lockup-view-model, ytm-channel-item-renderer, ytd-channel-renderer, ytd-grid-channel-renderer, ytm-compact-channel-renderer, ytd-compact-channel-renderer, ytm-channel-renderer';
      for(var i=0;i<8 && node;i++){
        try{ if(node.matches && node.matches(selector)) return node; }catch(e){}
        node=node.parentElement;
      }
      return null;
    }
    function domTitle(container, anchor){
      if(container){
        var selectors=['#channel-title','.channel-title','.ytLockupMetadataViewModelTitle','.yt-core-attributed-string[role="text"]','h3','yt-formatted-string','span[role="text"]'];
        for(var i=0;i<selectors.length;i++){
          var nodes=container.querySelectorAll(selectors[i]);
          for(var j=0;j<nodes.length;j++){
            var text=(nodes[j].textContent||'').trim();
            if(text) return text;
          }
        }
      }
      var own=(anchor.getAttribute('aria-label')||anchor.textContent||'').trim();
      return own.charAt(0)==='@' ? '' : own;
    }
    function collectDom(){
      var anchors=document.querySelectorAll('a[href]');
      for(var i=0;i<anchors.length;i++){
        var href=anchors[i].getAttribute('href')||'';
        var path=href.replace(/^https?:\\/\\/[^/]+/, '');
        var idMatch=path.match(/\\/channel\\/(UC[\\w-]{22})/);
        var handleMatch=path.match(/^\\/@([^/?#]+)/) || path.match(/\\/@([^/?#]+)/);
        if(!idMatch && !handleMatch) continue;
        domLinks++;
        var id=idMatch ? idMatch[1] : '';
        var handle=handleMatch ? normalizeHandle(handleMatch[1]) : '';
        var mapped=(id && byId[id]) || (handle && byHandle[handle.toLowerCase()]) || null;
        var container=closestChannel(anchors[i]) || anchors[i].parentElement;
        var title=domTitle(container, anchors[i]) || (mapped && mapped.title) || handle || id;
        var img=container ? container.querySelector('img') : null;
        var avatar=(img && (img.currentSrc || img.src)) || (mapped && mapped.avatar) || '';
        add({ channelId:id || (mapped && mapped.channelId) || '', title:title, handle:handle || (mapped && mapped.handle) || '', avatar:avatar }, 'dom');
      }
    }
    function addRoot(root){
      if(!root) return;
      if(typeof root==='string'){
        try{ root=JSON.parse(root); }catch(e){ return; }
      }
      try{ walk(root,0); }catch(e){}
    }
    try{ addRoot(window.ytInitialData); }catch(e){}
    try{
      var app=document.querySelector('ytd-app, ytm-app');
      if(app && app.data && app.data.response) addRoot(app.data.response);
    }catch(e){}
    try{
      var browse=document.querySelector('ytd-browse, ytm-browse');
      if(browse && browse.data && browse.data.response) addRoot(browse.data.response);
      else if(browse && browse.data) addRoot(browse.data);
    }catch(e){}
    collectDom();
    var unresolved=0;
    for(var u=0;u<items.length;u++){ if(!items[u].channelId) unresolved++; }
    post({
      type:'channels',
      items:items,
      loggedIn:detectLogin(),
      avatar:avatarOf(),
      count:items.length,
      debug:{ data:dataCount, dom:domCount, domLinks:domLinks, unresolved:unresolved, path:location.pathname }
    });
  }
  function isErrorPage(){
    try{
      var href=String(location.href||'');
      if(href.indexOf('chrome-error://')===0 || href.indexOf('about:')===0 || href.indexOf('data:')===0) return true;
      var text=(document.body&&document.body.innerText||'').toLowerCase();
      if(text.indexOf('error loading page')>=0) return true;
      if(text.indexOf('err_connection')>=0 || text.indexOf('err_name_not_resolved')>=0 ||
         text.indexOf('err_internet_disconnected')>=0 || text.indexOf('err_timed_out')>=0) return true;
      if(text.indexOf('网页无法打开')>=0 || text.indexOf('无法访问此网站')>=0 || text.indexOf('无法打开页面')>=0) return true;
      return false;
    }catch(e){ return false; }
  }
  function detectLogin(){
    try{
      if(isErrorPage()) return null;
      if(document.querySelector('a[href*="SignOutOptions"], #avatar-btn, ytm-account-button')) return true;
      var text=(document.body&&document.body.innerText||'').toLowerCase();
      if(text.indexOf('sign in')>=0 || text.indexOf('登录')>=0) return false;
      return null;
    }catch(e){ return null; }
  }
  function avatarOf(){
    try{
      var selectors=[
        'ytm-pivot-bar-item-renderer.pivot-you img',
        '.pivot-you img',
        '#avatar-btn img',
        'ytm-account-button img',
        'button[aria-label*="Account"] img',
        'a[href*="account"] img'
      ];
      for(var i=0;i<selectors.length;i++){
        var img=document.querySelector(selectors[i]);
        var src=img && (img.currentSrc || img.src || '');
        if(src) return src;
      }
    }catch(e){}
    return '';
  }
  function pageState(){
    var text='';
    try{ text=(document.body&&document.body.innerText||'').toLowerCase(); }catch(e){}
    var blocked = text.indexOf('disallowed_useragent')>=0 ||
      text.indexOf('此浏览器或应用可能不安全')>=0 ||
      text.indexOf('this browser or app may not be secure')>=0 ||
      text.indexOf('couldn\\'t sign you in')>=0 ||
      text.indexOf('无法登录')>=0;
    post({ type:'page', url:location.href, loggedIn:detectLogin(), blocked:blocked, avatar:avatarOf() });
  }
  window.__kissExtractChannels = function(){
    var tries=0;
    post({type:'status', text:'正在加载频道列表…'});
    function scrollDown(){
      try{ window.scrollTo(0, (document.body && document.body.scrollHeight) || 0); }catch(e){}
      try{
        var scroller=document.scrollingElement || document.documentElement;
        if(scroller) scroller.scrollTop=scroller.scrollHeight;
      }catch(e){}
      try{
        var app=document.querySelector('ytm-app, ytd-app');
        if(app) app.scrollTop=app.scrollHeight;
      }catch(e){}
    }
    function step(){
      tries++;
      scrollDown();
      if(tries<10){ setTimeout(step, 550); }
      else { setTimeout(parseData, 1000); }
    }
    step();
    return true;
  };
  setTimeout(pageState, 900);
  setTimeout(pageState, 3500);
  true;
})();
true;
`;
