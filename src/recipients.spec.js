/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH or a Nextcloud affiliate company and Euro-Office contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { showRecipientsLoading } from './recipients.js'

describe('showRecipientsLoading', () => {
	const toast = { hideToast: vi.fn() }
	const info = vi.fn(() => toast)

	beforeEach(() => {
		vi.clearAllMocks()
		vi.stubGlobal('t', (app, text) => text)
		vi.stubGlobal('OCP', { Toast: { info } })
	})

	afterEach(() => vi.unstubAllGlobals())

	it('shows the message at once and hides it when the list is there', async () => {
		let resolve
		const request = new Promise((_resolve) => { resolve = _resolve })

		showRecipientsLoading(request)
		expect(info).toHaveBeenCalledTimes(1)
		await Promise.resolve()
		expect(toast.hideToast).not.toHaveBeenCalled()

		resolve()
		await vi.waitFor(() => expect(toast.hideToast).toHaveBeenCalledTimes(1))
	})

	it('can hide the message before the request is done', () => {
		const hide = showRecipientsLoading(new Promise(() => {}))
		expect(toast.hideToast).not.toHaveBeenCalled()

		hide()
		expect(toast.hideToast).toHaveBeenCalledTimes(1)
	})

	it('shows nothing when an earlier list is still loading', () => {
		expect(showRecipientsLoading(null)).toBeNull()
		expect(info).not.toHaveBeenCalled()
	})
})
