/**
 * SPDX-FileCopyrightText: 2026 Euro-Office contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import axios from '@nextcloud/axios'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import FontReplacements from './FontReplacements.vue'

vi.mock('@nextcloud/axios', () => ({ default: { get: vi.fn(), put: vi.fn() } }))

const garamond = { font: 'Garamond', replacement: 'EB Garamond', status: 'active' }
const consolas = { font: 'Consolas', replacement: 'Liberation Mono', status: 'pending' }

/**
 * Sets what the document server answers.
 *
 * @param {object} list answer for the font replacements
 * @param {Array<{font: string, replacement: string}>} automatic what the editors use by themselves
 */
function serve(list, automatic = []) {
	axios.get.mockImplementation(async (url) => ({
		data: url.endsWith('/families') ? { families: ['EB Garamond', 'Liberation Mono'], automatic } : list,
	}))
}

/** Mounts the section and waits until it has loaded. */
async function mountLoaded() {
	const wrapper = mount(FontReplacements)
	await flushPromises()
	return wrapper
}

const selects = (wrapper) => wrapper.findAllComponents(NcSelect)
const names = (wrapper) => wrapper.findAll('tbody tr td:first-child input')
const values = (wrapper) => names(wrapper).flatMap((input, i) => [input.element.value, selects(wrapper)[i].props('modelValue')])
const statuses = (wrapper) => wrapper.findAll('.font-replacements__status').map((cell) => cell.text())
const button = (wrapper, text) => wrapper.findAll('button').find((b) => b.text() === text)

describe('FontReplacements', () => {
	beforeEach(() => {
		vi.clearAllMocks()
		serve({ revision: 'r1', needsRegeneration: true, replacements: [garamond, consolas] })
	})

	it('stays hidden when the document server has no font replacements', async () => {
		serve({ available: false })
		expect((await mountLoaded()).text()).toBe('')
	})

	it('shows the list with its status and suggests the installed fonts', async () => {
		const wrapper = await mountLoaded()
		expect(values(wrapper)).toEqual(['Garamond', 'EB Garamond', 'Consolas', 'Liberation Mono'])
		expect(statuses(wrapper)).toEqual(['Active', 'Not applied yet'])
		// all of them, also when a font is chosen already
		const options = () => selects(wrapper)[0].props('options')
		expect(options()).toEqual(['EB Garamond', 'Liberation Mono'])
		await selects(wrapper)[0].vm.$emit('search', 'liberation mono')
		expect(options()).toEqual(['EB Garamond', 'Liberation Mono'])
		await selects(wrapper)[0].vm.$emit('search', 'Just uploaded')
		expect(options()).toEqual(['EB Garamond', 'Liberation Mono', 'Just uploaded'])
		const isMatch = selects(wrapper)[0].props('filterBy')
		expect(['LIBERATION', 'liberation-m', 'ebgar', 'arial'].map((text) => options().filter((family) => isMatch(family, family, text))[0]))
			.toEqual(['Liberation Mono', 'Liberation Mono', 'EB Garamond', undefined])
	})

	it('saves the whole list with its revision, without empty rows', async () => {
		const wrapper = await mountLoaded()
		expect(button(wrapper, 'Save').attributes('disabled')).toBeDefined()

		await button(wrapper, 'Add replacement').trigger('click')
		await button(wrapper, 'Add replacement').trigger('click')
		await names(wrapper)[2].setValue(' Georgia ')
		await selects(wrapper)[2].vm.$emit('update:modelValue', 'Gelasio')
		expect(statuses(wrapper)).toEqual(['Active', 'Not applied yet', 'Not saved', ''])

		const georgia = { font: 'Georgia', replacement: 'Gelasio' }
		axios.put.mockResolvedValue({
			data: { revision: 'r2', needsRegeneration: true, replacements: [garamond, consolas, { ...georgia, status: 'replacement-missing' }] },
		})
		await button(wrapper, 'Save').trigger('click')
		await flushPromises()

		expect(axios.put.mock.calls[0][1]).toEqual({
			revision: 'r1',
			replacements: [
				{ font: 'Garamond', replacement: 'EB Garamond' },
				{ font: 'Consolas', replacement: 'Liberation Mono' },
				georgia,
			],
		})
		expect(statuses(wrapper)).toEqual(['Active', 'Not applied yet', 'Replacement not installed'])
		expect(button(wrapper, 'Save').attributes('disabled')).toBeDefined()
	})

	it('shows what is used automatically and keeps a changed row in its place until it is saved', async () => {
		const automatic = [
			{ font: 'Consolas', replacement: 'Open Sans' },
			{ font: 'Georgia', replacement: 'Caladea' },
			{ font: 'Rockwell', replacement: 'Open Sans' },
			{ font: 'Verdana', replacement: 'DejaVu Sans' },
		]
		serve({ revision: 'r1', needsRegeneration: true, replacements: [consolas] }, automatic)
		const wrapper = await mountLoaded()
		const toggle = () => wrapper.find('button[aria-expanded]')
		const cells = () => wrapper.findAll('tbody tr td:first-child:not([colspan])')
		// the rows with fields have a *
		const fonts = () => cells().map((cell) => cell.find('input').exists() ? cell.find('input').element.value + '*' : cell.text())
		const press = (font) => cells()[fonts().findIndex((name) => name.replace('*', '') === font)].element.parentElement.querySelector('td:last-child button').click()
		expect(fonts()).toEqual(['Consolas*'])
		expect(toggle().text()).toContain('Automatic replacements (3)')
		await toggle().trigger('click')
		expect(toggle().attributes('aria-expanded')).toBe('true')
		expect(fonts()).toEqual(['Consolas*', 'Georgia', 'Rockwell', 'Verdana'])

		press('Rockwell')
		await flushPromises()
		await button(wrapper, 'Add replacement').trigger('click')
		expect(fonts()).toEqual(['Consolas*', '*', 'Georgia', 'Rockwell*', 'Verdana'])
		expect(selects(wrapper)[2].props('modelValue')).toBe('Open Sans')

		// what is not saved stays visible
		await toggle().trigger('click')
		expect(toggle().text()).toContain('Automatic replacements (2)')
		expect(fonts()).toEqual(['Consolas*', '*', 'Rockwell*'])
		await toggle().trigger('click')

		press('Rockwell')
		await flushPromises()
		expect(fonts()).toEqual(['Consolas*', '*', 'Georgia', 'Rockwell', 'Verdana'])

		press('Rockwell')
		await flushPromises()
		const rockwell = { font: 'Rockwell', replacement: 'Open Sans', status: 'pending' }
		axios.put.mockResolvedValue({ data: { revision: 'r2', needsRegeneration: true, replacements: [consolas, rockwell] } })
		await button(wrapper, 'Save').trigger('click')
		await flushPromises()
		expect(fonts()).toEqual(['Consolas*', 'Rockwell*', 'Georgia', 'Verdana'])

		// a removed row becomes automatic, also in its place and when the others are hidden
		press('Consolas')
		await flushPromises()
		expect(fonts()).toEqual(['Consolas', 'Rockwell*', 'Georgia', 'Verdana'])
		press('Consolas')
		await flushPromises()
		expect(fonts()).toEqual(['Consolas*', 'Rockwell*', 'Georgia', 'Verdana'])
		press('Consolas')
		await flushPromises()
		await toggle().trigger('click')
		expect(fonts()).toEqual(['Consolas', 'Rockwell*'])
		axios.put.mockResolvedValue({ data: { revision: 'r3', needsRegeneration: true, replacements: [rockwell] } })
		await button(wrapper, 'Save').trigger('click')
		await flushPromises()
		expect(fonts()).toEqual(['Rockwell*'])
		expect(toggle().text()).toContain('Automatic replacements (3)')
	})

	it('does not send a row with only one font', async () => {
		const wrapper = await mountLoaded()
		await names(wrapper)[0].setValue('')
		await button(wrapper, 'Save').trigger('click')
		expect(axios.put).not.toHaveBeenCalled()
		expect(wrapper.text()).toContain('Enter both the missing font')
	})

	it('keeps the changes after a conflict until the list is loaded again', async () => {
		const wrapper = await mountLoaded()
		await wrapper.findAll('tbody input')[0].setValue('Georgia')
		axios.put.mockRejectedValue({ response: { status: 409, data: { error: 'changed' } } })
		await button(wrapper, 'Save').trigger('click')
		await flushPromises()
		expect(values(wrapper)[0]).toBe('Georgia')

		serve({ revision: 'r2', needsRegeneration: false, replacements: [consolas] })
		await button(wrapper, 'Discard my changes and load the list again').trigger('click')
		await flushPromises()
		expect(values(wrapper)).toEqual(['Consolas', 'Liberation Mono'])
		expect(wrapper.text()).not.toContain('Your changes were not saved')
	})

	it('explains when the document server cannot change the file', async () => {
		const wrapper = await mountLoaded()
		await wrapper.findAll('tbody input')[0].setValue('Georgia')
		axios.put.mockRejectedValue({ response: { status: 500, data: { error: 'x', code: 'not-writable' } } })
		await button(wrapper, 'Save').trigger('click')
		await flushPromises()
		expect(wrapper.text()).toContain('cannot change the file')
	})

	it('shows a running regeneration, then the new status without losing changes', async () => {
		const wrapper = await mountLoaded()
		await button(wrapper, 'Regenerate').trigger('click')
		expect(wrapper.emitted('regenerate')).toHaveLength(1)

		await wrapper.setProps({ regenerating: true })
		expect(statuses(wrapper)).toEqual(['Regenerating…', 'Regenerating…'])
		expect(button(wrapper, 'Regenerate')).toBeUndefined()

		await wrapper.findAll('tbody input')[0].setValue('Georgia')
		serve({ revision: 'r2', needsRegeneration: false, replacements: [garamond, { ...consolas, status: 'active' }] })
		await wrapper.setProps({ regenerating: false })
		await flushPromises()
		expect(values(wrapper)[0]).toBe('Georgia')
		expect(statuses(wrapper)).toEqual(['Not saved', 'Active'])

		// based on the old list, so a change made elsewhere is still noticed
		axios.put.mockRejectedValue({ response: { status: 409 } })
		await button(wrapper, 'Save').trigger('click')
		expect(axios.put.mock.calls[0][1].revision).toBe('r1')
	})
})
