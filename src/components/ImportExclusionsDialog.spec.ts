/*!
 * SPDX-FileCopyrightText: 2026 Ferdinand Thiessen <opensource@fthiessen.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { VueWrapper } from '@vue/test-utils'

import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import ImportExclusionsDialog from './ImportExclusionsDialog.vue'
import { clickButton, createOcsError, createTestList } from '../test-utils.ts'

const { copyExclusions, fetchDraws, importExclusions } = vi.hoisted(() => ({ copyExclusions: vi.fn(), fetchDraws: vi.fn(), importExclusions: vi.fn() }))
vi.mock('../api/index.ts', () => ({ copyExclusions, fetchDraws, importExclusions }))

const list = createTestList()
const lastYear = createTestList({ id: '11', name: 'Last year & more' })
const exclusions = [{ giverId: '1', receiverId: '2' }]
const draw = { id: '20', createdAt: 1_766_000_000, outdated: false, notifications: [] }

/**
 * Mount the dialog for importing into the list
 */
async function mountDialog() {
	const wrapper = mount(ImportExclusionsDialog, {
		attachTo: document.body,
		props: { list, lists: [list, lastYear] },
	})
	await flushPromises()
	return wrapper
}

/**
 * Get the radio buttons of the lists to import from
 *
 * @param wrapper - The dialog
 */
function getSources(wrapper: VueWrapper) {
	return wrapper.findAllComponents(NcCheckboxRadioSwitch).filter((option) => option.props('type') === 'radio')
}

/**
 * Get a checkbox of what to import by its label
 *
 * @param wrapper - The dialog
 * @param label - The start of the label
 */
function getCheckbox(wrapper: VueWrapper, label: string) {
	return wrapper.findAllComponents(NcCheckboxRadioSwitch).find((option) => option.props('type') !== 'radio' && option.text().startsWith(label))!
}

/**
 * Select the list to import from and wait until its draws are checked
 *
 * @param wrapper - The dialog
 * @param id - The id of the list
 */
async function selectSource(wrapper: VueWrapper, id: string) {
	await getSources(wrapper).find((option) => option.props('value') === id)!.vm.$emit('update:modelValue', id)
	await flushPromises()
}

/**
 * Get the import button of the dialog
 */
function getImportButton() {
	return [...document.querySelectorAll('button')].find((element) => element.textContent?.trim() === 'Import')!
}

describe('ImportExclusionsDialog', () => {
	beforeEach(() => {
		vi.useFakeTimers()
		copyExclusions.mockReset()
		importExclusions.mockReset()
		fetchDraws.mockReset().mockResolvedValue([draw])
	})

	afterEach(() => {
		vi.useRealTimers()
		document.body.innerHTML = ''
	})

	it('shows the lists of the user including the list itself', async () => {
		const wrapper = await mountDialog()

		expect(getSources(wrapper).map((option) => option.text())).toEqual(['Christmas (this list)', 'Last year & more'])
		expect(getImportButton().disabled).toBe(true)
	})

	it('shows the archived lists last', async () => {
		const wrapper = mount(ImportExclusionsDialog, {
			attachTo: document.body,
			props: { list, lists: [createTestList({ id: '9', name: 'Archived', archivedAt: 1_766_000_000 }), list, lastYear] },
		})
		await flushPromises()

		expect(getSources(wrapper).map((option) => option.text())).toEqual(['Christmas (this list)', 'Last year & more', 'Archived (archived)'])
	})

	it('imports the partners and copies the excluded partners of the selected list', async () => {
		const updated = createTestList({ exclusionsImported: true })
		importExclusions.mockResolvedValue(updated)
		copyExclusions.mockResolvedValue(exclusions)
		const wrapper = await mountDialog()

		await selectSource(wrapper, lastYear.id)
		await clickButton('Import')

		expect(fetchDraws).toHaveBeenCalledWith(lastYear.id)
		expect(importExclusions).toHaveBeenCalledWith(list.id, lastYear.id)
		expect(copyExclusions).toHaveBeenCalledWith(list.id, lastYear.id)
		expect(wrapper.emitted('close')).toEqual([[{ list: updated, exclusions }]])
	})

	it('only copies the excluded partners of a list without draw', async () => {
		fetchDraws.mockResolvedValue([])
		copyExclusions.mockResolvedValue(exclusions)
		const wrapper = await mountDialog()

		await selectSource(wrapper, lastYear.id)
		const partners = getCheckbox(wrapper, 'Partners of the latest draw')
		expect(partners.props('disabled')).toBe(true)
		expect(partners.props('modelValue')).toBe(false)
		expect(partners.text()).toContain('The partners of the selected list have not been drawn yet.')
		await clickButton('Import')

		expect(importExclusions).not.toHaveBeenCalled()
		expect(wrapper.emitted('close')).toEqual([[{ exclusions }]])
	})

	it('can not import while the draws of the selected list are checked', async () => {
		fetchDraws.mockReturnValue(new Promise(() => {}))
		const wrapper = await mountDialog()

		await selectSource(wrapper, lastYear.id)

		expect(getCheckbox(wrapper, 'Partners of the latest draw').props('disabled')).toBe(true)
		expect(document.querySelector('fieldset[aria-busy="true"]')).not.toBeNull()
		expect(getImportButton().disabled).toBe(true)
	})

	it('leaves the check of a list without draw to the server if the draws can not be fetched', async () => {
		fetchDraws.mockRejectedValue(createOcsError(500))
		const wrapper = await mountDialog()

		await selectSource(wrapper, lastYear.id)

		expect(getCheckbox(wrapper, 'Partners of the latest draw').props('disabled')).toBe(false)
		expect(getImportButton().disabled).toBe(false)
	})

	it('ignores the draws of a list that is no longer selected', async () => {
		const { promise: lastYearDraws, resolve: resolveLastYear } = Promise.withResolvers<unknown[]>()
		fetchDraws.mockImplementation((id: string) => id === lastYear.id ? lastYearDraws : Promise.resolve([]))
		const wrapper = await mountDialog()

		await selectSource(wrapper, lastYear.id)
		await selectSource(wrapper, list.id)
		resolveLastYear([draw])
		await flushPromises()

		expect(getCheckbox(wrapper, 'Partners of the latest draw').props('disabled')).toBe(true)
	})

	it('only imports the partners', async () => {
		const updated = createTestList({ exclusionsImported: true })
		importExclusions.mockResolvedValue(updated)
		const wrapper = await mountDialog()

		await selectSource(wrapper, lastYear.id)
		await getCheckbox(wrapper, 'Excluded partners').vm.$emit('update:modelValue', false)
		await clickButton('Import')

		expect(copyExclusions).not.toHaveBeenCalled()
		expect(wrapper.emitted('close')).toEqual([[{ list: updated }]])
	})

	it('only copies the excluded partners', async () => {
		copyExclusions.mockResolvedValue(exclusions)
		const wrapper = await mountDialog()

		await selectSource(wrapper, lastYear.id)
		await getCheckbox(wrapper, 'Partners of the latest draw').vm.$emit('update:modelValue', false)
		await clickButton('Import')

		expect(importExclusions).not.toHaveBeenCalled()
		expect(wrapper.emitted('close')).toEqual([[{ exclusions }]])
	})

	it('does not copy the excluded partners of the list itself', async () => {
		const updated = createTestList({ exclusionsImported: true })
		importExclusions.mockResolvedValue(updated)
		const wrapper = await mountDialog()

		await selectSource(wrapper, list.id)
		expect(getCheckbox(wrapper, 'Excluded partners').props('disabled')).toBe(true)
		expect(getCheckbox(wrapper, 'Excluded partners').props('modelValue')).toBe(false)
		await clickButton('Import')

		expect(importExclusions).toHaveBeenCalledWith(list.id, list.id)
		expect(copyExclusions).not.toHaveBeenCalled()
		expect(wrapper.emitted('close')).toEqual([[{ list: updated }]])
	})

	it('can not import nothing', async () => {
		const wrapper = await mountDialog()

		await selectSource(wrapper, list.id)
		await getCheckbox(wrapper, 'Partners of the latest draw').vm.$emit('update:modelValue', false)

		expect(getImportButton().disabled).toBe(true)
	})

	it('shows the error of the server and stays open', async () => {
		importExclusions.mockRejectedValue(createOcsError(400, 'The partners of Last year have not been drawn yet.'))
		const wrapper = await mountDialog()

		await selectSource(wrapper, lastYear.id)
		await getCheckbox(wrapper, 'Excluded partners').vm.$emit('update:modelValue', false)
		await clickButton('Import')

		expect(document.querySelector('.notecard')?.textContent?.trim()).toBe('The partners of Last year have not been drawn yet.')
		expect(wrapper.emitted('close')).toBeUndefined()
	})

	it('copies the excluded partners when importing the partners fails', async () => {
		// the list has no draw, but its draws could not be checked
		fetchDraws.mockRejectedValue(createOcsError(500))
		importExclusions.mockRejectedValue(createOcsError(400, 'The partners of Last year have not been drawn yet.'))
		copyExclusions.mockResolvedValue(exclusions)
		const wrapper = await mountDialog()

		await selectSource(wrapper, lastYear.id)
		await clickButton('Import')
		expect(copyExclusions).toHaveBeenCalledWith(list.id, lastYear.id)
		expect(document.body.textContent).toContain('The excluded partners were copied, but the partners of the latest draw could not be imported: The partners of Last year have not been drawn yet.')
		expect(wrapper.emitted('close')).toBeUndefined()

		await clickButton('Cancel')
		expect(wrapper.emitted('close')).toEqual([[{ exclusions }]])
	})

	it('shows both errors if importing and copying fail', async () => {
		importExclusions.mockRejectedValue(createOcsError(400, 'The partners of Last year have not been drawn yet.'))
		copyExclusions.mockRejectedValue(createOcsError(400, 'The list is archived.'))
		const wrapper = await mountDialog()

		await selectSource(wrapper, lastYear.id)
		await clickButton('Import')

		expect(document.querySelector('.notecard')?.textContent?.trim()).toBe('The partners of Last year have not been drawn yet. The list is archived.')
		expect(wrapper.emitted('close')).toBeUndefined()
	})

	it('returns the imported partners when copying fails', async () => {
		const updated = createTestList({ exclusionsImported: true })
		importExclusions.mockResolvedValue(updated)
		copyExclusions.mockRejectedValue(createOcsError(404, 'Not found'))
		const wrapper = await mountDialog()

		await selectSource(wrapper, lastYear.id)
		await clickButton('Import')
		expect(document.body.textContent).toContain('The partners of the latest draw were imported, but the excluded partners could not be copied: Not found')
		expect(wrapper.emitted('close')).toBeUndefined()

		await clickButton('Cancel')
		expect(wrapper.emitted('close')).toEqual([[{ list: updated }]])
	})
})
