import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  getDailyFreeBook,
  getDailyQuote,
  getHotReadBooks,
  getTodayCommend,
  switchMintDailyLevel,
} from '../../api/home'

export function useHomePage() {
  const queryClient = useQueryClient()

  const commendQuery = useQuery({
    queryKey: ['home', 'today-commend'],
    queryFn: () => getTodayCommend(),
  })
  const hotQuery = useQuery({
    queryKey: ['home', 'hot-read-books'],
    queryFn: getHotReadBooks,
  })
  const quoteQuery = useQuery({
    queryKey: ['home', 'daily-quote'],
    queryFn: getDailyQuote,
  })
  const freeBookQuery = useQuery({
    queryKey: ['home', 'daily-free-book'],
    queryFn: getDailyFreeBook,
  })

  const switchLevel = useMutation({
    mutationFn: (level: string) => switchMintDailyLevel(level),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['home', 'today-commend'] })
    },
  })

  return {
    commendQuery,
    hotQuery,
    quoteQuery,
    freeBookQuery,
    switchLevel,
  }
}
