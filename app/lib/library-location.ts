import { verificationReference } from '@/contracts/verification'
import type { MethodKind } from '@/contracts/library'
import fields from './auth/return-fields.json'

export function methodLink(kind: MethodKind, id?: string) {
  const params = new URLSearchParams({ method_kind: kind })
  if (id) params.set('method_holding', id)
  return '/library?' + params
}

export const uuidPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i

type ContributionLocation =
  | { material: string; version: number }
  | { application: string }
  | { operation: string }
  | { after: string | null }

export function contributionLocation(
  search: Pick<URLSearchParams, 'get' | 'size'>,
): ContributionLocation | null {
  if (!search.size) return { after: null }
  if (search.size === 1) {
    const application = search.get('application')
    const operation = search.get('operation')
    const after = search.get('after')
    if (application && uuidPattern.test(application)) return { application }
    if (operation && uuidPattern.test(operation)) return { operation }
    if (after && uuidPattern.test(after)) return { after }
  }
  const material = search.get('material')
  const version = search.get('version')
  if (
    search.size === 2 &&
    material &&
    uuidPattern.test(material) &&
    version &&
    /^[1-9][0-9]{0,8}$/.test(version)
  )
    return { material, version: Number(version) }
  return null
}

type Search = Pick<URLSearchParams, 'get' | 'getAll'>

// 登录回程和已登录页面共用。冲突或残缺的版本定位不能退到最新一版。
export function libraryLocation(search: Search) {
  const material = search.get('material')
  const category = search.get('category')
  const version = search.get('version_no')
  const operation = search.get('displayOperation')
  const folder = search.get('folder')
  const folderOperation = search.get('folderOperation')
  const markOperation = search.get('markOperation')
  const recycleOperation = search.get('recycleOperation')
  const favoriteOperation = search.get('favoriteOperation')
  const readingOperation = search.get('readingOperation')
  const descriptionOperation = search.get('descriptionOperation')
  const organizationOperation = search.get('organizationOperation')
  const organizationWork = search.get('organization_work')
  const verification = search.get('verification')
  const correction = search.get('correction')
  const feedback = search.get('feedback')
  const holding = search.get('holding_id')
  const kind = search.get('method_kind')
  const method = search.get('method_holding')
  if (
    fields.library.some((key) => search.getAll(key).length > 1) ||
    (organizationWork !== null &&
      (!uuidPattern.test(organizationWork) ||
        fields.library.some((k) => k !== 'organization_work' && search.get(k) !== null))) ||
    (verification !== null &&
      (!verificationReference.test(verification) ||
        fields.library.some((k) => k !== 'verification' && search.get(k) !== null))) ||
    (['feedback', 'correction'] as const).some((field) => {
      const value = search.get(field)
      return (
        value !== null &&
        (!uuidPattern.test(value) ||
          fields.library.some((key) => key !== field && search.get(key) !== null))
      )
    }) ||
    (kind !== null && kind !== 'tool' && kind !== 'expert') ||
    (method !== null && (!kind || !uuidPattern.test(method))) ||
    (kind !== null &&
      [
        material,
        category,
        version,
        operation,
        holding,
        folder,
        folderOperation,
        markOperation,
        recycleOperation,
        favoriteOperation,
        readingOperation,
        organizationOperation,
      ].some((v) => v !== null)) ||
    (material !== null && !/^[A-Za-z0-9-]{1,64}$/.test(material)) ||
    (category !== null && !/^[a-z_]{1,32}$/.test(category)) ||
    (version !== null && (!material || !/^[1-9][0-9]{0,8}$/.test(version))) ||
    (holding !== null && (!version || !uuidPattern.test(holding))) ||
    (material !== null && search.getAll('from').includes('knowmart') && !holding) ||
    (folder !== null && folder !== 'unfiled' && !uuidPattern.test(folder)) ||
    (recycleOperation !== null && !uuidPattern.test(recycleOperation)) ||
    (favoriteOperation !== null && !uuidPattern.test(favoriteOperation)) ||
    (descriptionOperation !== null && (!material || !uuidPattern.test(descriptionOperation))) ||
    (organizationOperation !== null && !uuidPattern.test(organizationOperation)) ||
    (readingOperation !== null && !uuidPattern.test(readingOperation)) ||
    (markOperation !== null && !uuidPattern.test(markOperation)) ||
    (folderOperation !== null && !uuidPattern.test(folderOperation)) ||
    (operation !== null && !uuidPattern.test(operation))
  )
    return null
  return {
    kind,
    method,
    correction,
    feedback,
    verification,
    category,
    folder,
    folderOperation,
    markOperation,
    recycleOperation,
    favoriteOperation,
    readingOperation,
    descriptionOperation,
    organizationOperation,
    organizationWork,
    material,
    holding,
    version: version ? Number(version) : null,
    operation,
  } as const
}
