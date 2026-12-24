import { request } from './client'

type Raw = Record<string, unknown>

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback
}

function num(v: unknown, fallback = 0): number {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

export interface UserInfo {
  id: number
  userId: number
  nickname: string
  name: string
  wordLevel: string
  level: string
  avatar: string
}

interface RawUserInfo {
  id?: number
  userId?: number
  user_id?: number
  nickname?: string
  name?: string
  wordLevel?: string
  wordsLevel?: string
  word_level?: string
  avatar?: string
}

export function getUserInfo(): Promise<UserInfo> {
  return request<RawUserInfo>('get_user_info').then((raw) => {
    const data = raw ?? {}
    return {
      id: data.id ?? data.userId ?? data.user_id ?? 0,
      userId: data.userId ?? data.user_id ?? data.id ?? 0,
      nickname: data.nickname ?? data.name ?? '读者',
      name: data.name ?? data.nickname ?? '读者',
      wordLevel: data.wordLevel ?? data.wordsLevel ?? data.word_level ?? '',
      level: data.wordLevel ?? data.wordsLevel ?? data.word_level ?? '',
      avatar: data.avatar ?? '',
    }
  })
}

/* ---------- 设置 ---------- */

export interface SettingItem {
  buttonName: string
  buttonStatus: number
  settingDetail: string
}

export function getSettings(): Promise<SettingItem[]> {
  return request<unknown>('get_settings').then((raw) => {
    if (!Array.isArray(raw)) return []
    return (raw as Raw[])
      .map((s) => ({
        buttonName: str(s.button_name, str(s.name)),
        buttonStatus: num(s.button_status, 1),
        settingDetail: str(s.setting_detail),
      }))
      .filter((s) => s.buttonName)
  })
}

export function submitSetting(input: {
  buttonName: string
  buttonStatus: number
  settingDetail?: string
}): Promise<void> {
  return request<unknown>('submit_setting', {
    method: 'POST',
    body: {
      button_name: input.buttonName,
      button_status: input.buttonStatus,
      setting_detail: input.settingDetail ?? '',
    },
  }).then(() => undefined)
}

/* ---------- 我的档案 / 统计 ---------- */

export interface UserStatData {
  weekReadMinutes: number
  weekReadWordCount: number
  weekReadDays: number
  todayReadWordsCount: number
  totalReadMinutes: number
  totalReadWordCount: number
  totalReadDays: number
  maxContinuousDays: number
  starWordCount: number
  totalNoteCount: number
  favorArticleCount: number
  favorBookPackageCount: number
  doneCount: number
  doneBookCount: number
  userCredit: number
}

export function getUserStatData(): Promise<UserStatData> {
  return request<Raw>('user_stat_data').then((raw) => {
    const data = raw ?? {}
    return {
      weekReadMinutes: num(data.week_read_minutes),
      weekReadWordCount: num(data.week_read_word_count),
      weekReadDays: num(data.week_read_days),
      todayReadWordsCount: num(data.today_read_words_count),
      totalReadMinutes: num(data.total_read_minutes),
      totalReadWordCount: num(data.total_read_word_count),
      totalReadDays: num(data.total_read_days),
      maxContinuousDays: num(data.max_continuous_days),
      starWordCount: num(data.star_word_count),
      totalNoteCount: num(data.total_note_count),
      favorArticleCount: num(data.favor_article_count),
      favorBookPackageCount: num(data.favor_book_package_count),
      doneCount: num(data.done_count),
      doneBookCount: num(data.done_book_count),
      userCredit: num(data.user_credit),
    }
  })
}

export interface ReadDayInfo {
  date: string
  readMinutes: number
  isDaka: boolean
}

export interface WeeklyStatDetail {
  weekReadMinutes: number
  weekReadDays: number
  readDaysInfos: ReadDayInfo[]
}

export function getWeeklyStatDetail(): Promise<WeeklyStatDetail> {
  return request<Raw>('user_stat_detail/week').then((raw) => {
    const data = raw ?? {}
    return {
      weekReadMinutes: num(data.week_read_minutes),
      weekReadDays: num(data.week_read_days),
      readDaysInfos: (Array.isArray(data.read_days_infos)
        ? (data.read_days_infos as Raw[])
        : []
      ).map((d) => ({
        date: str(d.date),
        readMinutes: num(d.read_minutes),
        isDaka: Boolean(d.is_daka),
      })),
    }
  })
}

export function getUserStatDetailTotal(): Promise<Raw> {
  return request<Raw>('user_stat_detail_total').then((raw) => raw ?? {})
}
