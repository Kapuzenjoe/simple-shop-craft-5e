import { PROFICIENCY_MODES, SPELL_SCROLL_SOURCES, UNLOCK_MODES } from "../../config.mjs";
import { EnchantedItemBlueprint } from "../../data/enchanted-item-blueprint.mjs";
import { Recipe, RecipeMaterial } from "../../data/recipe-data.mjs";
import { ShopItemEntry } from "../../data/shop-data.mjs";
import { SpellScrollBlueprint } from "../../data/spell-scroll-blueprint.mjs";
import {
  applyDropArea, applyHintIcons, applyLoadingTooltip, breakdownCopper, currencyRows,
  currencyValueField, getCraftingTools, goldPoolCurrencies, identifierWarning, itemRef, itemRefKey, matchIdentifier,
  openItemSheet, recipeCraftCost, resolveBundleSize, resolveEntries, resolveMaterialPrice, subtypeOptions, toCopper
} from "../../utils.mjs";
import AddEntryDialog from "../shops/add-entry-dialog.mjs";
import ConfigureTemplatesDialog from "../shops/configure-templates-dialog.mjs";
import BaseShopConfig from "../shops/shop-config/base-shop-config.mjs";
import MaterialCriteriaDialog from "./material-criteria-dialog.mjs";

const { Application5e } = game.dnd5e.applications.api;

/**
 * GM-facing editor for a single craft recipe.
 */
export default class RecipeSheet extends Application5e {
  constructor(options={}) {
    super(options);
    this.recipeId = options.recipeId;
  }

  /* -------------------------------------------- */

  /** @override */
  static DEFAULT_OPTIONS = {
    id: "recipe-sheet-{id}",
    classes: ["sheet", "simple-shop-craft-5e", "recipe-sheet", "standard-form"],
    tag: "form",
    window: { resizable: true },
    position: { width: 500, height: "auto" },
    form: {
      handler: RecipeSheet.#onSubmit,
      submitOnChange: true,
      closeOnSubmit: false
    },
    actions: {
      addMaterial: RecipeSheet.#addMaterial,
      editTargetItem: RecipeSheet.#editTargetItem,
      openItemSheet: RecipeSheet.#openItemSheet,
      removeTargetItem: RecipeSheet.#removeTargetItem,
      stepMaterialQuantity: RecipeSheet.#stepMaterialQuantity
    },
    recipeId: null
  };

  /* -------------------------------------------- */

  /** @override */
  static PARTS = {
    tabs: {
      template: "modules/simple-shop-craft-5e/templates/shared/tabs.hbs",
      templates: ["templates/generic/tab-navigation.hbs"]
    },
    recipe: {
      template: "modules/simple-shop-craft-5e/templates/craft/recipe-sheet/recipe.hbs",
      templates: ["modules/simple-shop-craft-5e/templates/shared/item-avatar-name.hbs"]
    },
    materials: {
      template: "modules/simple-shop-craft-5e/templates/craft/recipe-sheet/materials.hbs",
      templates: [
        "modules/simple-shop-craft-5e/templates/shared/currency-parts.hbs",
        "modules/simple-shop-craft-5e/templates/shared/item-table.hbs"
      ]
    }
  };

  /* -------------------------------------------- */

  /** @override */
  static TABS = {
    sheet: {
      tabs: [
        { id: "recipe", label: "SIMPLE_SHOP_CRAFT_5E.RecipeEditor.Tabs.Recipe", icon: "fa-solid fa-book" },
        { id: "materials", label: "SIMPLE_SHOP_CRAFT_5E.RecipeEditor.Tabs.Materials", icon: "fa-solid fa-boxes-stacked" }
      ],
      initial: "recipe"
    }
  };

  /* -------------------------------------------- */
  /*  Properties                                  */
  /* -------------------------------------------- */

  /**
   * Id of the recipe being edited.
   * @type {string}
   */
  recipeId;

  /* -------------------------------------------- */

  /**
   * Name of the resolved target item, cached as a title fallback once known.
   * @type {string|null}
   */
  #targetItemName = null;

  /* -------------------------------------------- */

  /**
   * Can the current user edit this recipe at all? GM-only.
   * @type {boolean}
   */
  get isEditable() {
    return game.user.isGM;
  }

  /* -------------------------------------------- */

  /**
   * The recipe currently being edited.
   * @type {Recipe}
   */
  get recipe() {
    return Recipe.get(this.recipeId);
  }

  /* -------------------------------------------- */

  /** @override */
  get title() {
    return this.recipe?.name || this.#targetItemName || _loc("SIMPLE_SHOP_CRAFT_5E.NewRecipePlaceholder");
  }

  /* -------------------------------------------- */
  /*  Rendering                                   */
  /* -------------------------------------------- */

  /** @inheritDoc */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const recipe = this.recipe;
    context.recipe = recipe;
    const fields = Recipe.schema.fields;

    const [targetResolved] = await ShopItemEntry.resolveMany([recipe.targetItem]);
    context.targetItem = targetResolved.item;
    context.targetIdentifierWarning = identifierWarning(targetResolved, {
      missing: "SIMPLE_SHOP_CRAFT_5E.RecipeEditor.TargetNoIdentifierWarning",
      shared: "SIMPLE_SHOP_CRAFT_5E.RecipeEditor.SharedIdentifierWarning"
    });
    this.#targetItemName = recipe.displayName(targetResolved.item);
    context.craftCost = await recipeCraftCost(recipe, targetResolved.item);
    const craftCostBreakdown = Object.fromEntries(goldPoolCurrencies().map(d => [d, 0]));
    if ( context.craftCost ) {
      for ( const part of breakdownCopper(toCopper(context.craftCost.gold, "gp")) ) craftCostBreakdown[part.denomination] = part.value;
    }
    const thresholdCP = recipe.craftThreshold(context.craftCost, targetResolved.item);
    const durationScale = recipe.targetQuantity / resolveBundleSize(targetResolved.item);

    const materialsResolved = await resolveEntries(recipe.materials);
    const materialRows = materialsResolved.map((r, index) => ({ ...r, index })).map(r => {
      const shared = {
        index: r.index, required: r.entry.required,
        showQuantity: true, quantity: r.entry.quantity, quantityLabel: r.entry.quantity,
        uuid: r.item?.uuid ?? null
      };
      const itemPrice = resolveMaterialPrice(r.entry, r.item);
      const price = (itemPrice?.value != null) ? [itemPrice] : null;
      const valueCP = (itemPrice?.value != null) ? toCopper(itemPrice.value, itemPrice.denomination) : 0;
      if ( r.entry.currency ) {
        return {
          ...shared, img: RecipeMaterial.CURRENCY_ICON, name: _loc("DND5E.Currency"), price, valueCP, showQuantity: false
        };
      }
      if ( r.entry.criteria?.type ) {
        const subtypeLabel = r.entry.criteria.subtype
          ? subtypeOptions([r.entry.criteria.type]).find(o => o.value === r.entry.criteria.subtype)?.label
          : null;
        const name = subtypeLabel ?? _loc(`TYPES.Item.${r.entry.criteria.type}Pl`);
        return {
          ...shared, img: "systems/dnd5e/icons/svg/item-choice.svg", name, price, valueCP,
          subtitle: _loc("SIMPLE_SHOP_CRAFT_5E.MaterialRule")
        };
      }
      if ( !r.item ) {
        return {
          ...shared, img: "icons/svg/hazard.svg",
          name: r.entry.identifier || r.entry.uuid || _loc("SIMPLE_SHOP_CRAFT_5E.Unknown"),
          subtitle: r.entry.identifier || null, price: null, valueCP: 0,
          warning: true, warningTooltip: _loc("SIMPLE_SHOP_CRAFT_5E.RecipeEditor.UnresolvedWarning")
        };
      }
      const warningTooltip = identifierWarning(r, {
        missing: "SIMPLE_SHOP_CRAFT_5E.RecipeEditor.NoIdentifierWarning",
        shared: "SIMPLE_SHOP_CRAFT_5E.RecipeEditor.SharedIdentifierWarning"
      });
      return {
        ...shared, img: r.item.img, name: r.item.name, uuid: r.item.uuid,
        subtitle: matchIdentifier(r.entry, r.item) || null, price, valueCP, warning: !!warningTooltip, warningTooltip,
        info: r.entry.identifierOverride
          ? _loc("SIMPLE_SHOP_CRAFT_5E.RecipeEditor.IdentifierOverrideInfo", { identifier: r.entry.identifierOverride })
          : null
      };
    });
    const requiredSumCP = materialRows.filter(r => r.required)
      .reduce((sum, r) => sum + ((r.valueCP ?? 0) * r.quantity), 0);
    const openValueCP = Math.max(0, thresholdCP - requiredSumCP);
    const supplementsCP = materialRows.filter(r => !r.required)
      .reduce((sum, r) => sum + ((r.valueCP ?? 0) * r.quantity), 0);
    const missingValueCP = Math.max(0, openValueCP - supplementsCP);
    const valueRow = (!recipe.ignoreCraftValue && missingValueCP) ? {
      virtual: true, img: RecipeMaterial.CURRENCY_ICON, name: _loc("DND5E.CurrencyGP"),
      price: breakdownCopper(missingValueCP), info: _loc("SIMPLE_SHOP_CRAFT_5E.RecipeEditor.MaterialGoldAuto")
    } : null;
    context.materialSections = [
      {
        required: true,
        label: "SIMPLE_SHOP_CRAFT_5E.RecipeEditor.MaterialsRequired",
        hint: "SIMPLE_SHOP_CRAFT_5E.RecipeEditor.MaterialsRequiredHint",
        fields: [
          { field: fields.allowGold, name: "allowGold", value: recipe.allowGold }
        ]
      },
      {
        required: false,
        label: "SIMPLE_SHOP_CRAFT_5E.RecipeEditor.MaterialsSupplements",
        hint: "SIMPLE_SHOP_CRAFT_5E.RecipeEditor.MaterialsSupplementsHint",
        valueRow,
        fields: [
          {
            field: fields.allowFreeformMaterials, name: "allowFreeformMaterials",
            value: recipe.allowFreeformMaterials
          }
        ]
      }
    ].map(section => ({
      ...section,
      rows: materialRows.filter(r => r.required === section.required)
    }));

    context.targetItemUuidField = [
      { field: fields.targetItem.fields.uuid, name: "targetItem.uuid", value: recipe.targetItem.uuid }
    ];
    context.targetQuantityField = [
      { field: fields.targetQuantity, name: "targetQuantity", value: recipe.targetQuantity }
    ];
    context.identityFields = [
      {
        field: fields.name, name: "name", value: recipe.name,
        placeholder: this.#targetItemName
      }
    ];
    context.spellScrollFields = recipe.spellScroll ? [
      {
        field: fields.spellScroll.fields.level, name: "spellScroll.level", value: recipe.spellScroll.level,
        label: _loc("SIMPLE_SHOP_CRAFT_5E.RecipeEditor.SpellScrollLevel"),
        options: Object.entries(CONFIG.DND5E.spellLevels).map(([value, label]) => ({ value, label: _loc(label) }))
      },
      {
        field: fields.spellScroll.fields.spellSource, name: "spellScroll.spellSource",
        value: recipe.spellScroll.spellSource,
        label: _loc("SIMPLE_SHOP_CRAFT_5E.RecipeEditor.SpellScrollSource"),
        options: Object.entries(SPELL_SCROLL_SOURCES).map(([value, { label }]) => ({ value, label: _loc(label) }))
      }
    ] : null;
    context.materialValueFields = [
      { field: fields.ignoreCraftValue, name: "ignoreCraftValue", value: recipe.ignoreCraftValue }
    ];
    context.materialPriceRows = currencyRows(recipe.materialPrice, "materialPrice.", craftCostBreakdown);
    context.unlockFields = [
      { field: fields.unlockedFor, name: "unlockedFor", value: Array.from(recipe.unlockedFor) },
      {
        field: fields.unlockMode, name: "unlockMode", value: recipe.unlockMode,
        options: Object.entries(UNLOCK_MODES).map(([value, { label }]) => ({ value, label: _loc(label) }))
      }
    ];
    context.toolFields = [
      {
        field: fields.toolProficiencies, name: "toolProficiencies", value: Array.from(recipe.toolProficiencies),
        options: await toolOptions()
      },
      {
        field: fields.skillProficiencies, name: "skillProficiencies", value: Array.from(recipe.skillProficiencies),
        options: skillOptions()
      },
      {
        field: fields.proficiencyMode, name: "proficiencyMode", value: recipe.proficiencyMode,
        options: Object.entries(PROFICIENCY_MODES).map(([value, { label }]) => ({ value, label: _loc(label) }))
      },
      { field: fields.allowWorkshopOverride, name: "allowWorkshopOverride", value: recipe.allowWorkshopOverride }
    ];
    context.durationFields = [
      {
        field: fields.durationOverride.fields.value, name: "durationOverride.value", value: recipe.durationOverride.value,
        input: (field, config) => foundry.applications.fields.createNumberInput(config),
        placeholder: context.craftCost ? String(context.craftCost.days * durationScale) : undefined
      },
      {
        field: fields.durationOverride.fields.units, name: "durationOverride.units", value: recipe.durationOverride.units,
        label: _loc("DND5E.Unit"),
        options: ["minute", "hour", "day"].map(value => ({ value, label: CONFIG.DND5E.timeUnits[value].label }))
      }
    ];

    return context;
  }

  /* -------------------------------------------- */

  /** @inheritDoc */
  async _preparePartContext(partId, context, options) {
    context = await super._preparePartContext(partId, context, options);
    context.tab = context.tabs?.[partId];
    return context;
  }

  /* -------------------------------------------- */
  /*  Life-Cycle Handlers                         */
  /* -------------------------------------------- */

  /** @inheritDoc */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    new game.dnd5e.applications.ContextMenu5e(
      this.element, "[data-id]", this._getMaterialContextOptions(), { jQuery: false }
    );
  }

  /* -------------------------------------------- */

  /** @inheritDoc */
  async _onRender(context, options) {
    await super._onRender(context, options);
    if ( this.hasFrame ) this.window.title.innerText = this.title;
    if ( !this.isEditable ) this._disableFields();

    this.element.querySelectorAll("[data-drop-area]").forEach(area => {
      applyDropArea(area, event => this.#onDropItem(event));
    });

    this.element.querySelectorAll(".item-tooltip[data-uuid]").forEach(applyLoadingTooltip);
    applyHintIcons(this.element);
  }

  /* -------------------------------------------- */
  /*  Event Listeners and Handlers                */
  /* -------------------------------------------- */

  /**
   * Handle opening the dialog to choose how to add a material.
   * @this {RecipeSheet}
   * @param {Event} event         Triggering click event.
   * @param {HTMLElement} target  Button that was clicked.
   * @returns {Promise<void>}
   */
  static async #addMaterial(event, target) {
    const required = target.dataset.required === "true";
    new AddEntryDialog({
      window: { title: "SIMPLE_SHOP_CRAFT_5E.RecipeEditor.AddMaterial" }, isService: true,
      methods: [
        ...AddEntryDialog.defaultMethods,
        { value: "rule", icon: "fa-solid fa-filter", label: _loc("SIMPLE_SHOP_CRAFT_5E.MaterialRule") },
        { value: "currency", icon: "fa-solid fa-coins", label: _loc("DND5E.Currency") }
      ],
      onSubmit: async (method, uuid) => {
        if ( method === "rule" ) return this.#addMaterialRule(required);
        if ( method === "currency" ) return this.#addMaterialCurrency(required);
        if ( method === "uuid" ) return this.#addMaterialEntries([uuid], required);
        const selection = await game.dnd5e.applications.CompendiumBrowser.select({
          tab: "physical", selection: { min: 1 }
        });
        if ( selection?.size ) await this.#addMaterialEntries(Array.from(selection), required);
      }
    }).render({ force: true });
  }

  /* -------------------------------------------- */

  /**
   * Handle adding a type/subtype/value material rule.
   * @param {boolean} required  Whether the new material is required.
   * @returns {Promise<void>}
   */
  async #addMaterialRule(required) {
    await new MaterialCriteriaDialog({
      onSubmit: async ({ type, subtype, value }) => {
        const materials = [
          ...this.recipe.materials.map(m => m.toObject()), { criteria: { type, subtype }, value, required }
        ];
        await Recipe.update(this.recipeId, { materials });
      }
    }).render({ force: true });
  }

  /* -------------------------------------------- */

  /**
   * Handle adding a currency material, then opening its amount for editing.
   * @param {boolean} required  Whether the new material is required.
   * @returns {Promise<void>}
   */
  async #addMaterialCurrency(required) {
    const index = this.recipe.materials.length;
    const materials = [
      ...this.recipe.materials.map(m => m.toObject()),
      { currency: true, required, value: { value: 1, denomination: CONFIG.DND5E.defaultCurrency } }
    ];
    await Recipe.update(this.recipeId, { materials });
    await this.#editMaterialValue(index);
  }

  /* -------------------------------------------- */

  /**
   * Handle moving a material between the required materials and the supplements.
   * @param {HTMLElement} target  Row element the context menu was triggered for.
   * @returns {Promise<void>}
   */
  async #toggleMaterialRequired(target) {
    const index = Number(target.dataset.index);
    const materials = this.recipe.materials.map((m, i) => (i === index)
      ? { ...m.toObject(), required: !m.required } : m.toObject());
    await Recipe.update(this.recipeId, { materials });
  }

  /* -------------------------------------------- */

  /**
   * Handle adjusting the number of matching units required for a material slot.
   * @this {RecipeSheet}
   * @param {Event} event         Triggering click event.
   * @param {HTMLElement} target  Button that was clicked.
   * @returns {Promise<void>}
   */
  static async #stepMaterialQuantity(event, target) {
    const index = Number(target.dataset.index);
    const step = Number(target.dataset.step);
    const materials = this.recipe.materials.map((m, i) => (i === index)
      ? { ...m.toObject(), quantity: Math.max(1, m.quantity + step) } : m.toObject());
    await Recipe.update(this.recipeId, { materials });
  }

  /* -------------------------------------------- */

  /**
   * Handle picking the recipe's target item via the compendium browser.
   * @this {RecipeSheet}
   * @returns {Promise<void>}
   */
  static async #editTargetItem() {
    const uuid = await game.dnd5e.applications.CompendiumBrowser.selectOne({ tab: "physical" });
    const item = uuid ? await fromUuid(uuid) : null;
    if ( !item ) return;
    if ( EnchantedItemBlueprint.isEnchantItem(item) ) return this.#configureTarget(item);

    await Recipe.update(
      this.recipeId,
      getTargetItemUpdate(item, this.recipe.skillProficiencies, this.recipe.toolProficiencies)
    );
  }

  /* -------------------------------------------- */

  /**
   * Configure an enchantment template chosen as the target, as when adding it to a shop, and save the result.
   * @param {Item5e} item  The enchant item.
   */
  #configureTarget(item) {
    new ConfigureTemplatesDialog({
      templates: [{ kind: "enchant", item }], isService: false,
      onSubmit: async ([{ generated }]) => {
        const [{ item: target }] = await ShopItemEntry.resolveMany([{ generated }]);
        if ( !target ) return;
        await Recipe.update(this.recipeId, {
          ...getTargetItemUpdate(target, this.recipe.skillProficiencies, this.recipe.toolProficiencies),
          targetItem: { identifier: "", uuid: "", generated }
        });
      }
    }).render({ force: true });
  }

  /* -------------------------------------------- */

  /**
   * Handle opening the target item's or a material's item sheet.
   * @this {RecipeSheet}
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
   * Handle submitting the recipe's form fields (autosave).
   * @this {RecipeSheet}
   * @param {Event} event                Triggering submit event.
   * @param {HTMLFormElement} form       The submitted form.
   * @param {FormDataExtended} formData  Data from the form.
   * @returns {Promise<void>}
   */
  static async #onSubmit(event, form, formData) {
    const data = foundry.utils.expandObject(formData.object);
    if ( data.durationOverride ) data.durationOverride.value ??= null;
    if ( data.targetItem?.uuid === this.recipe.targetItem.uuid ) delete data.targetItem;
    if ( data.targetItem?.uuid ) {
      const item = await fromUuid(data.targetItem.uuid);
      if ( item && EnchantedItemBlueprint.isEnchantItem(item) ) {
        delete data.targetItem;
        this.#configureTarget(item);
      } else if ( item ) {
        Object.assign(data, getTargetItemUpdate(
          item, data.skillProficiencies ?? this.recipe.skillProficiencies,
          data.toolProficiencies ?? this.recipe.toolProficiencies
        ));
      }
    }
    if ( data.materialPrice ) {
      data.materialPrice = Object.fromEntries(
        Object.entries(data.materialPrice)
          .filter(([, value]) => value !== null)
          .map(([denom, value]) => [denom, Math.max(0, Math.round(value))])
      );
    }
    await Recipe.update(this.recipeId, data);
    this.render();
  }

  /* -------------------------------------------- */

  /**
   * Prepare an array of context menu options which are available for a material row.
   * @returns {ContextMenuEntry[]}
   * @protected
   */
  _getMaterialContextOptions() {
    return [
      {
        label: "SIMPLE_SHOP_CRAFT_5E.RecipeEditor.ChangeValue",
        icon: '<i class="fas fa-coins" inert></i>',
        onClick: (event, target) => this.#editMaterialValue(Number(target.dataset.index))
      },
      {
        label: "SIMPLE_SHOP_CRAFT_5E.RecipeEditor.ChangeIdentifier",
        icon: '<i class="fas fa-fingerprint" inert></i>',
        visible: target => {
          const entry = this.recipe.materials[Number(target.dataset.index)];
          return !entry?.criteria?.type && !entry?.currency;
        },
        onClick: (event, target) => this.#editMaterialIdentifier(target)
      },
      {
        label: "SIMPLE_SHOP_CRAFT_5E.RecipeEditor.MaterialMoveToRequired",
        icon: '<i class="fas fa-arrow-up" inert></i>',
        visible: target => !this.recipe.materials[Number(target.dataset.index)]?.required,
        onClick: (event, target) => this.#toggleMaterialRequired(target)
      },
      {
        label: "SIMPLE_SHOP_CRAFT_5E.RecipeEditor.MaterialMoveToSupplements",
        icon: '<i class="fas fa-arrow-down" inert></i>',
        visible: target => !!this.recipe.materials[Number(target.dataset.index)]?.required,
        onClick: (event, target) => this.#toggleMaterialRequired(target)
      },
      {
        label: "SIMPLE_SHOP_CRAFT_5E.RemoveMaterial",
        icon: '<i class="fas fa-trash" inert></i>',
        onClick: (event, target) => this.#removeMaterial(target)
      }
    ];
  }

  /* -------------------------------------------- */

  /**
   * Handle editing a material's crafting-value override, or the amount of a currency material.
   * @param {number} index  Index of the material.
   * @returns {Promise<void>}
   */
  async #editMaterialValue(index) {
    const entry = this.recipe.materials[index];

    const dialog = new BaseShopConfig({
      window: { title: "SIMPLE_SHOP_CRAFT_5E.RecipeEditor.ChangeValue" },
      fields: [
        currencyValueField({
          label: _loc(entry.currency ? "DND5E.Amount" : "DND5E.Price"),
          hint: entry.currency ? undefined : _loc("SIMPLE_SHOP_CRAFT_5E.RecipeEditor.MaterialValueHint"),
          field: RecipeMaterial.schema.fields.value, valueName: "value", value: entry.value?.value,
          denominationName: "denomination", denomination: entry.value?.denomination ?? CONFIG.DND5E.defaultCurrency
        })
      ],
      form: {
        handler: async (event, form, formData) => {
          const data = foundry.utils.expandObject(formData.object);
          const materials = this.recipe.materials.map((m, i) => (i !== index) ? m.toObject() : {
            ...m.toObject(),
            value: { value: data.value ?? null, denomination: data.denomination }
          });
          await Recipe.update(this.recipeId, { materials });
        }
      }
    });
    await dialog.render({ force: true });
  }

  /* -------------------------------------------- */

  /**
   * Handle overriding the identifier of a fixed material. The material keeps referencing its item.
   * @param {HTMLElement} target  Row element the context menu was triggered for.
   * @returns {Promise<void>}
   */
  async #editMaterialIdentifier(target) {
    const index = Number(target.dataset.index);
    const entry = this.recipe.materials[index];
    const [{ item }] = await resolveEntries([entry]);
    if ( !item ) {
      ui.notifications.warn("SIMPLE_SHOP_CRAFT_5E.RecipeEditor.UnresolvedWarning", { localize: true });
      return;
    }

    const dialog = new BaseShopConfig({
      window: { title: "SIMPLE_SHOP_CRAFT_5E.RecipeEditor.ChangeIdentifier" },
      fields: [
        {
          field: RecipeMaterial.schema.fields.identifierOverride, name: "identifierOverride",
          value: entry.identifierOverride,
          placeholder: item.system.identifier, label: _loc("DND5E.Identifier"),
          hint: _loc("SIMPLE_SHOP_CRAFT_5E.RecipeEditor.ChangeIdentifierHint")
        }
      ],
      form: {
        handler: async (event, form, formData) => {
          const data = foundry.utils.expandObject(formData.object);
          const identifierOverride = game.dnd5e.utils.formatIdentifier(data.identifierOverride ?? "");
          const materials = this.recipe.materials.map((m, i) => (i !== index)
            ? m.toObject() : { ...m.toObject(), uuid: item.uuid, identifierOverride });
          await Recipe.update(this.recipeId, { materials });
        }
      }
    });
    await dialog.render({ force: true });
  }

  /* -------------------------------------------- */

  /**
   * Handle removing a material.
   * @param {HTMLElement} target  Row element the context menu was triggered for.
   * @returns {Promise<void>}
   */
  async #removeMaterial(target) {
    const index = Number(target.dataset.index);
    const materials = this.recipe.materials.filter((m, i) => i !== index).map(m => m.toObject());
    await Recipe.update(this.recipeId, { materials });
  }

  /* -------------------------------------------- */

  /**
   * Handle clearing the recipe's target item.
   * @this {RecipeSheet}
   * @returns {Promise<void>}
   */
  static async #removeTargetItem() {
    await Recipe.update(this.recipeId, {
      targetItem: { identifier: "", uuid: "", generated: null }, img: Recipe.DEFAULT_ICON, spellScroll: null
    });
  }

  /* -------------------------------------------- */

  /**
   * Add items to the recipe as materials, skipping the ones the recipe already uses.
   * @param {string[]} uuids    UUIDs of the items to add.
   * @param {boolean} required  Whether the new materials are required.
   * @returns {Promise<void>}
   */
  async #addMaterialEntries(uuids, required) {
    const resolved = await resolveEntries(uuids.map(uuid => ({ uuid })), { inventoryOnly: true });
    const existingKeys = await this.#materialKeys();
    const newEntries = resolved.filter(({ item }) => !existingKeys.has(itemRefKey(itemRef(item), item)))
      .map(({ item }) => ({ ...itemRef(item), required }));
    if ( !newEntries.length ) return;
    await Recipe.update(this.recipeId, { materials: [...this.recipe.materials.map(m => m.toObject()), ...newEntries] });
  }

  /* -------------------------------------------- */

  /**
   * Get the keys of the materials in the recipe.
   * @returns {Promise<Set<string>>}
   */
  async #materialKeys() {
    const resolved = await resolveEntries(this.recipe.materials);
    return new Set(resolved.map(({ entry, item }) => itemRefKey(entry, item)));
  }

  /* -------------------------------------------- */

  /**
   * Handle dropping an item onto the section of the required materials or the alternatives.
   * @param {DragEvent} event
   * @returns {Promise<void>}
   */
  async #onDropItem(event) {
    event.preventDefault();
    event.currentTarget.classList.remove("is-dragover");
    const required = event.currentTarget.dataset.required === "true";
    const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
    if ( (data?.type !== "Item") || !data.uuid ) return;
    await this.#addMaterialEntries([data.uuid], required);
  }
}

/* -------------------------------------------- */

/**
 * Build the skill select options: all skills, for the alternative skill-proficiency requirement.
 * @returns {{ value: string, label: string }[]}
 */
function skillOptions() {
  return Object.entries(CONFIG.DND5E.skills)
    .map(([value, { label }]) => ({ value, label: _loc(label) }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/* -------------------------------------------- */

/**
 * Build the tool proficiency select options: Artisan's Tools plus the Herbalism Kit and Poisoner's Kit,
 * the two specialty kits with a defined crafting role (Potions, poisons).
 * @returns {Promise<{ value: string, label: string }[]>}
 */
async function toolOptions() {
  const categories = await game.dnd5e.documents.Trait.categories("tool");
  const artisanTools = categories.art?.children ?? {};
  const specialtyKits = { herb: categories.herb, pois: categories.pois };
  return Object.entries({ ...artisanTools, ...specialtyKits })
    .filter(([, data]) => data)
    .map(([value, { label }]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/* -------------------------------------------- */

/**
 * Get the recipe update for a newly chosen target item.
 * @param {Item5e} item                          The chosen target item.
 * @param {Iterable<string>} skillProficiencies  Skill proficiencies to start from.
 * @param {Iterable<string>} toolProficiencies   Tool proficiencies to start from.
 * @returns {object}
 */
function getTargetItemUpdate(item, skillProficiencies, toolProficiencies) {
  const skills = new Set(skillProficiencies);
  const tools = new Set(toolProficiencies);
  for ( const tool of getCraftingTools(item) ) tools.add(tool);
  if ( (item.system.identifier !== "potion-of-healing") && item.system.properties?.has("mgc") ) skills.add("arc");
  let spellScroll = null;
  let proficiencyMode;
  if ( SpellScrollBlueprint.isSpellScrollItem(item) ) {
    skills.add("arc");
    tools.add("calligrapher");
    spellScroll = { level: 0, spellSource: "prepared" };
    proficiencyMode = "either";
  }
  return {
    targetItem: itemRef(item),
    targetQuantity: resolveBundleSize(item),
    img: item.img, skillProficiencies: Array.from(skills), toolProficiencies: Array.from(tools), spellScroll,
    ...(proficiencyMode ? { proficiencyMode } : {})
  };
}
