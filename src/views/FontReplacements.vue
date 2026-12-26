<!--
   SPDX-FileCopyrightText: 2026 Euro-Office contributors
   SPDX-License-Identifier: AGPL-3.0-only
-->
<template>
	<div v-if="available" class="font-replacements">
		<h3>{{ t('eurooffice', 'Font replacements') }}</h3>
		<p class="settings-hint">
			{{ t('eurooffice', 'Choose which installed font to use when a document asks for a font that is not installed. The document itself is not changed.') }}
		</p>

		<div v-if="lines.length > 0" class="font-replacements__scroll">
			<table class="font-replacements__table">
				<thead>
					<tr>
						<th>{{ t('eurooffice', 'Missing font') }}</th>
						<th>{{ t('eurooffice', 'Use instead') }}</th>
						<th>{{ t('eurooffice', 'Status') }}</th>
						<th><span class="hidden-visually">{{ t('eurooffice', 'Actions') }}</span></th>
					</tr>
				</thead>
				<tbody>
					<template v-for="row in lines" :key="row.id ?? row.font ?? 'toggle'">
						<tr v-if="row.count">
							<td colspan="4">
								<NcButton variant="tertiary" :aria-expanded="expanded ? 'true' : 'false'" @click="expanded = !expanded">
									<template #icon>
										<span aria-hidden="true">{{ expanded ? '▾' : '▸' }}</span>
									</template>
									{{ t('eurooffice', 'Automatic replacements ({count})', { count: row.count }) }}
								</NcButton>
							</td>
						</tr>
						<tr v-else-if="row.id !== undefined" :data-id="row.id">
							<td>
								<NcTextField
									v-model="row.font"
									label-outside
									:aria-label="t('eurooffice', 'Missing font')"
									:disabled="saving" />
							</td>
							<td>
								<NcSelect
									v-model="row.replacement"
									:options="familiesFor(row)"
									:filter-by="isMatch"
									:clearable="false"
									:aria-label-combobox="t('eurooffice', 'Use instead')"
									:placeholder="t('eurooffice', 'Choose or type a font')"
									:disabled="saving"
									@search="row.search = $event">
									<template #selected-option="{ label }">
										<span class="font-replacements__name">{{ label }}</span>
									</template>
								</NcSelect>
							</td>
							<td class="font-replacements__status">
								{{ statusText(row) }}
							</td>
							<td>
								<NcButton
									variant="tertiary"
									:aria-label="t('eurooffice', 'Remove the replacement for {name}', { name: row.font }, undefined, { escape: false })"
									:disabled="saving"
									@click="removeRow(row)">
									<template #icon>
										<span class="icon-delete" aria-hidden="true" />
									</template>
								</NcButton>
							</td>
						</tr>
						<tr v-else class="font-replacements__automatic">
							<td>{{ row.font }}</td>
							<td>{{ row.replacement }}</td>
							<td>{{ t('eurooffice', 'Automatic') }}</td>
							<td>
								<NcButton
									variant="tertiary"
									:aria-label="t('eurooffice', 'Change the replacement for {name}', { name: row.font }, undefined, { escape: false })"
									:disabled="saving"
									@click="addRow(row.font, row.replacement, row.font)">
									{{ t('eurooffice', 'Change') }}
								</NcButton>
							</td>
						</tr>
					</template>
				</tbody>
			</table>
		</div>

		<NcNoteCard v-if="errorMessage" type="error" class="font-replacements__note">
			{{ errorMessage }}
			<NcButton v-if="conflict" @click="reload">
				{{ t('eurooffice', 'Discard my changes and load the list again') }}
			</NcButton>
		</NcNoteCard>
		<NcNoteCard v-else-if="needsRegeneration && !regenerating" type="info" class="font-replacements__note">
			{{ t('eurooffice', 'The saved font replacements take effect after the next regeneration.') }}
			<NcButton @click="$emit('regenerate')">
				{{ t('eurooffice', 'Regenerate') }}
			</NcButton>
		</NcNoteCard>

		<div class="font-replacements__actions">
			<NcButton :disabled="saving" @click="addRow()">
				<template #icon>
					<span class="icon-add" aria-hidden="true" />
				</template>
				{{ t('eurooffice', 'Add replacement') }}
			</NcButton>
			<NcButton variant="primary" :disabled="saving || !changed" @click="save">
				{{ t('eurooffice', 'Save') }}
			</NcButton>
		</div>
	</div>
</template>

<script>
import axios from '@nextcloud/axios'
import { t } from '@nextcloud/l10n'
import { generateUrl } from '@nextcloud/router'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import NcSelect from '@nextcloud/vue/components/NcSelect'
import NcTextField from '@nextcloud/vue/components/NcTextField'

let nextId = 0

/**
 * Two names are the same font if only case, spaces, dashes and commas differ, like on the document server.
 *
 * @param {string} name the name of a font
 */
function getKey(name) {
	return name.replace(/[-, ]/g, '').toLowerCase()
}

/**
 * The list as it is sent to the document server: trimmed and without empty rows.
 *
 * @param {Array<{font: string, replacement: string}>} rows the rows
 */
function toList(rows) {
	return rows
		.map(({ font, replacement }) => ({ font: font.trim(), replacement: replacement.trim() }))
		.filter(({ font, replacement }) => font || replacement)
}

export default {
	name: 'FontReplacements',

	components: { NcButton, NcNoteCard, NcSelect, NcTextField },

	props: {
		/** Whether the document server is regenerating its fonts */
		regenerating: {
			type: Boolean,
			default: false,
		},
	},

	emits: ['regenerate'],

	data() {
		return {
			// Hidden until loaded: older document servers have no font replacements
			available: false,
			rows: [],
			// The list the rows started from, and its revision
			original: [],
			revision: '',
			// The list on the document server with the status of each line
			current: [],
			needsRegeneration: false,
			families: [],
			// What the editors use by themselves for common fonts that are missing
			automatic: [],
			// Whether the automatic rows are shown
			expanded: false,
			saving: false,
			conflict: false,
			errorMessage: '',
		}
	},

	computed: {
		/**
		 * The rows as they are shown: the saved ones, the new ones and, below a button that shows
		 * them, the automatic ones. A row that is changed or removed stays where it is until the
		 * list is saved, also when the automatic ones are hidden.
		 */
		lines() {
			const inPlaceOf = (font) => this.rows.find(({ place }) => place === font)
			const automatic = new Map(this.automatic.map((item) => [getKey(item.font), inPlaceOf(item.font) ?? item]))
			const saved = this.original.map(({ font }, index) => {
				const key = getKey(font)
				const line = this.rows.find((row) => row.index === index) ?? automatic.get(key)
				automatic.delete(key)
				return line
			})
			const own = saved.filter(Boolean)
			const others = [...automatic.values()]
			const added = this.rows.filter((row) => !own.includes(row) && !others.includes(row))
			const changed = others.filter(({ id }) => id !== undefined)
			const count = others.length - changed.length
			return [...own, ...added, ...(count ? [{ count }] : []), ...(this.expanded ? others : changed)]
		},

		changed() {
			return JSON.stringify(toList(this.rows)) !== JSON.stringify(this.original)
		},
	},

	watch: {
		regenerating(running) {
			if (!running) this.load()
		},
	},

	mounted() {
		this.load()
	},

	methods: {
		t,

		async load() {
			try {
				const { data } = await axios.get(generateUrl('/apps/eurooffice/ajax/fonts/replacements'))
				this.available = data.available !== false
				if (!this.available) return
				this.current = data.replacements ?? []
				this.needsRegeneration = Boolean(data.needsRegeneration)
				// Keep what the user is typing, with the revision it is based on
				if (!this.changed) this.edit(data)
			} catch (e) {
				this.available = true
				this.showError(t('eurooffice', 'Failed to load the font replacements: {error}', { error: this.errorOf(e) }, undefined, { escape: false }))
				return
			}
			try {
				const { data } = await axios.get(generateUrl('/apps/eurooffice/ajax/fonts/families'))
				this.families = data.families ?? []
				this.automatic = data.automatic ?? []
			} catch {
				// only suggestions, any name can be typed
			}
		},

		edit({ revision, replacements }) {
			this.revision = revision
			this.original = toList(replacements ?? [])
			this.rows = this.original.map((item, index) => ({ ...item, id: nextId++, index }))
		},

		/**
		 * @param {string} font the missing font
		 * @param {string} replacement the font to use instead
		 * @param {string} place the automatic row that it is shown in place of
		 */
		addRow(font = '', replacement = '', place = '') {
			const id = nextId++
			this.rows.push({ id, font, replacement, place })
			// a new row may be far above the button
			if (!font) this.$nextTick(() => this.$el.querySelector(`[data-id="${id}"] input`).focus())
		},

		isMatch(family, label, search) {
			return getKey(family).includes(getKey(search))
		},

		familiesFor({ search }) {
			// A font that was just uploaded is not known yet, so any name can be typed. It comes
			// last: Enter takes the first match.
			const name = search?.trim()
			return !name || this.families.some((family) => getKey(family) === getKey(name)) ? this.families : [...this.families, name]
		},

		removeRow(row) {
			this.rows = this.rows.filter(({ id }) => id !== row.id)
		},

		reload() {
			this.clearError()
			this.rows = []
			this.original = []
			this.load()
		},

		async save() {
			this.clearError()
			const replacements = toList(this.rows)
			if (replacements.some(({ font, replacement }) => !font || !replacement)) {
				this.showError(t('eurooffice', 'Enter both the missing font and the font to use instead.'))
				return
			}
			this.saving = true
			try {
				const { data } = await axios.put(generateUrl('/apps/eurooffice/ajax/fonts/replacements'), {
					revision: this.revision,
					replacements,
				})
				this.current = data.replacements
				this.needsRegeneration = data.needsRegeneration
				this.edit(data)
			} catch (e) {
				this.conflict = e.response?.status === 409
				if (this.conflict) {
					this.showError(t('eurooffice', 'The font replacements were changed somewhere else in the meantime. Your changes were not saved.'))
				} else if (e.response?.data?.code === 'not-writable') {
					this.showError(t('eurooffice', 'The document server cannot change the file with the font replacements. Your changes were not saved.'))
				} else {
					this.showError(t('eurooffice', 'Saving the font replacements failed: {error}', { error: this.errorOf(e) }, undefined, { escape: false }))
				}
			} finally {
				this.saving = false
			}
		},

		statusText(row) {
			const [item] = toList([row])
			const saved = item && this.current.find(({ font, replacement }) => font === item.font && replacement === item.replacement)
			switch (saved?.status) {
			case 'active':
				// The files are written before the services have restarted
				return this.regenerating ? t('eurooffice', 'Regenerating…') : t('eurooffice', 'Active')
			case 'pending':
				return this.regenerating ? t('eurooffice', 'Regenerating…') : t('eurooffice', 'Not applied yet')
			case 'replacement-missing':
				return t('eurooffice', 'Replacement not installed')
			case 'font-installed':
				return t('eurooffice', 'Not needed, the font is installed')
			case 'not-supported':
				return t('eurooffice', 'Not possible for symbol fonts')
			default:
				return item ? t('eurooffice', 'Not saved') : ''
			}
		},

		errorOf(e) {
			return e.response?.data?.error || e.message
		},

		showError(message) {
			this.errorMessage = message
		},

		clearError() {
			this.errorMessage = ''
			this.conflict = false
		},
	},
}
</script>

<style scoped lang="scss">
.font-replacements {
	display: flex;
	flex-direction: column;
	gap: 12px;
	margin-top: 24px;

	h3,
	.settings-hint {
		margin: 0;
	}

	h3 {
		font-size: 1.1em;
		font-weight: bold;
	}

	&__scroll {
		overflow-x: auto;
	}

	&__table {
		width: 100%;
		min-width: 560px;
		max-width: 900px;
		// the columns stay where they are when a row gets or loses its fields
		table-layout: fixed;

		th:nth-child(1) {
			width: 30%;
		}

		th:nth-child(2) {
			width: 35%;
		}

		th:nth-child(4) {
			width: 100px;
		}

		th,
		td {
			padding: 4px 8px 4px 0;
			text-align: start;
			vertical-align: middle;
		}

		th {
			color: var(--color-text-maxcontrast);
		}

		.v-select {
			width: 100%;
			min-width: 0;
			margin: 0;

			:deep(.vs__selected) {
				min-width: 0;
				max-width: 100%;
			}

			// the search field takes no room from the chosen font while the list is closed
			&:not(.vs--open) :deep(.vs__selected ~ .vs__search) {
				position: absolute;
				width: 0;
				padding: 0;
			}
		}
	}

	&__name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	&__automatic td {
		color: var(--color-text-maxcontrast);

		&:nth-child(-n + 2) {
			padding-inline-start: 12px;
		}
	}

	&__note {
		margin: 0;
	}

	&__actions {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}
}
</style>
