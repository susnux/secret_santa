<!--
 - SPDX-FileCopyrightText: 2026 Ferdinand Thiessen <opensource@fthiessen.de>
 - SPDX-License-Identifier: AGPL-3.0-or-later
-->

<script setup lang="ts">
import type { IExclusion, ISecretSantaList } from '../models/types.ts'

import { t } from '@nextcloud/l10n'
import { computed, ref } from 'vue'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import { copyExclusions, importExclusions } from '../api/index.ts'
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
		disabled: loading.value || !sourceListId.value || !(importPartners.value || (copyExcluded.value && canCopy.value)),
		callback: save,
	},
])

/**
 * Import the partners and copy the exclusions of the selected list, the dialog stays open on failure
 */
async function save() {
	if (!sourceListId.value) {
		return false
	}
	error.value = ''
	loading.value = true
	try {
		if (importPartners.value) {
			saved.value = { ...saved.value, list: await importExclusions(props.list.id, sourceListId.value) }
		}
		if (copyExcluded.value && canCopy.value) {
			saved.value = { ...saved.value, exclusions: await copyExclusions(props.list.id, sourceListId.value) }
		}
	} catch (e) {
		logger.error('Failed to import the exclusions', { error: e })
		error.value = getOcsErrorMessage(e) ?? t('secret_santa', 'Could not import the exclusions.')
		return false
	} finally {
		loading.value = false
	}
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
		<fieldset :class="$style.importExclusionsDialog__fieldset">
			<legend :class="$style.importExclusionsDialog__legend">
				{{ t('secret_santa', 'Import:') }}
			</legend>
			<NcCheckboxRadioSwitch v-model="importPartners">
				{{ t('secret_santa', 'Partners of the latest draw') }}
				<template #description>
					{{ t('secret_santa', 'Nobody draws the partner they drew in the latest draw. These exclusions are not shown, as they would reveal who drew whom.') }}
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
