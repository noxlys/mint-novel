import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getSettings, submitSetting } from '../../api/user'
import { useReaderSettings } from '../../stores/readerSettings'
import { native } from '../../lib/native'
import { useToast } from '../../lib/useToast'

export function useSettingPage() {
  const queryClient = useQueryClient()
  const { message: toastMessage, showToast } = useToast()

  const showTranslation = useReaderSettings((s) => s.showTranslation)
  const darkMode = useReaderSettings((s) => s.darkMode)
  const toggleTranslation = useReaderSettings((s) => s.toggleTranslation)
  const toggleDarkMode = useReaderSettings((s) => s.toggleDarkMode)

  const settingsQuery = useQuery({
    queryKey: ['settings'],
    queryFn: getSettings,
  })

  const updateSetting = useMutation({
    mutationFn: (input: { buttonName: string; buttonStatus: number; settingDetail: string }) =>
      submitSetting(input),
    onSuccess: () => {
      showToast('设置已保存')
      void queryClient.invalidateQueries({ queryKey: ['settings'] })
    },
    onError: () => showToast('保存失败，请重试'),
  })

  return {
    settingsQuery,
    updateSetting,
    showTranslation,
    darkMode,
    toggleTranslation,
    toggleDarkMode,
    appVersion: native.appVersion(),
    toastMessage,
  }
}
