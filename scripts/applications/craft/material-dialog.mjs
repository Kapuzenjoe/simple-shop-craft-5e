import { Recipe, RecipeMaterial } from "../../data/recipe-data.mjs";
import {
  applyDropArea, applyLoadingTooltip, identifierWarning, itemRef, itemRefKey, matchIdentifier, openItemSheet,
  rarityLabel, resolveEntries, resolveMaterialPrice, resolveUnitPrice, subtypeOptions
} from "../../utils.mjs";
import MaterialOptionDialog from "./material-option-dialog.mjs";

const { Application5e } = game.dnd5e.applications.api;

/**
 * Dialog to edit a material of a recipe: its options, of which one has to be supplied. Autosaves on every change.
 * @param {object} options
 * @param {string} options.recipeId  Id of the recipe the material belongs to.
 * @param {number} options.index     Index of the material to edit.
 */
export default class MaterialDialog extends Application5e {
  constructor(options={}) {
    super(options);
    this.#draft = Recipe.get(options.recipeId).materials[options.index].toObject();
  }

  /* -------------------------------------------- */

  /** @override */
  static DEFAULT_OPTIONS = {
    id: "material-dialog-{id}",
    classes: ["simple-shop-craft-5e", "material-dialog", "config-sheet", "standard-form"],
    tag: "form",
    window: { title: "SIMPLE_SHOP_CRAFT_5E.RecipeEditor.EditMaterial" },
    position: { width: 450 },
    actions: {
      addCurrency: MaterialDialog.#addCurrency,
      addRule: MaterialDialog.#addRule,
      browse: MaterialDialog.#browse,
      openItemSheet: MaterialDialog.#openItemSheet
    },
    form: { handler: MaterialDialog.#onSubmit, submitOnChange: true, closeOnSubmit: false },
    recipeId: null,
    index: null
  };

  /* -------------------------------------------- */

  /** @override */
  static PARTS = {
    content: {
      template: "modules/simple-shop-craft-5e/templates/craft/material-dialog/content.hbs",
      templates: [
        "modules/simple-shop-craft-5e/templates/craft/material-dialog/row.hbs",
        "modules/simple-shop-craft-5e/templates/shared/currency-parts.hbs",
        "modules/simple-shop-craft-5e/templates/shared/item-avatar-name.hbs"
      ]
    }
  };

  /* -------------------------------------------- */

  /**
   * Source data of the material being edited.
   * @type {object}
   */
  #draft;

  /* -------------------------------------------- */

  /**
   * Dialog editing an option, of which there is only one at a time.
   * @type {MaterialOptionDialog|null}
   */
  #optionDialog = null;

  /* -------------------------------------------- */

  /** @inheritDoc */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const { ignoreCraftValue } = Recipe.get(this.options.recipeId);
    const resolved = await resolveEntries(this.#draft.options);
    const rows = resolved.map(({ entry, item }, index) => ({
      ...describeOption(entry, item, { ignoreCraftValue }), index, quantity: entry.quantity,
      showQuantity: !entry.currency,
      template: "modules/simple-shop-craft-5e/templates/craft/material-dialog/row.hbs"
    }));
    context.table = {
      hasRows: rows.length > 0,
      emptyLabel: "SIMPLE_SHOP_CRAFT_5E.RecipeEditor.ChoiceEmpty",
      sections: [{
        label: "DND5E.Materials",
        columns: [
          { id: "quantity", label: "DND5E.Quantity" },
          { id: "price", label: "DND5E.Price" },
          { id: "controls" }
        ],
        rows
      }]
    };
    return context;
  }

  /* -------------------------------------------- */

  /* -------------------------------------------- */
  /*  Life-Cycle Handlers                         */
  /* -------------------------------------------- */

  /** @inheritDoc */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    new game.dnd5e.applications.ContextMenu5e(
      this.element, "[data-id]", this.#getContextOptions(), { jQuery: false }
    );
  }

  /* -------------------------------------------- */

  /** @inheritDoc */
  async _onRender(context, options) {
    await super._onRender(context, options);
    this.element.querySelectorAll(".item-tooltip[data-uuid]").forEach(applyLoadingTooltip);
    applyDropArea(this.element.querySelector("[data-drop-area]"), event => this.#onDrop(event));
  }

  /* -------------------------------------------- */

  /** @inheritDoc */
  _onClose(options) {
    super._onClose(options);
    this.#optionDialog?.close();
  }

  /* -------------------------------------------- */
  /*  Event Listeners and Handlers                */
  /* -------------------------------------------- */

  /**
   * Prepare the context menu options of an option row.
   * @returns {ContextMenuEntry[]}
   */
  #getContextOptions() {
    return [
      {
        label: "DND5E.ContextMenuActionEdit",
        icon: '<i class="fas fa-pen-to-square" inert></i>',
        onClick: async (event, target) => {
          const option = this.#draft.options[Number(target.dataset.id)];
          const [{ item }] = await resolveEntries([option]);
          return this.#configureOption(option, { title: describeOption(option, item).name, item });
        }
      },
      {
        label: "DND5E.ContextMenuActionDelete",
        icon: '<i class="fas fa-trash" inert></i>',
        onClick: (event, target) => {
          this.#collect();
          this.#draft.options.splice(Number(target.dataset.id), 1);
          return this.#save();
        }
      }
    ];
  }

  /* -------------------------------------------- */

  /**
   * Take over the changes made in the form.
   */
  #collect() {
    const data = foundry.utils.expandObject(new foundry.applications.ux.FormDataExtended(this.form).object);
    for ( const [index, { quantity }] of Object.entries(data.options ?? {}) ) {
      this.#draft.options[index].quantity = Math.max(1, Math.trunc(quantity) || 1);
    }
  }

  /* -------------------------------------------- */

  /**
   * Save the material and show it.
   * @returns {Promise<void>}
   */
  async #save() {
    const { recipeId, index } = this.options;
    await Recipe.update(recipeId, ({ materials }) => {
      const data = materials.map(m => m.toObject());
      data[index] = this.#draft;
      return { materials: data };
    });
    await this.render({ parts: ["content"] });
  }

  /* -------------------------------------------- */

  /**
   * Handle dropping an item onto the dialog.
   * @param {DragEvent} event
   * @returns {Promise<void>}
   */
  async #onDrop(event) {
    event.preventDefault();
    event.currentTarget.classList.remove("is-dragover");
    const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
    if ( (data?.type !== "Item") || !data.uuid ) return;
    await this.#addItems([data.uuid]);
  }

  /* -------------------------------------------- */

  /**
   * Add items by their UUIDs, skipping the ones the material already has an option for.
   * @param {string[]} uuids
   * @returns {Promise<void>}
   */
  async #addItems(uuids) {
    this.#collect();
    const existing = await resolveEntries(this.#draft.options);
    const known = new Set(existing.map(({ entry, item }) => itemRefKey(entry, item)));
    for ( const { item } of await resolveEntries(uuids.map(uuid => ({ uuid })), { inventoryOnly: true }) ) {
      const ref = itemRef(item);
      if ( !known.has(itemRefKey(ref, item)) ) this.#draft.options.push({ ...ref, quantity: 1 });
    }
    await this.#save();
  }

  /* -------------------------------------------- */

  /**
   * Open the dialog to edit an option. An open dialog is brought to the front.
   * @param {object} option                 The option.
   * @param {object} config
   * @param {string} config.title           Title of the dialog.
   * @param {Item5e|object|null} [config.item]  The item the option resolves to.
   * @returns {Promise<void>}
   */
  async #configureOption(option, { title, item=null }) {
    if ( this.#optionDialog?.rendered ) return this.#optionDialog.bringToFront();
    this.#collect();
    this.#optionDialog = new MaterialOptionDialog({
      option, window: { title }, ignoreCraftValue: Recipe.get(this.options.recipeId).ignoreCraftValue,
      placeholders: {
        identifier: item?.system.identifier, price: item ? resolveUnitPrice(item)?.value : undefined, img: item?.img
      },
      onSubmit: async data => {
        foundry.utils.mergeObject(option, data);
        await this.#save();
      }
    });
    await this.#optionDialog.render({ force: true });
  }

  /* -------------------------------------------- */

  /**
   * Handle adding a rule option.
   * @this {MaterialDialog}
   * @returns {Promise<void>}
   */
  static async #addRule() {
    const option = { quantity: 1, criteria: { type: "", subtype: "", rarities: [] } };
    this.#collect();
    this.#draft.options.push(option);
    await this.#save();
    await this.#configureOption(option, { title: _loc("SIMPLE_SHOP_CRAFT_5E.MaterialRule") });
  }

  /* -------------------------------------------- */

  /**
   * Handle adding a currency option.
   * @this {MaterialDialog}
   * @returns {Promise<void>}
   */
  static async #addCurrency() {
    const option = { quantity: 1, currency: true, value: { value: 1, denomination: CONFIG.DND5E.defaultCurrency } };
    this.#collect();
    this.#draft.options.push(option);
    await this.#save();
    await this.#configureOption(option, { title: _loc("DND5E.Currency") });
  }

  /* -------------------------------------------- */

  /**
   * Handle picking items via the compendium browser.
   * @this {MaterialDialog}
   * @returns {Promise<void>}
   */
  static async #browse() {
    const selection = await game.dnd5e.applications.CompendiumBrowser.select({
      tab: "physical", selection: { min: 1 }
    });
    if ( selection?.size ) await this.#addItems(Array.from(selection));
  }

  /* -------------------------------------------- */

  /**
   * Handle opening an item's sheet.
   * @this {MaterialDialog}
   * @param {Event} event         Triggering click event.
   * @param {HTMLElement} target  Element that was clicked.
   * @returns {Promise<void>}
   */
  static async #openItemSheet(event, target) {
    const item = await fromUuid(target.dataset.uuid);
    if ( item ) openItemSheet(item);
  }

  /* -------------------------------------------- */

  /**
   * Handle saving the changed quantities.
   * @this {MaterialDialog}
   * @param {Event} event                Triggering submit event.
   * @param {HTMLFormElement} form       The submitted form.
   * @param {FormDataExtended} formData  Data from the form.
   * @returns {Promise<void>}
   */
  static async #onSubmit(event, form, formData) {
    this.#collect();
    await this.#save();
  }
}

/* -------------------------------------------- */

/**
 * Describe an option of a material for the editor: how it is shown as a row or card.
 * @param {object} option                  Option of a material.
 * @param {Item5e|object|null} item        The item the option resolves to.
 * @param {object} [options]
 * @param {boolean} [options.ignoreCraftValue=false]  Whether the recipe has no material value.
 * @returns {{ img: string, name: string, uuid: string|null, subtitle: string|null, price: object[]|null,
 *   warning: boolean, warningTooltip?: string }}
 */
export function describeOption(option, item, { ignoreCraftValue=false }={}) {
  const unit = resolveMaterialPrice(option, item);
  const price = (!ignoreCraftValue && (unit?.value != null)) ? [unit] : null;
  if ( option.currency ) {
    return {
      img: option.img || RecipeMaterial.CURRENCY_ICON, name: _loc("DND5E.Currency"), uuid: null, subtitle: null,
      price: [{
        value: option.value?.value ?? 0, denomination: option.value?.denomination ?? CONFIG.DND5E.defaultCurrency
      }]
    };
  }
  if ( option.criteria ) {
    const { type, subtype, rarities } = option.criteria;
    const subtypeLabel = subtype ? subtypeOptions([type]).find(o => o.value === subtype)?.label : null;
    return {
      img: option.img || "systems/dnd5e/icons/svg/item-choice.svg",
      name: type ? (subtypeLabel ?? _loc(`TYPES.Item.${type}Pl`)) : _loc("SIMPLE_SHOP_CRAFT_5E.MaterialRule"),
      uuid: null,
      subtitle: Array.from(rarities ?? [], rarityLabel).join(", ") || _loc("SIMPLE_SHOP_CRAFT_5E.MaterialRule"), price,
      warning: !type, warningTooltip: type ? undefined : _loc("SIMPLE_SHOP_CRAFT_5E.RecipeEditor.MaterialCriteriaTypeRequired")
    };
  }
  if ( !item ) {
    return {
      img: "icons/svg/hazard.svg", name: option.identifier || option.uuid || _loc("SIMPLE_SHOP_CRAFT_5E.Unknown"),
      uuid: null, subtitle: option.identifier || null, price: null, warning: true,
      warningTooltip: _loc("SIMPLE_SHOP_CRAFT_5E.RecipeEditor.UnresolvedWarning")
    };
  }
  const warningTooltip = identifierWarning({ entry: option, item }, {
    missing: "SIMPLE_SHOP_CRAFT_5E.RecipeEditor.NoIdentifierWarning",
    shared: "SIMPLE_SHOP_CRAFT_5E.RecipeEditor.SharedIdentifierWarning"
  });
  return {
    img: option.img || item.img, name: item.name, uuid: item.uuid, subtitle: matchIdentifier(option, item) || null,
    price, warning: !!warningTooltip, warningTooltip
  };
}
