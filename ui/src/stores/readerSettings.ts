import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export interface ReaderSettingsState {
  fontSize: number
  darkMode: boolean
  showTranslation: boolean
  setFontSize: (size: number) => void
  toggleDarkMode: () => void
  toggleTranslation: () => void
}

export const useReaderSettings = create<ReaderSettingsState>()(
  persist(
    (set) => ({
      fontSize: 16,
      darkMode: false,
      showTranslation: false,
      setFontSize: (fontSize) => set({ fontSize }),
      toggleDarkMode: () => set((s) => ({ darkMode: !s.darkMode })),
      toggleTranslation: () => set((s) => ({ showTranslation: !s.showTranslation })),
    }),
    { name: 'mint-reader-settings' },
  ),
)
