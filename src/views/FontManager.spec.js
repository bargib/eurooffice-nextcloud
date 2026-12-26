/**
 * SPDX-FileCopyrightText: 2026 Euro-Office contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import axios from '@nextcloud/axios'
import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import FontManager from './FontManager.vue'

vi.mock('@nextcloud/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), delete: vi.fn() } }))

it('updates the status of the font replacements after a font is uploaded or deleted', async () => {
	let status = 'replacement-missing'
	axios.get.mockImplementation(async (url) => {
		if (url.endsWith('/replacements')) {
			return { data: { revision: 'r1', needsRegeneration: false, replacements: [{ font: 'Garamond', replacement: 'EB Garamond', status }] } }
		}
		return { data: { families: [], status: 'idle', fonts: [{ name: 'EBGaramond.ttf', size: 1 }] } }
	})
	const wrapper = mount(FontManager)
	await flushPromises()
	const text = () => wrapper.find('.font-replacements__status').text()
	expect(text()).toBe('Replacement not installed')

	status = 'pending'
	const input = wrapper.find('input[type=file]')
	Object.defineProperty(input.element, 'files', { value: [new File(['x'], 'EBGaramond.ttf')] })
	await input.trigger('change')
	await flushPromises()
	expect(text()).toBe('Not applied yet')

	status = 'replacement-missing'
	await wrapper.find('.font-manager__item button').trigger('click')
	await flushPromises()
	expect(text()).toBe('Replacement not installed')
})
