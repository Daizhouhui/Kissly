export function domSegment(): string {
  return `
    function injectCss() {
      try {
        var old = document.getElementById('kiss-watch-css');
        if (!old) {
          var style = document.createElement('style');
          style.id = 'kiss-watch-css';
          style.textContent = init.watchCss || '';
          (document.head || document.documentElement).appendChild(style);
        }
        var app = document.querySelector('ytm-app');
        var currentPlayer = document.getElementById('movie_player') || document.querySelector('.html5-video-player');
        if (app && (!currentPlayer || !app.contains(currentPlayer))) {
          if (app.style.getPropertyValue('display') !== 'none') {
            app.style.setProperty('display', 'none', 'important');
          }
        }
        disableAutonav();
      } catch (e) {
        reportError('unknown', 'injectCss', e);
      }
    }
    function deepQueryAutonavButton() {
      try {
        function find(root, depth) {
          if (!root || depth > 6) return null;
          var direct = null;
          try { direct = root.querySelector('.ytwAutonavToggleButtonHost'); } catch (e) { direct = null; }
          if (direct) return direct;
          var all = root.querySelectorAll ? root.querySelectorAll('*') : [];
          for (var i = 0; i < all.length; i++) {
            var el = all[i];
            if (el.shadowRoot) {
              var hit = find(el.shadowRoot, depth + 1);
              if (hit) return hit;
            }
          }
          return null;
        }
        return find(document, 0);
      } catch (e) {
        reportError('unknown', 'deepQueryAutonavButton', e);
        return null;
      }
    }
    function disableAutonav() {
      try {
        var now = Date.now();
        if (!bridge.autonavClickedAt || now - bridge.autonavClickedAt > 1500) {
          var btn = deepQueryAutonavButton();
          if (btn && btn.getAttribute('aria-pressed') === 'true') {
            bridge.autonavClickedAt = now;
            btn.click();
          }
        }
      } catch (e) {
        reportError('unknown', 'disableAutonav', e);
      }
      try {
        var p = getPlayer();
        if (p && typeof p.setAutonavState === 'function') p.setAutonavState(2);
      } catch (e) {
        reportError('unknown', 'setAutonavState', e);
      }
    }
    function pageText() {
      try {
        return String((document.body && document.body.innerText) || '').toLowerCase();
      } catch (e) {
        reportError('unknown', 'pageText', e);
        return '';
      }
    }
    function hasUnavailableText(text) {
      return text.indexOf('video unavailable') >= 0 ||
        text.indexOf('playback on other websites has been disabled') >= 0 ||
        text.indexOf('this video is unavailable') >= 0 ||
        text.indexOf('error 101') >= 0 ||
        text.indexOf('error 150') >= 0 ||
        text.indexOf('error 152') >= 0 ||
        text.indexOf('error 153') >= 0 ||
        text.indexOf('watch this video on youtube') >= 0 ||
        text.indexOf('此视频不能观看') >= 0 ||
        text.indexOf('在 youtube 上观看此视频') >= 0 ||
        text.indexOf('此视频不可用') >= 0 ||
        text.indexOf('视频不可用') >= 0 ||
        text.indexOf('无法播放此视频') >= 0 ||
        text.indexOf('该视频无法播放') >= 0 ||
        text.indexOf('视频无法播放') >= 0;
    }
  `;
}
