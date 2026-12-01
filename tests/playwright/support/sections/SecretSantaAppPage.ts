/*!
 * SPDX-FileCopyrightText: 2026 Ferdinand Thiessen <opensource@fthiessen.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { Locator, Page } from '@playwright/test'

import { expect } from '@playwright/test'

/**
 * Page object for the Secret Santa app
 */
export class SecretSantaAppPage {
	constructor(private readonly page: Page) {}

	/**
	 * Open the start page of the app
	 */
	async open(): Promise<void> {
		await this.page.goto('apps/secret_santa/')
		await this.page.getByRole('button', { name: 'New list' }).waitFor()
	}

	/**
	 * Open a list by its URL
	 *
	 * @param listId - The id of the list
	 */
	async openList(listId: string): Promise<void> {
		await this.page.goto(`apps/secret_santa/${listId}`)
		await this.section('Participants').waitFor()
	}

	/**
	 * Send a request to the OCS API of the app as the logged in user
	 *
	 * @param method - The HTTP method
	 * @param path - The path relative to the API, e.g. `lists`
	 * @param data - The JSON body
	 * @return The data of the OCS response
	 */
	async api(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, data?: object): Promise<unknown> {
		const baseUrl = new URL(this.page.url() === 'about:blank' ? 'http://localhost:8089/' : this.page.url()).origin
		const response = await this.page.request.fetch(`${baseUrl}/ocs/v2.php/apps/secret_santa/api/v1/${path}`, {
			method,
			data,
			headers: { 'OCS-APIRequest': 'true', Accept: 'application/json' },
		})
		if (!response.ok()) {
			throw new Error(`${method} ${path} failed: ${response.status()} ${await response.text()}`)
		}
		return (await response.json()).ocs.data
	}

	/**
	 * Create a list with guests through the API
	 *
	 * @param name - The name of the list
	 * @param guests - The names of the guests, their email address is derived from the name
	 * @return The id of the list
	 */
	async createListWithGuests(name: string, guests: string[]): Promise<string> {
		const { id } = await this.api('POST', 'lists', { name }) as { id: string }
		for (const guest of guests) {
			await this.api('POST', `lists/${id}/participants`, { displayName: guest, email: `${guest.toLowerCase()}@example.com` })
		}
		return id
	}

	navigation(): Locator {
		return this.page.getByRole('navigation', { name: 'Secret Santa lists' })
	}

	listNavigationItem(name: string): Locator {
		return this.navigation().getByRole('listitem').filter({ has: this.page.getByRole('link', { name, exact: true }) })
	}

	archivedListsNavigationItem(): Locator {
		return this.navigation().getByRole('listitem').filter({ has: this.page.getByRole('link', { name: 'Archived lists' }) })
	}

	/**
	 * The entry of a list on the page of the archived lists
	 *
	 * @param name - The name of the list
	 */
	archivedList(name: string): Locator {
		return this.page.getByRole('list', { name: 'Archived lists' }).getByRole('listitem').filter({ has: this.page.getByRole('link', { name }) })
	}

	listHeading(): Locator {
		return this.page.getByRole('main').getByRole('heading', { level: 2 })
	}

	emptyContent(name: string): Locator {
		return this.page.getByText(name, { exact: true })
	}

	dialog(name: string): Locator {
		return this.page.getByRole('dialog', { name })
	}

	section(name: 'Participants' | 'Email' | 'Draw' | 'Sharing'): Locator {
		return this.page.getByRole('region', { name, exact: true })
	}

	/**
	 * The row of a participant in the participants section
	 *
	 * @param name - The name of the participant
	 */
	participant(name: string): Locator {
		return this.section('Participants').getByRole('listitem').filter({ has: this.page.getByText(name, { exact: true }) })
	}

	/**
	 * The row of a participant in the notifications of the latest draw
	 *
	 * @param name - The name of the participant
	 */
	notification(name: string): Locator {
		return this.section('Draw').getByRole('listitem').filter({ has: this.page.getByText(name, { exact: true }) })
	}

	/**
	 * Create a list with the "New list" dialog and wait until it is opened
	 *
	 * @param name - The name of the list
	 */
	async createList(name: string): Promise<void> {
		await this.page.getByRole('button', { name: 'New list' }).click()
		await this.dialog('New list').getByRole('textbox', { name: 'Name of the list' }).fill(name)
		await this.dialog('New list').getByRole('button', { name: 'Create list' }).click()
		await this.listHeading().filter({ hasText: name }).waitFor()
	}

	/**
	 * Open the actions menu of a list in the navigation and click an action
	 *
	 * @param list - The name of the list
	 * @param action - The name of the action
	 */
	async clickListAction(list: string, action: 'Rename' | 'Archive' | 'Delete'): Promise<void> {
		await this.listNavigationItem(list).hover()
		await this.listNavigationItem(list).getByRole('button', { name: 'Actions' }).click()
		await this.page.getByRole('menuitem', { name: action }).click()
	}

	/**
	 * Open the actions menu of a list on the page of the archived lists and click an action
	 *
	 * @param list - The name of the list
	 * @param action - The name of the action
	 */
	async clickArchivedListAction(list: string, action: 'Unarchive' | 'Delete'): Promise<void> {
		await this.archivedList(list).getByRole('button', { name: 'Actions' }).click()
		await this.page.getByRole('menuitem', { name: action }).click()
	}

	/**
	 * Add a guest with the "Add guest" dialog
	 *
	 * @param name - The name of the guest
	 * @param email - The email address of the guest
	 */
	async addGuest(name: string, email: string): Promise<void> {
		await this.section('Participants').getByRole('button', { name: 'Add guest' }).click()
		await this.fillGuestDialog('Add guest', name, email)
		await this.dialog('Add guest').getByRole('button', { name: 'Add guest' }).click()
	}

	/**
	 * Fill in the name and email address of the guest dialog
	 *
	 * @param dialog - The name of the dialog
	 * @param name - The name of the guest
	 * @param email - The email address of the guest
	 */
	async fillGuestDialog(dialog: 'Add guest' | 'Edit guest', name: string, email: string): Promise<void> {
		await this.dialog(dialog).getByRole('textbox', { name: 'Name' }).fill(name)
		await this.dialog(dialog).getByRole('textbox', { name: 'Email address' }).fill(email)
	}

	/**
	 * Open the actions menu of a participant and click an action
	 *
	 * @param participant - The name of the participant
	 * @param action - The name of the action
	 */
	async clickParticipantAction(participant: string, action: 'Partners not to draw' | 'Edit' | 'Remove'): Promise<void> {
		await this.participant(participant).getByRole('button', { name: `Actions for ${participant}` }).click()
		await this.page.getByRole('menuitem', { name: action }).click()
	}

	/**
	 * Import the partners of the latest draw and copy the excluded partners of a list
	 *
	 * Options that are not given keep the choice of the dialog.
	 *
	 * @param list - The label of the list in the dialog
	 * @param options - What to import
	 * @param options.partners - Import the partners of the latest draw, the list must have a draw
	 * @param options.excluded - Copy the excluded partners, the list must not be the list itself
	 */
	async importExclusions(list: string, options: { partners?: boolean, excluded?: boolean } = {}): Promise<void> {
		await this.section('Participants').getByRole('button', { name: 'Import exclusions' }).click()
		const dialog = this.dialog('Import exclusions')
		await dialog.getByRole('radio', { name: list, exact: true }).check({ force: true })
		// the dialog checks if the list has a draw before it enables the options
		await expect(dialog.getByRole('group', { name: 'Import:' })).not.toHaveAttribute('aria-busy', 'true')
		const checkboxes = {
			partners: dialog.getByRole('checkbox', { name: 'Partners of the latest draw' }),
			excluded: dialog.getByRole('checkbox', { name: 'Excluded partners' }),
		}
		for (const [option, checkbox] of Object.entries(checkboxes)) {
			const checked = options[option as keyof typeof checkboxes]
			if (checked === undefined || (!checked && await checkbox.isDisabled())) {
				continue
			}
			await expect(checkbox).toBeEnabled()
			await checkbox.setChecked(checked, { force: true })
		}
		await dialog.getByRole('button', { name: 'Import' }).click()
		await dialog.waitFor({ state: 'hidden' })
	}

	/**
	 * Draw the partners and confirm the dialog
	 */
	async draw(): Promise<void> {
		await this.section('Draw').getByRole('button', { name: 'Draw partners and send emails' }).click()
		await this.dialog('Draw the partners?').getByRole('button', { name: 'Draw and send emails' }).click()
		// NcDialog is hidden at once but only closed after its transition, until then it can not be opened again
		await this.page.locator('.dialog__modal').waitFor({ state: 'detached' })
	}
}
