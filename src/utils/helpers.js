export function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export function isOperatingHours() {
  const now = new Date();
  const hour = now.getHours();
  const [start, end] = [CONFIG.OPERATING_HOURS.start, CONFIG.OPERATING_HOURS.end]
    .map(t => parseInt(t.split(':')[0]));
  return hour >= start && hour < end;
}