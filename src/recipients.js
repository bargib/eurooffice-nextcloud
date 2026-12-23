/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH or a Nextcloud affiliate company and Euro-Office contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/* global OCP, t */

/**
 * Tell the user that the chosen recipient list is on its way. The editor only shows
 * its own message once it has the list, and the picker is already closed by then.
 *
 * @param {Promise<void>|null} request the request for the list, null when an earlier one is still running
 * @return {Function|null} hides the message before the request is done, null when no message is shown
 */
export function showRecipientsLoading(request) {
	if (!request) {
		return null
	}

	const toast = OCP.Toast.info(t('eurooffice', 'Loading recipients…'), { timeout: -1 })
	const hide = () => toast?.hideToast?.()
	request.finally(hide)
	return hide
}
