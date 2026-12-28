'use strict';

const db = require('./db');

const MINUTE = 60_000;
const CHECK_IN = 2 * MINUTE;
const DAY = 86_400_000;

// Work on the server's local calendar. Use UTC only for date arithmetic so a
// daylight-saving transition cannot skip or repeat a day in the H5 charts.
function timestamp(date = new Date()) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * MINUTE);
  return local.toISOString().slice(0, -1).replace('T', ' ');
}

function dateKey(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

function period(startDate, unit, today) {
  const parsed = Date.parse(startDate);
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(startDate) && Number.isFinite(parsed) && dateKey(parsed) === startDate;
  const date = new Date(valid ? parsed : today);
  if (unit === 'week') {
    const start = date.getTime() - ((date.getUTCDay() + 6) % 7) * DAY;
    return { previous: start - 7 * DAY, start, end: start + 7 * DAY };
  }
  const month = date.getUTCMonth();
  const year = date.getUTCFullYear();
  return {
    previous: Date.UTC(year, month - 1, 1),
    start: Date.UTC(year, month, 1),
    end: Date.UTC(year, month + 1, 1),
  };
}

async function activity() {
  // A completion credits words once, on its first date. Reading the same
  // article on another day only adds that day's reported time.
  const rows = await db.all(`
    SELECT day, sum(ms) AS ms, sum(words) AS words
    FROM (
      SELECT to_char(read_date, 'YYYY-MM-DD') AS day, read_msec AS ms, 0 AS words FROM reading_daily
      UNION ALL
      SELECT left(first_done_at, 10), 0, done_words FROM article_progress WHERE is_done = 1
    ) events GROUP BY day ORDER BY day`);
  return new Map(rows.map((row) => [row.day, { ms: Number(row.ms), words: Number(row.words) }]));
}

function dayInfo(date, { ms = 0, words = 0 } = {}) {
  return { date, read_minutes: Math.floor(ms / MINUTE), read_words: words, is_daka: ms >= CHECK_IN };
}

function summarizePeriod(days, unit, startDate, today) {
  const { previous, start, end } = period(startDate, unit, today);
  const infos = [];
  let ms = 0;
  let words = 0;
  let activeDays = 0;
  let previousMs = 0;
  for (let d = previous; d < end; d += DAY) {
    const date = dateKey(d);
    const entry = days.get(date);
    if (d < start) {
      previousMs += entry?.ms || 0;
    } else {
      infos.push(dayInfo(date, entry));
      if (entry) activeDays++;
      ms += entry?.ms || 0;
      words += entry?.words || 0;
    }
  }
  const elapsed = Math.max(1, (Math.min(end, Date.parse(today) + DAY) - start) / DAY);
  return {
    cur_start_date: dateKey(start),
    cur_end_date: dateKey(end - DAY),
    cur_avg_read_minutes: Math.floor(ms / MINUTE / elapsed),
    pre_avg_read_minutes: Math.floor(previousMs / MINUTE / ((start - previous) / DAY)),
    total_read_minutes: Math.floor(ms / MINUTE),
    total_read_words: words,
    total_read_days: activeDays,
    read_days_infos: infos,
    [unit + '_read_minutes']: Math.floor(ms / MINUTE),
    [unit + '_read_days']: activeDays,
    [unit + '_read_word_count']: words,
  };
}

async function periodStats(unit, startDate) {
  return summarizePeriod(await activity(), unit, startDate, timestamp().slice(0, 10));
}

function totals(days, today) {
  const infos = [];
  let streak = 0;
  let longest = 0;
  let last = null;
  let words = 0;
  for (const [date, entry] of days) {
    words += entry.words;
    if (!date) continue; // Legacy completions without a known date still count toward lifetime words.
    const info = dayInfo(date, entry);
    infos.push(info);
    if (info.is_daka) {
      const ms = Date.parse(date);
      streak = last != null && ms - last === DAY ? streak + 1 : 1;
      longest = Math.max(longest, streak);
      last = ms;
    }
  }
  const todayMs = Date.parse(today);
  return {
    today_read_words_count: days.get(today)?.words || 0,
    total_read_word_count: words,
    total_read_words: words,
    total_read_days: infos.length,
    max_continuous_days: longest,
    continuous_days: last === todayMs || last === todayMs - DAY ? streak : 0,
    is_today_done: last === todayMs,
    is_today_read: days.has(today),
    read_days_infos: infos,
  };
}

async function readingTotals() {
  return totals(await activity(), timestamp().slice(0, 10));
}

async function continuousDetail(startDate) {
  const today = timestamp().slice(0, 10);
  const days = await activity();
  const month = summarizePeriod(days, 'month', startDate, today);
  return {
    continuous_days: totals(days, today).continuous_days,
    continuous_card_count: 0,
    cur_continuous_plan: null,
    daily_infos: month.read_days_infos.map((day) => ({
      read_date: day.date, daka_status: day.is_daka ? 1 : 0,
    })),
  };
}

async function stats() {
  const today = timestamp().slice(0, 10);
  const days = await activity();
  const week = summarizePeriod(days, 'week', today, today);
  const counts = await db.get(`
    WITH books AS (
      SELECT a.book_id, count(p.article_id) AS started, bool_and(coalesce(p.is_done, 0) = 1) AS finished
      FROM articles a LEFT JOIN article_progress p ON p.article_id = a.id GROUP BY a.book_id
    )
    SELECT (SELECT count(*)::int FROM books WHERE started > 0) AS read_books_count,
           (SELECT count(*)::int FROM books WHERE finished) AS done_books_count,
           (SELECT count(*)::int FROM article_progress WHERE is_done = 1) AS done_count,
           (SELECT coalesce(sum(read_msec), 0) FROM article_progress) AS ms,
           (SELECT count(*)::int FROM star_words) AS star_word_count,
           (SELECT count(*)::int FROM notes) AS total_note_count,
           (SELECT count(*)::int FROM bookshelf_articles) AS favor_article_count,
           (SELECT count(*)::int FROM bookshelf_packages) AS favor_book_package_count`);
  const { ms, ...library } = counts;
  return {
    ...library,
    week_read_minutes: week.total_read_minutes,
    week_read_word_count: week.total_read_words,
    week_read_days: week.total_read_days,
    ...totals(days, today),
    total_read_minutes: Math.floor(Number(ms) / MINUTE),
    done_book_count: counts.done_books_count,
    star_words_count: counts.star_word_count,
    user_credit: 0,
    article_record_count: 0,
  };
}

module.exports = { CHECK_IN, timestamp, periodStats, stats, readingTotals, continuousDetail };
