import { type Favorite, favoritePageSchema, removalSchema } from '@/contracts/library'
import { requestJson } from '@/lib/common/api-client'

const root = '/api/web/v1/library/favorites'
export async function favorites(page: number) {
  return favoritePageSchema.parse(await requestJson(root + '?page=' + page))
}

export async function removal(csrfToken: string, operation: string, item?: Favorite) {
  const result = removalSchema.parse(
    await (item
      ? requestJson(root + '/remove', {
          method: 'POST',
          csrfToken,
          body: {
            operation,
            material_id: item.material_id,
            version_no: item.version_no,
            revision: item.revision,
          },
        })
      : requestJson(root + '/' + encodeURIComponent(operation))),
  )
  if (
    result.operation !== operation ||
    (item &&
      (result.material_id !== item.material_id ||
        result.version_no !== item.version_no ||
        result.revision !== item.revision + 1))
  )
    throw new Error('favorite_receipt_invalid')
  return result
}

export async function downloadOriginal(item: Favorite) {
  const response = await fetch(
    '/api/web/v1/library/public-originals/' + item.material_id + '/' + item.version_no,
    { credentials: 'same-origin', cache: 'no-store', redirect: 'error' },
  )
  if (!response.ok || response.headers.get('Content-Type') !== 'application/octet-stream')
    return false
  const url = URL.createObjectURL(await response.blob())
  const link = document.createElement('a')
  link.href = url
  link.download = item.name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return true
}
