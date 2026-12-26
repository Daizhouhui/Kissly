export function audioSegment(): string {
  return `
    function unmuteOverlay() {
      try {
        var selectors = [
          '.ytp-unmute',
          '.ytp-unmute-button',
          'button[aria-label="取消静音"]',
          'button[aria-label="Unmute"]',
          'button[aria-label*="取消静音"]',
          'button[aria-label*="Unmute"]'
        ];
        for (var i = 0; i < selectors.length; i++) {
          var el = document.querySelector(selectors[i]);
          if (el && el.getClientRects().length) {
            el.click();
            return true;
          }
        }
      } catch (e) {
        reportError('audio-track-failed', 'unmuteOverlay', e);
      }
      return false;
    }
    function ensureAudio() {
      var v = getVideo();
      var p = getPlayer();
      if (!v) return false;
      try { if (v.muted) v.muted = false; } catch (e) { reportError('audio-track-failed', 'unmute', e); }
      try { if (v.volume < 0.99) v.volume = 1; } catch (e) { reportError('audio-track-failed', 'volume', e); }
      try { if (p && p.unMute) p.unMute(); } catch (e) { reportError('audio-track-failed', 'playerUnmute', e); }
      try { if (p && p.setVolume) p.setVolume(100); } catch (e) { reportError('audio-track-failed', 'playerVolume', e); }
      return unmuteOverlay();
    }
    function availableAudioTracks() {
      var p = getPlayer();
      try {
        if (p && typeof p.getAvailableAudioTracks === 'function') return p.getAvailableAudioTracks() || [];
        if (p && typeof p.getAudioTracks === 'function') return p.getAudioTracks() || [];
        if (p && typeof p.getOptions === 'function') return p.getOptions('audio', 'tracklist') || [];
      } catch (e) {
        reportError('audio-track-failed', 'availableAudioTracks', e);
      }
      return [];
    }
    function audioTrackInfo(track) {
      var info = {};
      try {
        info = track && track.getLanguageInfo ? track.getLanguageInfo() : (track && track.Yb) || {};
      } catch (e) {
        reportError('audio-track-failed', 'audioTrackInfo', e);
        info = {};
      }
      var name = String((info && info.name) || (track && track.name) || '');
      var id = String((info && info.id) || (track && track.id) || (track && track.Yb && track.Yb.id) || '');
      var isOriginal = false;
      try { if (track && track.K === true) isOriginal = true; } catch (e) { reportError('audio-track-failed', 'audioTrackOriginal', e); }
      if (/原始|原声|原聲|original/i.test(name)) isOriginal = true;
      var autoDubbed = false;
      try { autoDubbed = !!(track && track.isAutoDubbed && track.isAutoDubbed()); } catch (e) { reportError('audio-track-failed', 'audioTrackDubbed', e); }
      var lang = String((info && info.languageCode) || (track && track.languageCode) || '');
      return { id: id, name: name, lang: lang, isDefault: !!(info && info.isDefault), isOriginal: isOriginal, isAutoDubbed: autoDubbed };
    }
    function currentAudioTrackId() {
      var p = getPlayer();
      try {
        var current = p && p.getAudioTrack ? p.getAudioTrack() : null;
        return current ? audioTrackInfo(current).id : '';
      } catch (e) {
        reportError('audio-track-failed', 'currentAudioTrackId', e);
        return '';
      }
    }
    function sendAudioTracks() {
      if (!bridge.alive) return false;
      var list = availableAudioTracks();
      var tracks = [];
      for (var i = 0; i < list.length; i += 1) {
        var info = audioTrackInfo(list[i]);
        if (info.id || info.name) {
          var item = { id: info.id, name: info.name };
          if (info.lang) item.lang = info.lang;
          tracks.push(item);
        }
      }
      var payload = { v: 1, kind: 'audio-tracks', tracks: tracks };
      var currentId = currentAudioTrackId();
      if (currentId) payload.currentId = currentId;
      send(payload);
      return tracks.length > 0;
    }
    function setAudioTrackById(id) {
      if (!bridge.alive) return false;
      var wanted = String(id || '');
      if (!wanted) return false;
      var list = availableAudioTracks();
      var target = null;
      for (var i = 0; i < list.length; i += 1) {
        var info = audioTrackInfo(list[i]);
        if (String(info.id) === wanted) { target = list[i]; break; }
      }
      if (!target) {
        send({ v: 1, kind: 'audio-track-result', ok: false, id: wanted, reason: 'not-found' });
        return false;
      }
      if (currentAudioTrackId() === wanted) {
        send({ v: 1, kind: 'audio-track-result', ok: true, id: wanted, name: audioTrackInfo(target).name });
        return true;
      }
      var p = getPlayer();
      var changed = false;
      try {
        if (p && p.setAudioTrack) { p.setAudioTrack(target); changed = true; }
      } catch (e) {
        reportError('audio-track-failed', 'setAudioTrack', e);
      }
      if (!changed) {
        try {
          if (p && p.setOption) { p.setOption('audio', 'track', target); changed = true; }
        } catch (e) {
          reportError('audio-track-failed', 'setAudioOption', e);
        }
      }
      if (!changed) {
        send({ v: 1, kind: 'audio-track-result', ok: false, id: wanted, reason: 'unsupported' });
        return false;
      }
      send({ v: 1, kind: 'audio-track-result', ok: true, id: wanted, name: audioTrackInfo(target).name });
      return true;
    }
    function scheduleAudio(delay) {
      if (bridge.audioFixTimer) clearTimeout(bridge.audioFixTimer);
      bridge.audioFixTimer = setTimeout(function () {
        bridge.audioFixTimer = null;
        ensureAudio();
      }, delay || 250);
    }
  `;
}
