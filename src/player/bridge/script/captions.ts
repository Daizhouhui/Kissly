import { CAPTION_MAX_TEXT_LENGTH, CAPTION_TIMEOUT_MS } from '../constants';

export function captionsSegment(): string {
  return `
    function isCaptionUrl(url) {
      var value = String(url || '');
      return value.indexOf('/api/timedtext') >= 0 || value.indexOf('/youtubei/v1/get_transcript') >= 0;
    }
    function findDeepKey(value, key, depth) {
      if (!value || typeof value !== 'object' || depth > 8) return null;
      if (value[key]) return value[key];
      for (var name in value) {
        if (!Object.prototype.hasOwnProperty.call(value, name)) continue;
        var found = findDeepKey(value[name], key, depth + 1);
        if (found) return found;
      }
      return null;
    }
    function captionSegmentText(segment) {
      if (!segment) return '';
      var snippet = segment.snippet;
      if (snippet) {
        if (typeof snippet.simpleText === 'string') return snippet.simpleText;
        if (snippet.runs && snippet.runs.length) {
          var parts = [];
          for (var i = 0; i < snippet.runs.length; i += 1) {
            parts.push(snippet.runs[i] && snippet.runs[i].text ? snippet.runs[i].text : '');
          }
          return parts.join('');
        }
      }
      return typeof segment.text === 'string' ? segment.text : '';
    }
    function transcriptCuesFromResponse(payload) {
      var segments = null;
      try { segments = findDeepKey(payload, 'initialSegments', 0); } catch (e) { segments = null; }
      if (!segments || !segments.length) {
        try {
          var panel = payload && payload.actions && payload.actions[0] && payload.actions[0].updateEngagementPanelAction;
          var transcript = panel && panel.content && panel.content.transcriptRenderer;
          var search = transcript && transcript.content && transcript.content.transcriptSearchPanelRenderer;
          segments = search && search.body && search.body.transcriptSegmentListRenderer && search.body.transcriptSegmentListRenderer.initialSegments;
        } catch (e) {
          reportError('caption-fetch-failed', 'transcriptPanel', e);
        }
      }
      if (!segments || !segments.length) return [];
      var cues = [];
      for (var i = 0; i < segments.length; i += 1) {
        var segment = segments[i] || {};
        var startMs = Number(segment.startMs != null ? segment.startMs : segment.start_time);
        var endMs = Number(segment.endMs != null ? segment.endMs : segment.end_time);
        if (!isFinite(endMs) || endMs <= startMs) {
          var durationMs = Number(segment.durationMs != null ? segment.durationMs : segment.duration);
          endMs = startMs + (isFinite(durationMs) && durationMs > 0 ? durationMs : 0);
        }
        var text = captionSegmentText(segment).replace(/\\s+/g, ' ').trim();
        if (isFinite(startMs) && isFinite(endMs) && endMs > startMs && text) {
          cues.push({ start: startMs / 1000, end: endMs / 1000, text: text });
        }
      }
      return cues;
    }
    function looksLikeCaptionText(text) {
      var value = String(text || '').trim();
      if (!value) return false;
      return value.indexOf('WEBVTT') === 0 ||
        value.indexOf('"events"') >= 0 ||
        value.indexOf('"initialSegments"') >= 0 ||
        value.indexOf('<transcript') >= 0 ||
        value.indexOf('<tt') >= 0 ||
        value.indexOf('<?xml') === 0;
    }
    function normalizeCaptionPayload(url, text, status, lang) {
      if (!text) return null;
      var content = String(text);
      if (!content.trim() || !looksLikeCaptionText(content)) return null;
      var payload = {
        v: 1,
        kind: 'caption-payload',
        source: 'webview-player',
        url: String(url || ''),
        status: Number(status) || 0,
        lang: String(lang || ''),
        text: content.slice(0, ${CAPTION_MAX_TEXT_LENGTH})
      };
      if (String(url || '').indexOf('/get_transcript') >= 0) {
        try {
          var cues = transcriptCuesFromResponse(JSON.parse(content));
          if (cues.length) {
            payload.cues = cues;
            delete payload.text;
            return payload;
          }
        } catch (e) {
          reportError('caption-fetch-failed', 'parseTranscript', e);
        }
        return null;
      }
      return payload;
    }
    function videoIdFromUrl(value) {
      try {
        var match = String(value || '').match(/[?&]v=([^&]+)/);
        if (!match) return '';
        try { return decodeURIComponent(match[1]); } catch (e) { return match[1]; }
      } catch (e) {
        reportError('unknown', 'videoIdFromUrl', e);
        return '';
      }
    }
    function pageVideoId() {
      try {
        return videoIdFromUrl(location.href);
      } catch (e) {
        reportError('unknown', 'pageVideoId', e);
        return '';
      }
    }
    bridge.captionDeliver = function (payload) {
      if (!payload) return;
      var videoId = bridge.captionVideoId || pageVideoId() || videoIdFromUrl(payload.url);
      if (payload.url && videoId && String(payload.url).indexOf(videoId) < 0) return;
      if (videoId) payload.videoId = videoId;
      if (typeof bridge.captionFinish === 'function') {
        bridge.captionFinish(payload);
        return;
      }
      bridge.captionCache = payload;
    };
    function installCaptionInterceptors() {
      if (window.__kissCaptionHook) {
        window.__kissCaptionHook.deliver = bridge.captionDeliver;
        return;
      }
      var hook = window.__kissCaptionHook = { deliver: bridge.captionDeliver, seen: {} };
      function remember(url, text, status) {
        var payload = normalizeCaptionPayload(url, text, status, '');
        if (!payload) return;
        var key = String(url) + '|' + (payload.text ? payload.text.length : payload.cues ? payload.cues.length : 0);
        if (hook.seen[key]) return;
        hook.seen[key] = true;
        hook.deliver(payload);
      }
      var rawFetch = window.fetch;
      if (typeof rawFetch === 'function') {
        window.fetch = function (input, init) {
          var url = typeof input === 'string' ? input : input && input.url ? input.url : String(input || '');
          var result = rawFetch.apply(this, arguments);
          if (isCaptionUrl(url)) {
            try {
              result.then(function (response) {
                try {
                  response.clone().text().then(function (text) {
                    remember(url, text, response.status);
                  }).catch(function (e) { reportError('caption-fetch-failed', 'interceptFetchText', e); });
                } catch (e) {
                  reportError('caption-fetch-failed', 'interceptFetchClone', e);
                }
              }).catch(function (e) { reportError('caption-fetch-failed', 'interceptFetch', e); });
            } catch (e) {
              reportError('caption-fetch-failed', 'interceptFetchHook', e);
            }
          }
          return result;
        };
      }
      var rawOpen = XMLHttpRequest.prototype.open;
      var rawSend = XMLHttpRequest.prototype.send;
      XMLHttpRequest.prototype.open = function (method, url) {
        this.__kissCaptionUrl = String(url || '');
        return rawOpen.apply(this, arguments);
      };
      XMLHttpRequest.prototype.send = function () {
        var xhr = this;
        var url = xhr.__kissCaptionUrl || '';
        if (isCaptionUrl(url)) {
          xhr.addEventListener('load', function () {
            try {
              var text = xhr.responseType === 'json' ? JSON.stringify(xhr.response) : xhr.responseText;
              remember(url, text, xhr.status);
            } catch (e) {
              reportError('caption-fetch-failed', 'interceptXhr', e);
            }
          });
        }
        return rawSend.apply(this, arguments);
      };
    }
    function captionUrlWithFormat(baseUrl, format, android) {
      var url = String(baseUrl || '').replace(/&amp;/g, '&');
      if (!url) return '';
      if (/[?&]fmt=/.test(url)) {
        url = url.replace(/([?&])fmt=[^&]*/, '$1fmt=' + format);
      } else {
        url += (url.indexOf('?') >= 0 ? '&' : '?') + 'fmt=' + format;
      }
      if (android) {
        if (/[?&]c=/.test(url)) {
          url = url.replace(/([?&])c=[^&]*/, '$1c=ANDROID');
        } else {
          url += '&c=ANDROID';
        }
      }
      return url;
    }
    function captionTrackUrls(track) {
      var base = track && track.baseUrl ? String(track.baseUrl) : '';
      if (!base) return [];
      var formats = ['json3', 'vtt', 'srv3'];
      var urls = [base];
      for (var i = 0; i < formats.length; i += 1) {
        urls.push(captionUrlWithFormat(base, formats[i], true));
        urls.push(captionUrlWithFormat(base, formats[i], false));
      }
      return urls;
    }
    async function fetchCaptionTextFromTracks(tracks, lang) {
      var list = Array.isArray(tracks) ? tracks : [];
      for (var i = 0; i < list.length; i += 1) {
        var urls = captionTrackUrls(list[i]);
        for (var j = 0; j < urls.length; j += 1) {
          try {
            var response = await fetch(urls[j], { credentials: 'include', headers: { Accept: '*/*' } });
            var text = await response.text();
            if (response.status === 200 && text && text.trim() && looksLikeCaptionText(text)) {
              return { text: text, url: urls[j], status: response.status, lang: lang };
            }
          } catch (e) {
            reportError('caption-fetch-failed', 'fetchTrack', e);
          }
        }
      }
      return null;
    }
    function recentTimedtextUrls(videoId, lang) {
      var preferred = [];
      var others = [];
      try {
        var entries = performance.getEntriesByType('resource') || [];
        var baseLang = String(lang || '').split('-')[0];
        for (var i = 0; i < entries.length; i += 1) {
          var name = entries[i] && entries[i].name ? entries[i].name : '';
          if (name.indexOf('/api/timedtext') < 0) continue;
          if (videoId && name.indexOf(String(videoId)) < 0) continue;
          if (baseLang && name.indexOf('lang=' + baseLang) >= 0) preferred.push(name);
          else others.push(name);
        }
      } catch (e) {
        reportError('caption-fetch-failed', 'recentTimedtext', e);
      }
      return preferred.concat(others).slice(-6).reverse();
    }
    function getClientVersion() {
      try {
        if (window.ytcfg && window.ytcfg.get) return window.ytcfg.get('INNERTUBE_CLIENT_VERSION') || '';
      } catch (e) {
        reportError('caption-fetch-failed', 'clientVersion', e);
      }
      return '';
    }
    function getVisitorData() {
      try {
        if (window.ytcfg && window.ytcfg.get) {
          var value = window.ytcfg.get('VISITOR_DATA');
          if (value) return value;
        }
      } catch (e) {
        reportError('caption-fetch-failed', 'visitorData', e);
      }
      try {
        var match = String(document.documentElement.textContent || '').match(/"VISITOR_DATA":"([^"]+)"/);
        return match ? decodeURIComponent(match[1]) : '';
      } catch (e) {
        reportError('caption-fetch-failed', 'visitorDataText', e);
        return '';
      }
    }
    function getInnertubeContext() {
      var context = null;
      try {
        if (window.ytcfg && window.ytcfg.get) context = window.ytcfg.get('INNERTUBE_CONTEXT');
      } catch (e) {
        reportError('caption-fetch-failed', 'innertubeContext', e);
      }
      if (!context || typeof context !== 'object') {
        context = {
          client: {
            clientName: 'WEB',
            clientVersion: getClientVersion() || '2.20260101.00.00',
            hl: 'en',
            gl: 'US'
          }
        };
      }
      if (context.client && !context.client.visitorData) context.client.visitorData = getVisitorData();
      return context;
    }
    function findTranscriptParams() {
      try {
        var endpoint = findDeepKey(window.ytInitialData, 'getTranscriptEndpoint', 0);
        if (endpoint && endpoint.params) return endpoint.params;
      } catch (e) {
        reportError('caption-fetch-failed', 'transcriptParamsData', e);
      }
      try {
        var playerEndpoint = findDeepKey(window.ytInitialPlayerResponse, 'getTranscriptEndpoint', 0);
        if (playerEndpoint && playerEndpoint.params) return playerEndpoint.params;
      } catch (e) {
        reportError('caption-fetch-failed', 'transcriptParamsPlayer', e);
      }
      try {
        var match = String(document.documentElement.textContent || '').match(/"getTranscriptEndpoint":\\{"params":"([^"]+)"/);
        return match ? match[1] : '';
      } catch (e) {
        reportError('caption-fetch-failed', 'transcriptParamsText', e);
        return '';
      }
    }
    async function fetchTranscriptFromPage(videoId, lang) {
      var params = findTranscriptParams();
      if (!params) return [];
      try { params = decodeURIComponent(params); } catch (e) { reportError('caption-fetch-failed', 'decodeParams', e); }
      var key = '';
      try {
        if (window.ytcfg && window.ytcfg.get) key = window.ytcfg.get('INNERTUBE_API_KEY') || '';
      } catch (e) {
        reportError('caption-fetch-failed', 'apiKey', e);
      }
      var url = '/youtubei/v1/get_transcript?prettyPrint=false' + (key ? '&key=' + encodeURIComponent(key) : '');
      var clientVersion = getClientVersion() || '2.20260101.00.00';
      var clientName = '1';
      try {
        if (window.ytcfg && window.ytcfg.get) clientName = String(window.ytcfg.get('INNERTUBE_CONTEXT_CLIENT_NAME') || '1');
      } catch (e) {
        reportError('caption-fetch-failed', 'clientName', e);
      }
      var response = await fetch(url, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Youtube-Client-Name': clientName,
          'X-Youtube-Client-Version': clientVersion,
          'X-Goog-Visitor-Id': getVisitorData()
        },
        body: JSON.stringify({ context: getInnertubeContext(), params: params })
      });
      if (!response.ok) return [];
      var json = await response.json();
      return transcriptCuesFromResponse(json);
    }
    function captionTrackMatches(track, lang) {
      var code = String(track && track.languageCode ? track.languageCode : '');
      var target = String(lang || '');
      if (!target || !code) return true;
      return code === target || code.indexOf(target + '-') === 0 || target.indexOf(code + '-') === 0;
    }
    function setCaptionTrack(player, track, attempts) {
      try {
        if (player && player.setOption) player.setOption('captions', 'track', track);
      } catch (e) {
        if (attempts > 0) {
          setTimeout(function () { setCaptionTrack(player, track, attempts - 1); }, 250);
        } else {
          reportError('caption-fetch-failed', 'setCaptionTrack', e);
        }
      }
    }
    function activateCaptions(lang) {
      var player = getPlayer();
      var activated = false;
      var selected = null;
      if (player) {
        try { if (player.loadModule) player.loadModule('captions'); } catch (e) { reportError('caption-fetch-failed', 'loadCaptionsModule', e); }
        var list = null;
        try { list = player.getOption('captions', 'tracklist', { includeAsr: true }); } catch (e) { list = null; }
        if (list && list.tracks && list.tracks.length) list = list.tracks;
        if (!list || !list.length) {
          try { list = player.getOption('captions', 'tracklist'); } catch (e) { list = null; }
        }
        if (list && list.tracks && list.tracks.length) list = list.tracks;
        if (list && list.length) {
          for (var i = 0; i < list.length; i += 1) {
            if (captionTrackMatches(list[i], lang)) { selected = list[i]; break; }
          }
          if (!selected) selected = list[0];
          try { player.setOption('captions', 'track', {}); } catch (e) { reportError('caption-fetch-failed', 'clearCaptionTrack', e); }
          setTimeout(function () { setCaptionTrack(player, selected, 3); }, 300);
          activated = true;
        }
        try {
          var current = player.getOption('captions', 'track');
          if (current && current.languageCode) activated = true;
        } catch (e) {
          reportError('caption-fetch-failed', 'currentCaptionTrack', e);
        }
      }
      if (activated) return true;
      var selectors = [
        '.ytmClosedCaptioningButtonButton',
        'ytm-closed-captioning-button',
        '.ytmClosedCaptioningButtonHost',
        'yt-closed-captions-toggle-button',
        '.ytp-caption-button',
        '.ytp-subtitles-button',
        'button[aria-label*="字幕"]',
        'button[aria-label*="Captions"]',
        'button[aria-label*="Subtitles"]',
        'button[aria-label*="captions"]',
        'button[aria-label*="subtitles"]'
      ];
      for (var k = 0; k < selectors.length; k += 1) {
        try {
          var button = document.querySelector(selectors[k]);
          if (button) { button.click(); return true; }
        } catch (e) {
          reportError('caption-fetch-failed', 'captionButton', e);
        }
      }
      return false;
    }
    function requestCaptions(lang, tracks, videoId) {
      var requestedId = String(videoId || '');
      if (bridge.captionCache) {
        var cachedId = String(bridge.captionCache.videoId || videoIdFromUrl(bridge.captionCache.url) || '');
        var cachedUrl = String(bridge.captionCache.url || '');
        if (requestedId && cachedId !== requestedId && cachedUrl.indexOf(requestedId) < 0) {
          bridge.captionCache = null;
        }
      }
      if (bridge.captionCache) {
        var cached = bridge.captionCache;
        bridge.captionCache = null;
        if (requestedId) cached.videoId = requestedId;
        send(cached);
        return true;
      }
      if (bridge.captionBusy) return true;
      bridge.captionBusy = true;
      bridge.captionVideoId = requestedId;
      var finished = false;
      var timer = setTimeout(function () {
        if (!finished) fail('timeout');
      }, ${CAPTION_TIMEOUT_MS});
      bridge.captionTimer = timer;
      function finish(payload) {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        bridge.captionTimer = null;
        bridge.captionBusy = false;
        bridge.captionFinish = null;
        bridge.captionVideoId = '';
        if (payload && requestedId) payload.videoId = requestedId;
        send(payload);
      }
      function fail(reason) {
        finish({ v: 1, kind: 'caption-error', videoId: requestedId, reason: String(reason || 'captions-unavailable') });
      }
      bridge.captionFinish = function (payload) {
        if (payload) finish(payload);
      };
      var activatedEarly = false;
      try { activatedEarly = activateCaptions(lang); } catch (e) { reportError('caption-fetch-failed', 'activateEarly', e); }
      (async function () {
        try {
          var direct = await fetchCaptionTextFromTracks(tracks || [], lang);
          if (finished) return;
          if (direct) {
            var payload = normalizeCaptionPayload(direct.url, direct.text, direct.status, lang);
            if (payload) { finish(payload); return; }
          }
        } catch (e) {
          reportError('caption-fetch-failed', 'directTracks', e);
        }
        var recent = recentTimedtextUrls(videoId, lang);
        for (var i = 0; i < recent.length; i += 1) {
          if (finished) return;
          try {
            var response = await fetch(recent[i], { credentials: 'include', headers: { Accept: '*/*' } });
            var text = await response.text();
            if (response.status === 200 && text && text.trim() && looksLikeCaptionText(text)) {
              var recentPayload = normalizeCaptionPayload(recent[i], text, response.status, lang);
              if (recentPayload) { finish(recentPayload); return; }
            }
          } catch (e) {
            reportError('caption-fetch-failed', 'recentTimedtextFetch', e);
          }
        }
        if (finished) return;
        try {
          var cues = await fetchTranscriptFromPage(videoId, lang);
          if (!finished && cues && cues.length) {
            finish({
              v: 1,
              kind: 'caption-payload',
              source: 'webview-transcript',
              url: 'youtubei/get_transcript',
              lang: String(lang || ''),
              cues: cues
            });
            return;
          }
        } catch (e) {
          reportError('caption-fetch-failed', 'pageTranscript', e);
        }
        if (finished) return;
        var activated = activatedEarly || activateCaptions(lang);
        if (!activated) {
          var tries = 0;
          var tryAgain = function () {
            if (finished) return;
            tries += 1;
            if (activateCaptions(lang)) return;
            if (tries < 4) {
              setTimeout(tryAgain, 500);
              return;
            }
            fail('no-player-captions');
          };
          setTimeout(tryAgain, 500);
        }
      })();
      return true;
    }
    installCaptionInterceptors();
  `;
}
