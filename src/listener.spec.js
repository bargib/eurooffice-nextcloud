/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH or a Nextcloud affiliate company and Euro-Office contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@nextcloud/vue/components/NcRichText', () => ({ getLinkWithPicker: vi.fn() }))

const selector = '#euroofficeViewerFrame'
const flushObserver = () => new Promise(resolve => setTimeout(resolve))

const addViewerWrapper = (parent = document.body) => {
	const wrapper = document.createElement('div')
	const frame = document.createElement('iframe')
	frame.id = 'euroofficeViewerFrame'
	wrapper.appendChild(frame)
	parent.appendChild(wrapper)
	return wrapper
}

describe('listener frame removal', () => {
	beforeAll(async () => {
		document.head.innerHTML = '<link rel="icon" href="/favicon.ico">'
		document.title = 'Files'
		globalThis.OCA = {}
		await import('./listener.js')
	})

	beforeEach(async () => {
		document.body.innerHTML = ''
		await flushObserver()
		document.title = 'report.docx'
		document.querySelector('link[rel="icon"]').setAttribute('href', '/word.ico')
		OCA.Eurooffice.frameSelector = selector
	})

	it('keeps the frame selector when a prerendered neighbour frame is removed', async () => {
		const previous = addViewerWrapper()
		addViewerWrapper()

		previous.remove()
		await flushObserver()

		expect(OCA.Eurooffice.frameSelector).toBe(selector)
		expect(document.title).toBe('report.docx')
		expect(document.querySelector('link[rel="icon"]').getAttribute('href')).toBe('/word.ico')
	})

	it('resets frame selector, title and favicon when the last frame is removed', async () => {
		const current = addViewerWrapper()

		current.remove()
		await flushObserver()

		expect(OCA.Eurooffice.frameSelector).toBeNull()
		expect(document.title).toBe('Files')
		expect(document.querySelector('link[rel="icon"]').getAttribute('href')).toBe('/favicon.ico')
	})

	it('resets title and favicon when the Viewer closes around the frame', async () => {
		const viewer = document.createElement('div')
		viewer.id = 'viewer'
		document.body.appendChild(viewer)
		addViewerWrapper(viewer)

		viewer.remove()
		await flushObserver()

		expect(OCA.Eurooffice.frameSelector).toBeNull()
		expect(document.title).toBe('Files')
		expect(document.querySelector('link[rel="icon"]').getAttribute('href')).toBe('/favicon.ico')
	})

	it('resets title and favicon when the inline editor closes while the Viewer root stays mounted', async () => {
		const viewer = document.createElement('div')
		viewer.id = 'viewer'
		document.body.appendChild(viewer)
		const container = document.createElement('div')
		container.className = 'eurooffice-iframe-container'
		const frame = document.createElement('iframe')
		frame.id = 'euroofficeFrame'
		container.appendChild(frame)
		document.body.appendChild(container)
		OCA.Eurooffice.frameSelector = '#euroofficeFrame'

		frame.remove()
		await flushObserver()

		expect(OCA.Eurooffice.frameSelector).toBeNull()
		expect(document.title).toBe('Files')
		expect(document.querySelector('link[rel="icon"]').getAttribute('href')).toBe('/favicon.ico')
	})

	it('keeps the title of the open viewer file when a hidden previous office frame is removed', async () => {
		const viewer = document.createElement('div')
		viewer.id = 'viewer'
		document.body.appendChild(viewer)
		const previous = addViewerWrapper(viewer)
		document.title = 'photo.jpg - Nextcloud'

		previous.remove()
		await flushObserver()

		expect(document.title).toBe('photo.jpg - Nextcloud')
		expect(document.querySelector('link[rel="icon"]').getAttribute('href')).toBe('/favicon.ico')
	})
})

describe('listener recipient list', () => {
	const toast = { hideToast: vi.fn() }
	const info = vi.fn(() => toast)

	beforeAll(async () => {
		globalThis.OCA ??= {}
		await import('./listener.js')
	})

	beforeEach(async () => {
		document.body.innerHTML = ''
		await flushObserver()
		vi.clearAllMocks()
		vi.stubGlobal('t', (app, text) => text)
		vi.stubGlobal('OCP', { Toast: { info } })
		// Chooses a file at once
		vi.stubGlobal('OC', { dialogs: { filepicker: (title, onSelect) => onSelect('/list.xlsx') } })
		OCA.Eurooffice.frameSelector = selector
	})

	afterEach(() => vi.unstubAllGlobals())

	const chooseList = (request) => {
		document.querySelector(selector).contentWindow.OCA = { Eurooffice: { editorSetRecipient: () => request } }
		OCA.Eurooffice.onRequestMailMergeRecipients(['text/csv'])
	}

	it('hides the message when the editor closes during the request', async () => {
		const editor = addViewerWrapper()
		chooseList(new Promise(() => {}))
		document.body.appendChild(document.createElement('div'))
		await flushObserver()
		expect(info).toHaveBeenCalledTimes(1)
		expect(toast.hideToast).not.toHaveBeenCalled()

		editor.remove()
		await flushObserver()
		expect(toast.hideToast).toHaveBeenCalledTimes(1)
	})

	it('hides the message when the Viewer goes on to another document', async () => {
		const editor = addViewerWrapper()
		chooseList(new Promise(() => {}))
		addViewerWrapper()

		editor.remove()
		await flushObserver()
		expect(toast.hideToast).toHaveBeenCalledTimes(1)
	})

	it('keeps the message for the first list when another choice is ignored', async () => {
		const editor = addViewerWrapper()
		chooseList(new Promise(() => {}))
		chooseList(null)
		expect(info).toHaveBeenCalledTimes(1)

		editor.remove()
		await flushObserver()
		expect(toast.hideToast).toHaveBeenCalledTimes(1)
	})
})
