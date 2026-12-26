export function formatTime(seconds: number): string {
  const total = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const minutes = Math.floor(total / 60);
  const secs = total % 60;
  const hours = Math.floor(minutes / 60);
  const mm = String(minutes % 60).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function formatRate(rate: number): string {
  const value = Number.isFinite(rate) ? rate : 1;
  return `${Number.isInteger(value) ? value.toFixed(1) : value.toFixed(2).replace(/0$/, '')}x`;
}
