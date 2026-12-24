import { useMutation, useQuery } from '@tanstack/react-query'
import { getBookPackageInfo } from '../../api/book'
import { addBookshelfPackage } from '../../api/shelf'
import { useToast } from '../../lib/useToast'

export function useBookGroupDetailPage(packageId: number) {
  const { message: toastMessage, showToast } = useToast()
  const packageQuery = useQuery({
    queryKey: ['book', 'package', packageId],
    queryFn: () => getBookPackageInfo(packageId),
    enabled: packageId > 0,
  })

  const addPackage = useMutation({
    mutationFn: () => addBookshelfPackage(packageId),
    onSuccess: () => showToast('已收藏书单'),
    onError: () => showToast('收藏失败，请重试'),
  })

  return { packageQuery, addPackage, toastMessage }
}
