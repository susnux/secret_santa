<!--
 - SPDX-FileCopyrightText: 2026 Ferdinand Thiessen <opensource@fthiessen.de>
 - SPDX-License-Identifier: AGPL-3.0-or-later
-->

<script setup lang="ts">
import type { IExclusion, ISecretSantaList } from '../models/types.ts'

import { t } from '@nextcloud/l10n'
import { computed, ref, watch } from 'vue'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import { copyExclusions, fetchDraws, importExclusions } from '../api/index.ts'
import { getOcsErrorMessage } from '../utils/errors.ts'
import { PLAIN_TEXT } from '../utils/l10n.ts'
import logger from '../utils/logger.ts'

export interface IImportResult {
	/** The list, if the partners of a draw were imported */
	list?: ISecretSantaList
	/** All exclusions of the list set by hand, if exclusions were copied */
	exclusions?: IExclusion[]
}

const props = defineProps<{
	/** The list to import the exclusions into */
	list: ISecretSantaList
	/** The lists of the user including the archived ones, the partners of their latest draw can be imported */
	lists: ISecretSantaList[]
}>()

const emit = defineEmits<{
	close: [result?: IImportResult]
}>()

const sourceListId = ref<string>()
const importPartners = ref(true)
const copyExcluded = ref(true)

/** Copying the exclusions of the list itself changes nothing */
const canCopy = computed(() => sourceListId.value !== props.list.id)

/** Whether the selected list has a draw, undefined while it is checked */
const sourceHasDraw = ref<boolean>()
const checkingDraws = computed(() => sourceListId.value !== undefined && sourceHasDraw.value === undefined)
let drawCheck = 0

watch(sourceListId, async (listId) => {
	sourceHasDraw.value = undefined
	if (listId === undefined) {
		return
	}
	const check = ++drawCheck
	let hasDraw = true
	try {
		hasDraw = (await fetchDraws(listId)).length > 0
	} catch (e) {
		// the server refuses importing the partners of a list without draw
		logger.warn('Could not check the draws of the list', { error: e })
	}
	if (check === drawCheck) {
		sourceHasDraw.value = hasDraw
	}
})

const willImportPartners = computed(() => importPartners.value && sourceHasDraw.value === true)
const willCopy = computed(() => copyExcluded.value && canCopy.value)

/** The lists to import from, the archived lists last */
const sources = computed(() => [
	...props.lists.filter(({ archivedAt }) => archivedAt === null),
	...props.lists.filter(({ archivedAt }) => archivedAt !== null),
])

/**
 * Get the label of a list to import from
 *
 * @param source - The list
 */
function getLabel(source: ISecretSantaList): string {
	if (source.id === props.list.id) {
		return t('secret_santa', '{name} (this list)', { name: source.name }, PLAIN_TEXT)
	}
	if (source.archivedAt !== null) {
		return t('secret_santa', '{name} (archived)', { name: source.name }, PLAIN_TEXT)
	}
	return source.name
}

const saved = ref<IImportResult>()
const error = ref('')
const loading = ref(false)

const buttons = computed<InstanceType<typeof NcDialog>['buttons']>(() => [
	{
		variant: 'tertiary',
		label: t('secret_santa', 'Cancel'),
	},
	{
		type: 'submit',
		variant: 'primary',
		label: t('secret_santa', 'Import'),
		disabled: loading.value || !sourceListId.value || checkingDraws.value || !(willImportPartners.value || willCopy.value),
		callback: save,
	},
])

/**
 * Get the message of a failed import
 *
 * @param e - The error of the request
 */
function getErrorMessage(e: unknown): string {
	logger.error('Failed to import the exclusions', { error: e })
	return getOcsErrorMessage(e) ?? t('secret_santa', 'Could not import the exclusions.')
}

/**
 * Import the partners and copy the exclusions of the selected list independently of each other.
 * The dialog stays open if one of them failed.
 */
async function save() {
	if (!sourceListId.value) {
		return false
	}
	error.value = ''
	loading.value = true
	let partnersError: string | undefined
	let copyError: string | undefined
	if (willImportPartners.value) {
		try {
			saved.value = { ...saved.value, list: await importExclusions(props.list.id, sourceListId.value) }
		} catch (e) {
			partnersError = getErrorMessage(e)
		}
	}
	if (willCopy.value) {
		try {
			saved.value = { ...saved.value, exclusions: await copyExclusions(props.list.id, sourceListId.value) }
		} catch (e) {
			copyError = getErrorMessage(e)
		}
	}
	loading.value = false

	if (partnersError !== undefined && copyError !== undefined) {
		error.value = partnersError === copyError ? partnersError : `${partnersError} ${copyError}`
	} else if (partnersError !== undefined) {
		error.value = willCopy.value
			? t('secret_santa', 'The excluded partners were copied, but the partners of the latest draw could not be imported: {error}', { error: partnersError }, PLAIN_TEXT)
			: partnersError
	} else if (copyError !== undefined) {
		error.value = willImportPartners.value
			? t('secret_santa', 'The partners of the latest draw were imported, but the excluded partners could not be copied: {error}', { error: copyError }, PLAIN_TEXT)
			: copyError
	}
	return error.value ? false : undefined
}

/**
 * @param open - The new open state of the dialog
 */
function onUpdateOpen(open: boolean) {
	if (!open) {
		emit('close', saved.value)
	}
}
</script>

<template>
	<NcDialog
		isForm
		:buttons="buttons"
		:name="t('secret_santa', 'Import exclusions')"
		@update:open="onUpdateOpen">
		<p>
			{{ t('secret_santa', 'Participants are matched by their account or email address, participants who are not on both lists are ignored.') }}
		</p>
		<p :class="$style.importExclusionsDialog__hint">
			{{ t('secret_santa', 'Import again after adding participants.') }}
		</p>
		<fieldset :class="$style.importExclusionsDialog__fieldset">
			<legend :class="$style.importExclusionsDialog__legend">
				{{ t('secret_santa', 'Import from:') }}
			</legend>
			<NcCheckboxRadioSwitch
				v-for="source in sources"
				:key="source.id"
				v-model="sourceListId"
				type="radio"
				name="secret-santa-import-source"
				:value="source.id">
				{{ getLabel(source) }}
			</NcCheckboxRadioSwitch>
		</fieldset>
		<fieldset :class="$style.importExclusionsDialog__fieldset" :aria-busy="checkingDraws">
			<legend :class="$style.importExclusionsDialog__legend">
				{{ t('secret_santa', 'Import:') }}
			</legend>
			<NcCheckboxRadioSwitch
				:modelValue="importPartners && sourceHasDraw !== false"
				:disabled="checkingDraws || sourceHasDraw === false"
				@update:modelValue="importPartners = $event">
				{{ t('secret_santa', 'Partners of the latest draw') }}
				<template #description>
					<template v-if="sourceHasDraw === false">
						{{ t('secret_santa', 'The partners of the selected list have not been drawn yet.') }}
					</template>
					<template v-else>
						{{ t('secret_santa', 'Nobody draws the partner they drew in the latest draw. These exclusions are not shown, as they would reveal who drew whom.') }}
					</template>
				</template>
			</NcCheckboxRadioSwitch>
			<NcCheckboxRadioSwitch
				:modelValue="copyExcluded && canCopy"
				:disabled="!canCopy"
				@update:modelValue="copyExcluded = $event">
				{{ t('secret_santa', 'Excluded partners, e.g. couples') }}
				<template #description>
					{{ t('secret_santa', 'Copies the exclusions that were set by hand. They are added to the exclusions of this list and can be changed afterwards.') }}
				</template>
			</NcCheckboxRadioSwitch>
		</fieldset>
		<NcNoteCard v-if="error" type="error" :text="error" />
	</NcDialog>
</template>

<style module>
.importExclusionsDialog__hint {
	color: var(--color-text-maxcontrast);
}

.importExclusionsDialog__fieldset {
	margin-block: calc(2 * var(--default-grid-baseline));
}

.importExclusionsDialog__legend {
	font-weight: bold;
}
</style>
