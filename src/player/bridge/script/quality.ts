import {
  AUTO_QUALITY_ORDER,
  QUALITY_HEIGHTS,
  QUALITY_RETRY_DELAY_MS,
  QUALITY_RETRY_MAX,
  QUALITY_WATCH_INTERVAL_MS,
  QUALITY_WATCH_MS,
  QUALITY_WATCH_TICKS,
} from '../constants';

export function qualitySegment(): string {
  return `
    var QUALITY_HEIGHTS = ${JSON.stringify(QUALITY_HEIGHTS)};
    var AUTO_QUALITY_ORDER = ${JSON.stringify(AUTO_QUALITY_ORDER)};
    function qualityHeight(level) {
      if (!level) return 0;
      if (level === 'highres') return 4320;
      return QUALITY_HEIGHTS[level] || 0;
    }
    function pickHighestQuality(available) {
      var best = '';
      var bestHeight = 0;
      for (var i = 0; i < available.length; i += 1) {
        var level = available[i];
        var height = QUALITY_HEIGHTS[level];
        if (!height) continue;
        if (height > bestHeight) { bestHeight = height; best = level; }
      }
      return best;
    }
    function pickQualityTarget(pref, available) {
      var target = QUALITY_HEIGHTS[pref];
      if (!target || !available || !available.length) return '';
      if (pref === 'highres') return pickHighestQuality(available);
      if (available.indexOf(pref) >= 0) return pref;
      var below = [];
      var above = [];
      for (var i = 0; i < available.length; i++) {
        var level = available[i];
        var h = QUALITY_HEIGHTS[level];
        if (!h || h === target) continue;
        if (h < target) below.push({ level: level, height: h });
        else above.push({ level: level, height: h });
      }
      below.sort(function (a, b) { return b.height - a.height; });
      above.sort(function (a, b) { return a.height - b.height; });
      if (below.length) return below[0].level;
      if (above.length) return above[0].level;
      return '';
    }
    function sameQualityList(a, b) {
      if (!a || !b || a.length !== b.length) return false;
      for (var qi = 0; qi < a.length; qi += 1) {
        if (a[qi] !== b[qi]) return false;
      }
      return true;
    }
    function sendAvailableQualities(force, levels) {
      try {
        var list = levels;
        if (!list) {
          var pp = getPlayer();
          if (!pp || !pp.getAvailableQualityLevels) return;
          list = pp.getAvailableQualityLevels();
        }
        if (!list || !list.length) return;
        if (!force && sameQualityList(bridge.availableQualities, list)) return;
        bridge.availableQualities = list.slice ? list.slice() : list;
        send({ v: 1, kind: 'qualities', available: bridge.availableQualities });
      } catch (e) {
        reportError('quality-apply-failed', 'sendAvailableQualities', e);
      }
    }
    function clearQualityRetry() {
      if (bridge.qualityRetryTimer) {
        clearTimeout(bridge.qualityRetryTimer);
        bridge.qualityRetryTimer = null;
      }
    }
    function scheduleQualityRetry() {
      if (!bridge.alive || bridge.qualityRetryTimer) return;
      if ((bridge.qualityRetryCount || 0) >= ${QUALITY_RETRY_MAX}) return;
      bridge.qualityRetryCount = (bridge.qualityRetryCount || 0) + 1;
      bridge.qualityRetryTimer = setTimeout(function () {
        bridge.qualityRetryTimer = null;
        enforceQualityIfNeeded();
      }, ${QUALITY_RETRY_DELAY_MS});
    }
    function clearQualityWatch() {
      if (bridge.qualityWatchTimer) {
        clearInterval(bridge.qualityWatchTimer);
        bridge.qualityWatchTimer = null;
      }
      bridge.qualityFastUntil = 0;
    }
    function startQualityWatch(target) {
      clearQualityWatch();
      if (!target || target === 'auto') return;
      var p = getPlayer();
      if (!p) return;
      var startActual = '';
      try { startActual = p.getPlaybackQuality ? p.getPlaybackQuality() : ''; } catch (e) { startActual = ''; }
      if (startActual && startActual === target) return;
      var startedAt = Date.now();
      var ticks = 0;
      bridge.qualityFastUntil = startedAt + 3000;
      bridge.qualityWatchTimer = setInterval(function () {
        if (!bridge.alive) { clearQualityWatch(); return; }
        var pp = getPlayer();
        if (!pp) return;
        var actual = '';
        try { actual = pp.getPlaybackQuality ? pp.getPlaybackQuality() : ''; } catch (e) { reportError('quality-apply-failed', 'qualityWatch', e); }
        ticks += 1;
        if ((actual && actual !== startActual) || actual === target) {
          report(true);
          clearQualityWatch();
          return;
        }
        if (Date.now() - startedAt > ${QUALITY_WATCH_MS} || ticks >= ${QUALITY_WATCH_TICKS}) {
          clearQualityWatch();
        }
      }, ${QUALITY_WATCH_INTERVAL_MS});
    }
    function resetAppliedQualityState() {
      bridge.qualityAppliedKey = '';
      bridge.qualityTarget = '';
      bridge.autoApplied = false;
      bridge.autoQualityVideoId = '';
      bridge.autoQualityLevel = '';
      bridge.autoQualityAt = 0;
      bridge.autoRangeKey = '';
      bridge.lastAutoQualityAt = 0;
      bridge.qualityRetryCount = 0;
      bridge.qualityDeferred = false;
      clearQualityRetry();
      clearQualityWatch();
    }
    function readBandwidthEstimate() {
      try {
        var raw = localStorage.getItem('yt-player-bandwidth');
        if (!raw) return 0;
        var outer = JSON.parse(raw);
        var inner = outer && outer.data ? JSON.parse(outer.data) : outer;
        return Number(inner && inner.byterate) || 0;
      } catch (e) {
        reportError('quality-apply-failed', 'readBandwidth', e);
        return 0;
      }
    }
    function currentVideoId(p) {
      try {
        return p && p.getVideoData && p.getVideoData().video_id ? p.getVideoData().video_id : '';
      } catch (e) {
        reportError('quality-apply-failed', 'currentVideoId', e);
        return '';
      }
    }
    function enforceAutoQuality() {
      if (isAdShowing()) return;
      var p = getPlayer();
      var v = getVideo();
      if (!p || !v) return;
      var available = [];
      try { available = p.getAvailableQualityLevels ? p.getAvailableQualityLevels() : []; } catch (e) { available = []; }
      available = available || [];
      var levels = [];
      for (var i = 0; i < AUTO_QUALITY_ORDER.length; i++) {
        if (available.indexOf(AUTO_QUALITY_ORDER[i]) >= 0) levels.push(AUTO_QUALITY_ORDER[i]);
      }
      if (!levels.length) return;
      var videoIdNow = currentVideoId(p) || 'pending';
      var rate = readBandwidthEstimate();
      var minHeight = rate > 0 && rate < 700000 ? 480 : 720;
      var minIdx = 0;
      for (var s = 0; s < levels.length; s++) {
        if (qualityHeight(levels[s]) <= minHeight) minIdx = s;
      }
      var minLevel = levels[minIdx];
      var maxLevel = levels[levels.length - 1];
      var key = videoIdNow + '|' + minLevel + '|' + maxLevel;
      if (bridge.autoRangeKey === key) return;
      bridge.autoRangeKey = key;
      bridge.autoQualityVideoId = videoIdNow;
      bridge.autoQualityLevel = maxLevel;
      try {
        if (p.setPlaybackQualityRange) p.setPlaybackQualityRange(minLevel, maxLevel);
      } catch (e) {
        reportError('quality-apply-failed', 'setPlaybackQualityRange', e);
      }
    }
    function applyNativeQuality(pref) {
      var p = getPlayer();
      if (!p) return false;
      if (pref === 'auto') {
        enforceAutoQuality();
        bridge.qualityTarget = bridge.autoQualityLevel || '';
        return true;
      }
      if (isAdShowing()) {
        bridge.qualityDeferred = true;
        return false;
      }
      var vid = currentVideoId(p);
      if (vid && bridge.qualityVideoId && vid !== bridge.qualityVideoId) resetAppliedQualityState();
      if (vid) bridge.qualityVideoId = vid;
      var key = (vid || '') + '|' + pref;
      if (bridge.qualityAppliedKey === key) return true;
      var available = [];
      try { available = p.getAvailableQualityLevels ? p.getAvailableQualityLevels() : []; } catch (e) { available = []; }
      available = available || [];
      if (!available.length) return false;
      sendAvailableQualities(false, available);
      var target = pickQualityTarget(pref, available);
      bridge.qualityTarget = target || '';
      if (!target) {
        bridge.qualityAppliedKey = key;
        bridge.qualityDeferred = false;
        return true;
      }
      var current = '';
      try { current = p.getPlaybackQuality ? p.getPlaybackQuality() : ''; } catch (e) { current = ''; }
      if (current !== target) {
        try {
          if (p.setPlaybackQualityRange) p.setPlaybackQualityRange(target, target);
        } catch (e) {
          reportError('quality-apply-failed', 'setPlaybackQualityRangeFixed', e);
        }
        try {
          if (p.setPlaybackQuality) p.setPlaybackQuality(target);
        } catch (e) {
          reportError('quality-apply-failed', 'setPlaybackQuality', e);
        }
      }
      bridge.qualityAppliedKey = key;
      bridge.qualityDeferred = false;
      return true;
    }
    function enforceQualityIfNeeded() {
      if (!bridge.alive) return false;
      var manual = bridge.manualQualityPref || '';
      var globalPref = bridge.globalQualityPref || 'auto';
      var effective = manual || globalPref;
      bridge.qualityPref = effective;
      var done = applyNativeQuality(effective);
      if (done) {
        bridge.qualityRetryCount = 0;
        clearQualityRetry();
      } else {
        scheduleQualityRetry();
      }
      return done;
    }
    function applyManualQuality(pref) {
      var next = String(pref || 'auto');
      var nextManual = next === 'auto' ? '' : next;
      var before = bridge.manualQualityPref || bridge.globalQualityPref || 'auto';
      bridge.manualQualityPref = nextManual;
      var after = nextManual || bridge.globalQualityPref || 'auto';
      if (after !== before) resetAppliedQualityState();
      enforceQualityIfNeeded();
      startQualityWatch(bridge.qualityTarget || after);
      setTimeout(function () { report(true); }, 150);
      return true;
    }
    function applyGlobalQuality(pref) {
      var nextGlobal = String(pref || 'auto');
      var changed = (bridge.globalQualityPref || 'auto') !== nextGlobal;
      if (!changed) {
        enforceQualityIfNeeded();
        startQualityWatch(bridge.qualityTarget || nextGlobal);
        return true;
      }
      bridge.globalQualityPref = nextGlobal;
      bridge.manualQualityPref = '';
      bridge.qualityPref = nextGlobal;
      resetAppliedQualityState();
      enforceQualityIfNeeded();
      startQualityWatch(bridge.qualityTarget || nextGlobal);
      setTimeout(function () { report(true); }, 150);
      return true;
    }
  `;
}
