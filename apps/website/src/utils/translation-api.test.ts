import { beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import {
  changeGroupMember,
  changeTranslationTarget,
  getGroupMembers,
  getTranslationLanguages,
  getTranslationTarget,
  getTranslationTargets,
  parseTranslationSetting,
  serializeTranslationSetting,
  TRANSLATION_SKILL,
  type TranslationSkill,
} from './translation-api'

const weilaFetch = vi.hoisted(() => vi.fn())

vi.mock('~/utils/api', () => ({ weilaFetch }))

const friend = {
  user_id: 2,
  user_num: 'V002',
  nick: 'Member',
  avatar: '',
  state: 0,
  skill: 0,
  source: '',
  target: '',
}

describe('translation API', () => {
  beforeEach(() => {
    weilaFetch.mockReset()
  })

  it('inherits group languages for members without overrides', async () => {
    weilaFetch.mockResolvedValue({
      data: {
        group_id: 99,
        source: 'fr-FR',
        target: 'de-DE',
        members: [
          friend,
          {
            ...friend,
            user_id: 3,
            source: 'ja-JP',
            target: 'fr-FR',
          },
        ],
      },
    })

    await expect(getGroupMembers(441, 99)).resolves.toMatchObject({
      groupId: 99,
      source: 'fr-FR',
      target: 'de-DE',
      members: [
        { id: 2, source: 'fr-FR', target: 'de-DE' },
        { id: 3, source: 'ja-JP', target: 'fr-FR' },
      ],
    })
  })

  it('toggles with state and keeps the stored skill on an off write', async () => {
    weilaFetch.mockResolvedValue({ data: { friend } })

    await changeTranslationTarget('friends', 441, 2, {
      state: 0,
      skill: 3,
      source: 'zh-CN',
      target: 'en-US',
    })

    expect(weilaFetch).toHaveBeenCalledWith('/v2/account/translate/change-friend', {
      body: {
        user_id: 441,
        friend_id: 2,
        state: 0,
        skill: 3,
        source: 'zh-CN',
        target: 'en-US',
      },
    })

    await changeTranslationTarget('friends', 441, 2, {
      state: 1,
      skill: 2,
      source: 'zh-CN',
      target: 'en-US',
    })

    expect(weilaFetch).toHaveBeenLastCalledWith('/v2/account/translate/change-friend', {
      body: {
        user_id: 441,
        friend_id: 2,
        state: 1,
        skill: 2,
        source: 'zh-CN',
        target: 'en-US',
      },
    })
  })

  it('maps group updates and extracts supported languages', async () => {
    weilaFetch
      .mockResolvedValueOnce({
        data: {
          group: {
            group_id: 99,
            name: 'Group',
            avatar: '',
            skill: 2,
            source: 'zh-CN',
            target: 'en-US',
          },
        },
      })
      .mockResolvedValueOnce({ data: { langs: ['zh-CN', 'en-US'] } })

    await expect(
      changeTranslationTarget('groups', 441, 99, {
        state: 1,
        skill: 2,
        source: 'zh-CN',
        target: 'en-US',
      }),
    ).resolves.toMatchObject({ id: 99, number: '' })

    expect(weilaFetch).toHaveBeenNthCalledWith(1, '/v2/account/translate/change-group', {
      body: {
        user_id: 441,
        group_id: 99,
        state: 1,
        skill: 2,
        source: 'zh-CN',
        target: 'en-US',
      },
    })
    await expect(getTranslationLanguages()).resolves.toEqual(['zh-CN', 'en-US'])
    expect(weilaFetch).toHaveBeenNthCalledWith(2, '/v2/account/translate/get-countries-lang', {
      body: { skill: TRANSLATION_SKILL.multiStandard },
    })

    weilaFetch.mockResolvedValueOnce({ data: { langs: ['ja-JP'] } })
    await expect(getTranslationLanguages(TRANSLATION_SKILL.multiContextual)).resolves.toEqual([
      'ja-JP',
    ])
    expect(weilaFetch).toHaveBeenLastCalledWith('/v2/account/translate/get-countries-lang', {
      body: { skill: TRANSLATION_SKILL.multiContextual },
    })
  })

  it('sends member language overrides without a skill', async () => {
    weilaFetch.mockResolvedValue({
      data: {
        member: { ...friend, source: 'de-DE', target: 'fr-FR' },
      },
    })

    await changeGroupMember(441, 99, 2, 'de-DE', 'fr-FR')

    expect(weilaFetch).toHaveBeenCalledWith('/v2/account/translate/change-group-member', {
      body: {
        user_id: 441,
        group_id: 99,
        member_id: 2,
        source: 'de-DE',
        target: 'fr-FR',
      },
    })
  })

  it('reads a single friend instead of the roster', async () => {
    weilaFetch.mockResolvedValue({
      data: { friend: { ...friend, user_id: 97359, nick: '微软翻译' } },
    })

    await expect(getTranslationTarget('friends', 441, 97359)).resolves.toMatchObject({
      id: 97359,
      name: '微软翻译',
    })
    expect(weilaFetch).toHaveBeenCalledWith('/v2/account/translate/get-friend', {
      body: { user_id: 441, friend_id: 97359 },
    })
  })

  it('reads the toggle from state, not from the stored skill', async () => {
    weilaFetch.mockResolvedValue({
      data: { friend: { ...friend, state: 0, skill: 3 } },
    })

    await expect(getTranslationTarget('friends', 441, 97359)).resolves.toMatchObject({
      state: 0,
      skill: 3,
    })
  })

  it('falls back to the skill while groups do not report a state', async () => {
    weilaFetch.mockResolvedValue({
      data: {
        groups: [
          { group_id: 99, name: 'Group', avatar: '', skill: 2, source: 'zh-CN', target: 'en-US' },
        ],
      },
    })

    await expect(getTranslationTargets('groups', 441)).resolves.toMatchObject([
      { id: 99, state: 1, skill: 2 },
    ])
  })

  it('treats a missing friend as not found', async () => {
    weilaFetch.mockResolvedValue({ data: { friend: null } })

    await expect(getTranslationTarget('friends', 441, 1)).resolves.toBeNull()
  })
})

describe('translation setting wire mapping', () => {
  const source = 'ja-JP'
  const target = 'de-DE'
  const states = [undefined, 0, 1] as const
  const skills = [0, 1, 2, 3, 4, 5] as const
  const normalizedSkill = {
    0: TRANSLATION_SKILL.multiStandard,
    1: TRANSLATION_SKILL.basicZhEn,
    2: TRANSLATION_SKILL.premiumZhEn,
    3: TRANSLATION_SKILL.multiStandard,
    4: TRANSLATION_SKILL.multiContextual,
    5: TRANSLATION_SKILL.multiStandard,
  } satisfies Record<number, TranslationSkill>

  it('parses every state and skill pair into the editor domain', () => {
    for (const state of states) {
      for (const skill of skills) {
        const setting = parseTranslationSetting({ state, skill, source, target })

        expect(setting.state).toBe(state ?? (skill === 0 ? 0 : 1))
        expect(setting.skill).toBe(normalizedSkill[skill])
        expect(setting.source).toBe(source)
        expect(setting.target).toBe(target)
      }
    }
  })

  it('keeps a multilingual skill and the pair on an off row', () => {
    expect(parseTranslationSetting({ state: 0, skill: 4, source, target })).toEqual({
      state: 0,
      skill: 4,
      source,
      target,
    })
    expect(parseTranslationSetting({ state: 0, skill: 3, source: '', target: '' })).toEqual({
      state: 0,
      skill: 3,
      source: '',
      target: '',
    })
  })

  it('round-trips every parsed setting through serialization', () => {
    for (const state of states) {
      for (const skill of skills) {
        const parsed = parseTranslationSetting({ state, skill, source, target })

        expect(serializeTranslationSetting(parsed)).toEqual(parsed)
      }
    }
  })

  it('serializes state, skill and pair without change', () => {
    expect(serializeTranslationSetting({ state: 1, skill: 4, source, target })).toEqual({
      state: 1,
      skill: 4,
      source,
      target,
    })
    expect(serializeTranslationSetting({ state: 0, skill: 4, source: '', target: '' })).toEqual({
      state: 0,
      skill: 4,
      source: '',
      target: '',
    })
  })
})
