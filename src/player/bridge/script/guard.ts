import { ERROR_THROTTLE_MS } from '../constants';
import type { BridgeInit } from '../types';

export function guardSegment(init: BridgeInit): string {
  return `
    var init = ${JSON.stringify(init)};
    var previous = window.__kissBridge;
    if (previous) {
      previous.alive=false;
      if (previous.timer) clearInterval(previous.timer);
      if (previous.cssTimer) clearInterval(previous.cssTimer);
      if (previous.startTimer) clearTimeout(previous.startTimer);
      if (previous.qualityRetryTimer) clearTimeout(previous.qualityRetryTimer);
      if (previous.qualityWatchTimer) clearInterval(previous.qualityWatchTimer);
      if (previous.seekWatchTimer) clearInterval(previous.seekWatchTimer);
      if (previous.pauseAtTimer) clearInterval(previous.pauseAtTimer);
      if (previous.problemCheckTimer) clearTimeout(previous.problemCheckTimer);
      if (previous.audioFixTimer) clearTimeout(previous.audioFixTimer);
      if (previous.captionTimer) clearTimeout(previous.captionTimer);
    }
    var previousStartAt = previous ? Number(previous.startAt) || 0 : -1;
    var previousStartApplied = previous ? !!previous.startApplied : false;
    var bridge = previous || {};
    window.__kissBridge = bridge;
    bridge.alive = true;
    bridge.startAt = Math.max(0, Number(init.startAt) || 0);
    bridge.startPaused = !!init.startPaused;
    bridge.startPreset = !!init.startPreset;
    bridge.startApplied = !!init.startPreset || bridge.startAt <= 0 || (!!previous && previousStartAt === bridge.startAt && previousStartApplied);
    bridge.wantPlay = previous ? !!previous.wantPlay : !bridge.startPaused;
    bridge.userPaused = previous ? !!previous.userPaused : bridge.startPaused;
    bridge.frameReady = previous ? !!previous.frameReady : false;
    bridge.buffering = previous ? !!previous.buffering : false;
    bridge.videoRef = previous ? previous.videoRef : null;
    bridge.captionCache = previous ? previous.captionCache : null;
    bridge.captionBusy = false;
    bridge.captionFinish = null;
    bridge.captionVideoId = '';
    bridge.captionTimer = null;
    bridge.pauseAtTimer = null;
    bridge.pauseAtTarget = -1;
    bridge.pauseAtSawBeforeEnd = false;
    bridge.problemCheckTimer = null;
    bridge.problemCheckCount = previous ? previous.problemCheckCount || 0 : 0;
    bridge.problemReported = previous ? !!previous.problemReported : false;
    bridge.problemCheckUrl = previous ? previous.problemCheckUrl || '' : '';
    bridge.timer = null;
    bridge.cssTimer = null;
    bridge.startTimer = null;
    bridge.audioFixTimer = null;
    bridge.seekWatchTimer = null;
    bridge.seekWatchTarget = -1;
    bridge.seekWatchAt = 0;
    bridge.qualityRetryTimer = null;
    bridge.qualityRetryCount = 0;
    bridge.qualityWatchTimer = null;
    bridge.qualityDeferred = false;
    bridge.errorAt = previous && previous.errorAt ? previous.errorAt : {};
    bridge.lastReportAt = previous && previous.lastReportAt ? previous.lastReportAt : 0;
    bridge.autonavClickedAt = previous && previous.autonavClickedAt ? previous.autonavClickedAt : 0;
    var previousQualityPref = previous && previous.qualityPref ? previous.qualityPref : '';
    var keepQualityState = !!previous && previousQualityPref === init.qualityPref;
    bridge.qualityPref = init.qualityPref || 'auto';
    bridge.globalQualityPref = init.qualityPref || 'auto';
    bridge.manualQualityPref = keepQualityState ? previous.manualQualityPref || '' : '';
    bridge.qualityVideoId = keepQualityState ? previous.qualityVideoId || '' : '';
    bridge.qualityTarget = keepQualityState ? previous.qualityTarget || '' : '';
    bridge.qualityAppliedKey = keepQualityState ? previous.qualityAppliedKey || '' : '';
    bridge.autoApplied = keepQualityState ? !!previous.autoApplied : false;
    bridge.autoQualityVideoId = keepQualityState ? previous.autoQualityVideoId || '' : '';
    bridge.autoQualityLevel = keepQualityState ? previous.autoQualityLevel || '' : '';
    bridge.autoQualityAt = keepQualityState ? previous.autoQualityAt || 0 : 0;
    bridge.autoRangeKey = keepQualityState ? previous.autoRangeKey || '' : '';
    bridge.lastAutoQualityAt = keepQualityState ? previous.lastAutoQualityAt || 0 : 0;
    bridge.availableQualities = previous && Array.isArray(previous.availableQualities) ? previous.availableQualities : [];
    bridge.qualityFastUntil = keepQualityState ? previous.qualityFastUntil || 0 : 0;
    bridge.gesturesEnabled = !!init.gesturesEnabled;
    window.__kissGesturesEnabled = !!init.gesturesEnabled;
    function isAllowedOrigin() {
      try {
        return location.protocol === 'https:' && /(^|\\.)youtube\\.com$/.test(location.hostname);
      } catch (e) {
        return false;
      }
    }
    function send(payload) {
      if (!bridge.alive || !isAllowedOrigin()) return false;
      try {
        window.ReactNativeWebView.postMessage(JSON.stringify(payload));
        return true;
      } catch (e) {
        return false;
      }
    }
    function reportError(code, where, detail) {
      try {
        var now = Date.now();
        var last = bridge.errorAt[code] || 0;
        if (now - last < ${ERROR_THROTTLE_MS}) return;
        bridge.errorAt[code] = now;
        send({ v: 1, kind: 'error', code: code, where: where || '', detail: String(detail || '') });
      } catch (e) {
        return;
      }
    }
    function reportProblem(reason, extra) {
      if (bridge.problemReported || !bridge.alive) return;
      bridge.problemReported = true;
      if (bridge.problemCheckTimer) {
        clearTimeout(bridge.problemCheckTimer);
        bridge.problemCheckTimer = null;
      }
      var payload = { v: 1, kind: 'problem', reason: reason || 'missing-video' };
      if (extra) {
        if (typeof extra.state === 'number') payload.state = extra.state;
        if (typeof extra.code === 'number') payload.code = extra.code;
        if (typeof extra.text === 'string') payload.text = extra.text.slice(0, 160);
      }
      send(payload);
    }
  `;
}
