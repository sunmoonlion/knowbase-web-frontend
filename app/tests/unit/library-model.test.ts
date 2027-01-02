// 我的数据的状态与算法（features/library/model）：分栏、筛选、上传描述和预填。
import { libraryLocation } from '@/lib/library-location'
import { describe, expect, it } from 'vitest'

import type { Entry, Recognition, Vocabulary } from '@/contracts/library'
import {
  EMPTY_DRAFT,
  multiText,
  descriptionBody,
  mergeDraft,
  needsAttest,
  paths,
  periodForYear,
  recognizedFields,
} from '@/features/library/model/library'

const vocabulary = {
  doc_types: {
    annual_report: { name: '年报', class: 'disclosure' },
    research_company: { name: '公司研究', class: 'research' },
  },
  periodic: { annual_report: { period_end: '12-31', deadline: '+1y 04-30' } },
} as unknown as Vocabulary

function entry(id: string, patch: Partial<Entry['material']> = {}, category = 'uploaded'): Entry {
  return {
    category,
    material: {
      material_id: id,
      name: `${id}.pdf`,
      mine: true,
      content_origin: 'upload',
      license: 'self',
      description: {
        subject: '600519.SH',
        doc_type: 'annual_report',
        doc_class: 'disclosure',
        period_start: '2025-01-01',
        period_end: '2025-12-31',
        disclosed_on: null,
        data_format: 'pdf',
        edition: 'full',
        topics: [],
        industry: null,
        classification_revision: null,
        service_industries: [],
        specialties: [],
        language: null,
        attributes: {},
        status: 'confirmed',
        vocab_version: 2,
        resolvable: true,
      },
      current_version: 1,
      created_at: '2026-10-29T08:00:00+00:00',
      deleted: false,
      ...patch,
    },
    holding_id: crypto.randomUUID(),
    description_revision: 0,
    visible_version_count: 1,
    ready_readings: [],
    holding: { basis: 'upload', license: 'self', version_no: null },
    version: {
      version_no: 1,
      sha256: 'a'.repeat(64),
      size_bytes: 10,
      media_type: 'application/pdf',
      created_at: '2026-10-29T08:00:00+00:00',
    },
    shown: [],
  }
}

describe('分栏与筛选', () => {
  it('checks incoming category and material addresses', () => {
    const pin = crypto.randomUUID()
    expect(paths.library(null, 'm-2', 2, 'unfiled', pin)).toBe(
      '/library?folder=unfiled&material=m-2&version_no=2&holding_id=' + pin,
    )
    const location = (query: string) => libraryLocation(new URLSearchParams(query))
    expect(location('correction=' + pin)?.correction).toBe(pin)
    for (const suffix of ['&material=m', '&version_no=2', '&correction=' + pin]) {
      expect(location('correction=' + pin + suffix)).toBeNull()
    }
    expect(location('correction=unknown')).toBeNull()
    const address = 'verification=' + pin + '.1.0'
    expect(location(address)?.verification).toBe(pin + '.1.0')
    for (const suffix of ['&material=m', '&' + address, '&correction=' + pin, '.0', '00']) {
      expect(location(address + suffix)).toBeNull()
    }
    for (const code of ['0.0', '1.200', '1.', '1.-1']) {
      expect(location('verification=' + pin + '.' + code)).toBeNull()
    }
    expect(location('category=purchased')?.category).toBe('purchased')
    expect(location('category=a b')).toBeNull()
    expect(location('material=1c1b81a8-433c-4e89-9917-98a0630af48e')?.material).toBeTruthy()
    for (const query of [
      'material=../x',
      'material=x&material=y',
      'material=x&version_no=0',
      'version_no=3',
    ])
      expect(location(query)).toBeNull()
  })

  it('the library address carries category and material for links from knowmart', () => {
    expect(paths.library('purchased', 'm-1')).toBe('/library?category=purchased&material=m-1')
    expect(paths.library()).toBe('/library')
  })
})

describe('描述与上传', () => {
  it('提高许可才需确认', () => {
    expect(needsAttest('self', 'sale')).toBe(true)
    expect(needsAttest('sale', 'self')).toBe(false)
  })
  it('a periodic report is filled by year', () => {
    expect(periodForYear(vocabulary, 'annual_report', '2025')).toEqual({
      period_start: '2025-01-01',
      period_end: '2025-12-31',
    })
    expect(periodForYear(vocabulary, 'research_company', '2025')).toBeNull()
  })

  it('改类不从请求里悄悄删掉已有属性，研究员姓名保留空格', () => {
    const draft = {
      ...EMPTY_DRAFT,
      doc_type: 'research_company',
      subject: '600519.sh',
      attributes: {
        institution: '中信证券',
        analysts: multiText('张三、李四, 张三'),
        rating: '买入',
      },
    }
    expect(descriptionBody(draft, true)).toMatchObject({
      subject: '600519.SH',
      attributes: { institution: '中信证券', analysts: ['张三', '李四'], rating: '买入' },
      confirm: true,
    })
    expect(
      descriptionBody(
        {
          ...draft,
          doc_type: 'annual_report',
          attributes: { ...draft.attributes, analysts: multiText('林冬、Ada Wu') },
        },
        false,
      ).attributes,
    ).toEqual({ institution: '中信证券', analysts: ['林冬', 'Ada Wu'], rating: '买入' })
  })

  it('the checked request takes precedence over recognition', () => {
    const prefill = {
      doc_type: 'annual_report',
      subject: '600519.SH',
      period_start: '2025-01-01',
      period_end: '2025-12-31',
    }
    const recognition = {
      description: {
        ...entry('r').material.description,
        doc_type: 'research_company',
        subject: '000001.SZ',
        language: 'zh',
      },
      fields: ['doc_type', 'subject', 'language', 'period'],
      rules_version: 1,
      read_first_page: true,
    } as unknown as Recognition
    const merged = mergeDraft(prefill, recognition)
    expect([merged.doc_type, merged.subject, merged.language]).toEqual([
      'annual_report',
      '600519.SH',
      'zh',
    ])
    expect([...recognizedFields(recognition, prefill)]).toEqual(['language'])
  })

  it('保留机构标识的大小写', () => {
    expect(descriptionBody({ ...EMPTY_DRAFT, subject: 'org:kb-stats-bureau' }, true).subject).toBe(
      'org:kb-stats-bureau',
    )
  })
})
