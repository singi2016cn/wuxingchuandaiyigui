import lunarPkg from 'lunar-javascript';

const { Solar } = lunarPkg;

const pad = (n) => String(n).padStart(2, '0');
const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export function formatDateTime(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function todayStr(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function isValidDate(str) {
  if (typeof str !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const [y, m, d] = str.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function parseUTCDate(str) {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function formatUTCDate(dt) {
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function addDays(dateStr, n) {
  const dt = parseUTCDate(dateStr);
  dt.setUTCDate(dt.getUTCDate() + n);
  return formatUTCDate(dt);
}

export function diffDays(a, b) {
  return Math.round((parseUTCDate(a).getTime() - parseUTCDate(b).getTime()) / 86400000);
}

export function weekdayOf(dateStr) {
  return WEEKDAYS[parseUTCDate(dateStr).getUTCDay()];
}

export function eachDate(start, end) {
  const out = [];
  let cur = start;
  let guard = 0;
  while (cur <= end && guard < 400) {
    out.push(cur);
    cur = addDays(cur, 1);
    guard += 1;
  }
  return out;
}

export function chineseDate(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return `${y}年${m}月${d}日`;
}

export function monthDay(dateStr) {
  const [, m, d] = dateStr.split('-').map(Number);
  return `${m}月${d}日`;
}

export function lunarDateOf(dateStr) {
  try {
    const [y, m, d] = dateStr.split('-').map(Number);
    const lunar = Solar.fromYmd(y, m, d).getLunar();
    return `${lunar.getMonthInChinese()}月${lunar.getDayInChinese()}`;
  } catch {
    return null;
  }
}
