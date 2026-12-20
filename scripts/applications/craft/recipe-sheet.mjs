import { PROFICIENCY_MODES, SPELL_SCROLL_SOURCES, UNLOCK_MODES } from "../../config.mjs";
import { EnchantedItemBlueprint } from "../../data/enchanted-item-blueprint.mjs";
import { Recipe } from "../../data/recipe-data.mjs";
import { ShopItemEntry } from "../../data/shop-data.mjs";
import { SpellScrollBlueprint } from "../../data/spell-scroll-blueprint.mjs";
import {
  applyDropArea, applyLoadingTooltip, breakdownCopper, currencyRows, getCraftingTools,
  goldPoolCurrencies, identifierWarning, itemRef, itemRefKey, openItemSheet, recipeCraftCost, resolveBundleSize,
  resolveEntries, toCopper
} from "../../utils.mjs";
import ConfigureTemplatesDialog from "../shops/configure-templates-dialog.mjs";
import MaterialDialog, { describeOption } from "./material-dialog.mjs";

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
      removeTargetItem: RecipeSheet.#removeTargetItem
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
   * Dialogs editing a material, of which each material has one at most, by the index of the material.
   * @type {Map<number, MaterialDialog>}
   */
  #materialDialogs = new Map();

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
    const durationScale = recipe.targetQuantity / resolveBundleSize(targetResolved.item);

    const resolved = await resolveEntries(recipe.materials.flatMap(m => m.options));
    let offset = 0;
    context.materialRows = recipe.materials.map((material, index) => {
      const options = material.options.map((option, i) => ({
        ...describeOption(option, resolved[offset + i].item, { ignoreCraftValue: recipe.ignoreCraftValue }),
        quantity: option.quantity
      }));
      offset += options.length;
      const [first, ...others] = options;
      if ( !first ) {
        return {
          index, img: "icons/svg/hazard.svg", name: _loc("SIMPLE_SHOP_CRAFT_5E.Unknown"),
          warning: true, warningTooltip: _loc("SIMPLE_SHOP_CRAFT_5E.RecipeEditor.ChoiceEmpty")
        };
      }
      return {
        ...first, index,
        subtitle: [(first.quantity > 1) ? `×${first.quantity}` : null, first.subtitle].filterJoin(" · "),
        info: others.length
          ? _loc("SIMPLE_SHOP_CRAFT_5E.RecipeEditor.OtherOptions", { options: others.map(o => o.name).join(", ") })
          : null,
        warning: options.some(o => o.warning), warningTooltip: options.find(o => o.warning)?.warningTooltip
      };
    });
    context.freeformFields = [
      { field: fields.allowFreeformMaterials, name: "allowFreeformMaterials", value: recipe.allowFreeformMaterials }
    ];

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
  }

  /* -------------------------------------------- */
  /*  Event Listeners and Handlers                */
  /* -------------------------------------------- */

  /**
   * Handle adding an empty material and opening the dialog to edit it.
   * @this {RecipeSheet}
   * @returns {Promise<void>}
   */
  static async #addMaterial() {
    await Recipe.update(this.recipeId, ({ materials }) => ({
      materials: [...materials.map(m => m.toObject()), { options: [] }]
    }));
    await this.#editMaterial(this.recipe.materials.length - 1);
  }

  /* -------------------------------------------- */

  /**
   * Open the dialog to edit a material. An open dialog of the material is brought to the front.
   * @param {number} index  Index of the material.
   * @returns {Promise<void>}
   */
  async #editMaterial(index) {
    if ( this.#materialDialogs.get(index)?.rendered ) return this.#materialDialogs.get(index).bringToFront();
    const dialog = new MaterialDialog({ recipeId: this.recipeId, index });
    this.#materialDialogs.set(index, dialog);
    await dialog.render({ force: true });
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
        label: "DND5E.ContextMenuActionEdit",
        icon: '<i class="fas fa-pen-to-square" inert></i>',
        onClick: (event, target) => this.#editMaterial(Number(target.dataset.index))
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
   * Handle removing a material.
   * @param {HTMLElement} target  Row element the context menu was triggered for.
   * @returns {Promise<void>}
   */
  async #removeMaterial(target) {
    const index = Number(target.dataset.index);
    await this.#materialDialogs.get(index)?.close();
    this.#materialDialogs.delete(index);
    this.#materialDialogs = new Map(Array.from(this.#materialDialogs, ([key, dialog]) => {
      if ( key < index ) return [key, dialog];
      dialog.options.index = key - 1;
      return [key - 1, dialog];
    }));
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
   * @param {string[]} uuids  UUIDs of the items to add.
   * @returns {Promise<void>}
   */
  async #addMaterialEntries(uuids) {
    const resolved = await resolveEntries(uuids.map(uuid => ({ uuid })), { inventoryOnly: true });
    if ( !resolved.length ) return;
    const existing = await resolveEntries(this.recipe.materials.flatMap(m => m.options));
    const keys = new Set(existing.map(({ entry, item }) => itemRefKey(entry, item)));
    const materials = [
      ...this.recipe.materials.map(m => m.toObject()),
      ...resolved.filter(({ item }) => !keys.has(itemRefKey(itemRef(item), item)))
        .map(({ item }) => ({ options: [itemRef(item)] }))
    ];
    await Recipe.update(this.recipeId, { materials });
  }

  /* -------------------------------------------- */

  /**
   * Handle dropping an item onto the materials.
   * @param {DragEvent} event
   * @returns {Promise<void>}
   */
  async #onDropItem(event) {
    event.preventDefault();
    event.currentTarget.classList.remove("is-dragover");
    const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
    if ( (data?.type !== "Item") || !data.uuid ) return;
    await this.#addMaterialEntries([data.uuid]);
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
