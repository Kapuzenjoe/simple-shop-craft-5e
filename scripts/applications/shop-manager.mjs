import { ANY_VALUE, CRAFTING_TOOLS } from "../config.mjs";
import { Recipe } from "../data/recipe-data.mjs";
import { Shop, ShopItemEntry } from "../data/shop-data.mjs";
import {
  applyItemSort, applyListControls, applyLoadingTooltip, breakdownCopper, buildItemTableSections,
  confirmDeleteShop, defaultActor, finalizeGroups, formatDuration, promptImportFiles, recipeCraftCost,
  resolveTotalHours, selectableActors, spotlightShop, toCopper
} from "../utils.mjs";
import CraftStartDialog from "./craft/craft-start-dialog.mjs";
import RecipeSheet from "./craft/recipe-sheet.mjs";
import VendorConfig from "./shops/shop-config/vendor-config.mjs";
import ShopCreateDialog from "./shops/shop-create-dialog.mjs";
import ShopSheet from "./shops/shop-sheet.mjs";
import TransactionLog from "./transaction-log.mjs";

const { Application5e } = game.dnd5e.applications.api;

/**
 * Cycle-able Shops-list sort modes, in cycle order.
 * @type {Record<string, { icon: string, label: string }>}
 */
const SHOP_SORT_MODES = {
  name: { icon: "fa-solid fa-arrow-down-a-z", label: "SIMPLE_SHOP_CRAFT_5E.ShopEditor.SortByName" },
  settlementCap: { icon: "fa-solid fa-arrow-down-1-9", label: "SIMPLE_SHOP_CRAFT_5E.ShopManager.Shops.SortBySettlementCap" }
};

/**
 * Cycle-able Recipes-list sort modes, in cycle order.
 * @type {Record<string, { icon: string, label: string }>}
 */
const RECIPE_SORT_MODES = {
  name: { icon: "fa-solid fa-arrow-down-a-z", label: "SIMPLE_SHOP_CRAFT_5E.ShopEditor.SortByName" },
  materialValue: { icon: "fa-solid fa-arrow-down-1-9", label: "SIMPLE_SHOP_CRAFT_5E.ShopManager.Recipes.SortByMaterialValue" }
};

/**
 * Cycle-able Recipes-list grouping modes, in cycle order.
 * @type {Record<string, { icon: string, label: string }>}
 */
const RECIPE_GROUP_MODES = {
  type: { icon: "fa-solid fa-layer-group", label: "DND5E.FilterGroupCategory" },
  tool: { icon: "fa-solid fa-hammer", label: "SIMPLE_SHOP_CRAFT_5E.ShopManager.Recipes.GroupByTool" }
};

/**
 * GM-facing application for managing shops.
 */
export default class ShopManager extends Application5e {

  /** @override */
  static DEFAULT_OPTIONS = {
    id: "shop-manager",
    classes: ["simple-shop-craft-5e", "shop-manager", "standard-form"],
    window: {
      title: "SIMPLE_SHOP_CRAFT_5E.ShopManager.Title",
      resizable: true
    },
    position: {
      width: 720,
      height: 640
    },
    actions: {
      createRecipe: ShopManager.#createRecipe,
      createShop: ShopManager.#createShop,
      editShop: ShopManager.#editShop,
      importDefaultRecipes: ShopManager.#importDefaultRecipes,
      importRecipes: ShopManager.#importRecipes,
      startCraft: ShopManager.#startCraft,
      toggleActive: ShopManager.#toggleActive
    }
  };

  /* -------------------------------------------- */

  /** @override */
  static PARTS = {
    tabs: {
      template: "modules/simple-shop-craft-5e/templates/shared/tabs.hbs",
      templates: ["templates/generic/tab-navigation.hbs"]
    },
    shops: {
      template: "modules/simple-shop-craft-5e/templates/shop-manager/shops.hbs",
      templates: ["modules/simple-shop-craft-5e/templates/shared/item-avatar-name.hbs"]
    },
    recipes: {
      template: "modules/simple-shop-craft-5e/templates/shop-manager/recipes.hbs",
      templates: ["modules/simple-shop-craft-5e/templates/shared/item-avatar-name.hbs"]
    }
  };

  /* -------------------------------------------- */

  /** @override */
  static TABS = {
    primary: {
      tabs: [
        { id: "shops", label: "SIMPLE_SHOP_CRAFT_5E.ShopManager.Tabs.Shops" },
        { id: "recipes", label: "SIMPLE_SHOP_CRAFT_5E.ShopManager.Tabs.Recipes" }
      ],
      initial: "shops"
    }
  };

  /* -------------------------------------------- */
  /*  Properties                                  */
  /* -------------------------------------------- */

  /**
   * Current name search query for the shops list.
   * @type {string}
   */
  #shopSearch = "";

  /* -------------------------------------------- */

  /**
   * Current sort mode for the shops list, a key of {@link SHOP_SORT_MODES}.
   * @type {"name"|"settlementCap"}
   */
  #shopSort = "name";

  /* -------------------------------------------- */

  /**
   * Current name search query for the recipes list.
   * @type {string}
   */
  #recipeSearch = "";

  /* -------------------------------------------- */

  /**
   * Current item-type filter for the recipes list. Empty string means no filter.
   * @type {string}
   */
  #recipeTypeFilter = "";

  /* -------------------------------------------- */

  /**
   * Keys of the tools the recipes list is limited to, with `"none"` for recipes without a tool. Empty means the
   * list is not limited.
   * @type {Set<string>}
   */
  #toolFilter = new Set();

  /* -------------------------------------------- */

  /**
   * Current sort mode for the recipes list, a key of {@link RECIPE_SORT_MODES}.
   * @type {"name"|"materialValue"}
   */
  #recipeSort = "name";

  /* -------------------------------------------- */

  /**
   * Current grouping mode for the recipes list, a key of {@link RECIPE_GROUP_MODES}.
   * @type {"type"|"tool"}
   */
  #recipeGroup = "type";

  /* -------------------------------------------- */

  /**
   * UUID of the character the recipes list is shown for. Empty string means no character, which shows every
   * recipe and is only available to the GM.
   * @type {string}
   */
  #actorUuid = "";

  /* -------------------------------------------- */

  /**
   * Whether the recipes list hides the recipes the selected character can't craft.
   * @type {boolean}
   */
  #craftableOnly = false;

  /* -------------------------------------------- */

  /**
   * Target items and crafting costs of the recipes, kept until the recipes change. The selected character and
   * tools do not affect them.
   * @type {{ recipes: Recipe[], entries: Map<Recipe, { item: object|null, cost: object|null }> }|null}
   */
  #resolvedRecipes = null;

  /* -------------------------------------------- */

  /**
   * Hooks that refresh the recipes when the items or data of the selected character change, as `[name, id]`.
   * @type {[string, number][]}
   */
  #hooks = [];

  /* -------------------------------------------- */

  /**
   * Refresh the recipes once a burst of changes has settled.
   * @type {Function}
   */
  #refreshRecipes = foundry.utils.debounce(() => {
    if ( this.rendered ) this.render({ parts: ["recipes"] });
  }, 250);

  /* -------------------------------------------- */
  /*  Rendering                                   */
  /* -------------------------------------------- */

  /** @inheritDoc */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.isGM = game.user.isGM;
    context.isModern = game.settings.get("dnd5e", "rulesVersion") === "modern";
    const shops =Shop.getAll().filter(s => context.isGM || s.active);
    const byName = (a, b) => a.name.localeCompare(b.name);
    const capCP = shop => shop.settlementCap.value == null
      ? Number.MAX_SAFE_INTEGER
      : toCopper(shop.settlementCap.value, shop.settlementCap.denomination);
    const sorted = (this.#shopSort === "settlementCap")
      ? shops.toSorted((a, b) => (capCP(a) - capCP(b)) || byName(a, b))
      : shops.toSorted(byName);
    const rows = sorted.map(shop => {
      const sceneNames = context.isGM && (shop.activationMode === "scene")
        ? Array.from(shop.scenes, uuid => fromUuidSync(uuid, { strict: false })?.name).filter(name => name)
        : [];
      return {
        shop, openingHours: shop.openingHoursDisplay(), subtitle: shop.location,
        settlementCapDisplay: (shop.settlementCap.value != null) ? breakdownCopper(capCP(shop)) : null,
        sceneTooltip: sceneNames.length
          ? [_loc("SIMPLE_SHOP_CRAFT_5E.ShopManager.Shops.SceneActivation"), ...sceneNames].join("\n") : "",
        template: "modules/simple-shop-craft-5e/templates/shop-manager/shop-row.hbs"
      };
    });
    const columns = [
      { id: "npc", label: "SIMPLE_SHOP_CRAFT_5E.Owner" },
      { id: "openingHours", label: "SIMPLE_SHOP_CRAFT_5E.ShopEditor.OpeningHours" },
      { id: "settlementCap", label: "SIMPLE_SHOP_CRAFT_5E.ShopEditor.SettlementCap" },
      { id: "active", label: "SIMPLE_SHOP_CRAFT_5E.ShopManager.Shops.Status" },
      { id: "controls" }
    ];
    const sections = context.isGM
      ? [
        { label: "SIMPLE_SHOP_CRAFT_5E.ShopManager.Shops.Active", columns, rows: rows.filter(r => r.shop.active) },
        { label: "SIMPLE_SHOP_CRAFT_5E.ShopManager.Shops.Inactive", columns, rows: rows.filter(r => !r.shop.active) }
      ].filter(s => s.rows.length)
      : [{ label: "SIMPLE_SHOP_CRAFT_5E.Shop", columns, rows }];
    context.table = {
      hasRows: rows.length > 0,
      emptyLabel: "SIMPLE_SHOP_CRAFT_5E.ShopManager.Shops.None",
      sections
    };
    const recipes = Recipe.getAll();
    const { actor, actors } = this._resolveActor();
    context.actorOptions = [
      ...(context.isGM ? [{ value: "", label: _loc("SIMPLE_SHOP_CRAFT_5E.ShopManager.Recipes.AllRecipes") }] : []),
      ...actors.map(a => ({ value: a.uuid, label: a.name }))
    ].map(o => ({ ...o, selected: o.value === this.#actorUuid }));
    context.hasActor = !!actor;
    context.craftableOnly = this.#craftableOnly;
    const visibleRecipes = (actor || !context.isGM) ? recipes.filter(r => r.canCraft(actor)) : recipes;
    let cached = this.#resolvedRecipes;
    if ( cached?.recipes !== recipes ) {
      cached = { recipes, entries: new Map() };
      this.#resolvedRecipes = cached;
    }
    const missing = visibleRecipes.filter(recipe => !cached.entries.has(recipe));
    if ( missing.length ) {
      const resolved = await ShopItemEntry.resolveMany(missing.map(r => r.targetItem));
      const costs = await Promise.all(resolved.map(({ item }, index) => recipeCraftCost(missing[index], item)));
      missing.forEach((recipe, index) => {
        cached.entries.set(recipe, { item: resolved[index].item, cost: costs[index] });
      });
    }
    const targetResolved = visibleRecipes.map(recipe => cached.entries.get(recipe));
    const craftCosts = targetResolved.map(({ cost }) => cost);
    const checks = actor ? await Promise.all(visibleRecipes.map((recipe, index) => {
      const item = targetResolved[index].item;
      if ( recipe.isTargetMissing(item) ) return null;
      return recipe.checkCraft(actor, { thresholdCP: recipe.craftThreshold(craftCosts[index], item) });
    })) : [];
    const toolLabel = key => game.dnd5e.documents.Trait.keyLabel(key, { trait: "tool" });
    const skillLabel = key => _loc(CONFIG.DND5E.skills[key]?.label ?? key);
    const unlockedDisplay = recipe => {
      if ( recipe.unlockMode === "all" ) {
        return { unlockedLabel: _loc("SIMPLE_SHOP_CRAFT_5E.ShopManager.Recipes.UnlockedAll"), unlockedTooltip: "" };
      }
      const party = game.actors.party;
      const candidates = party ? party.system.playerCharacters : game.actors.filter(a => a.system.isCharacter);
      const names = candidates.filter(a => recipe.canCraft(a)).map(a => a.name);
      return { unlockedLabel: names.length ? String(names.length) : "", unlockedTooltip: names.join("\n") };
    };
    const recipeRows = visibleRecipes
      .map((recipe, index) => {
        const item = targetResolved[index]?.item;
        const materialValueCP = recipe.craftThreshold(craftCosts[index], item);
        return {
          recipe,
          displayName: recipe.displayName(item),
          itemUuid: item?.uuid ?? null,
          ...unlockedDisplay(recipe),
          toolProfTooltip: Array.from(recipe.toolProficiencies).map(toolLabel).filter(Boolean).join("\n"),
          skillProfTooltip: Array.from(recipe.skillProficiencies).map(skillLabel).filter(Boolean).join("\n"),
          type: item?.type ?? "unknown",
          tools: recipe.toolProficiencies.size ? Array.from(recipe.toolProficiencies) : ["none"],
          targetMissing: recipe.isTargetMissing(item),
          bundleSize: (recipe.targetQuantity > 1) ? recipe.targetQuantity : null,
          materialValueCP,
          materialValueDisplay: recipe.ignoreCraftValue ? null : breakdownCopper(materialValueCP),
          durationDisplay: formatDuration(resolveTotalHours(recipe, craftCosts[index], item)),
          craftStatus: checks[index]?.status ?? null,
          statusTooltip: (checks[index]?.reasons ?? []).map(key => _loc(Recipe.BLOCKER_LABELS[key])).join("\n")
        };
      })
      .toSorted((a, b) => a.displayName.localeCompare(b.displayName))
      .filter(row => !this.#craftableOnly || (row.craftStatus !== "blocked"));
    let total = 0;
    const toolCounts = new Map();
    for ( const row of recipeRows ) {
      if ( row.targetMissing && !context.isGM ) continue;
      total++;
      for ( const key of row.tools ) toolCounts.set(key, (toolCounts.get(key) ?? 0) + 1);
    }
    this.#toolFilter = new Set(Array.from(this.#toolFilter).filter(key => toolCounts.has(key)));
    const toolName = key => (key === "none") ? _loc("SIMPLE_SHOP_CRAFT_5E.ShopManager.Recipes.NoTool") : toolLabel(key);
    const toolOrder = (a, b) => {
      if ( (a === "none") !== (b === "none") ) return (a === "none") ? 1 : -1;
      return toolName(a).localeCompare(toolName(b));
    };
    context.toolChips = [
      {
        value: ANY_VALUE, label: _loc("SIMPLE_SHOP_CRAFT_5E.ShopEditor.GenerateItemAny"),
        count: total, active: !this.#toolFilter.size
      },
      ...Array.from(toolCounts.keys()).sort(toolOrder).map(key => ({
        value: key, label: toolName(key), count: toolCounts.get(key), active: this.#toolFilter.has(key)
      }))
    ];
    const listedRows = this.#toolFilter.size
      ? recipeRows.filter(row => row.tools.some(key => this.#toolFilter.has(key)))
      : recipeRows;
    const recipeGroups = new Map();
    for ( const row of listedRows ) {
      if ( !recipeGroups.has(row.type) ) recipeGroups.set(row.type, []);
      recipeGroups.get(row.type).push(row);
    }
    const typeGroups = finalizeGroups(recipeGroups);
    context.recipeTypes = typeGroups.map(({ type, label }) => ({ type, label }));
    if ( this.#recipeTypeFilter && !typeGroups.some(({ type }) => type === this.#recipeTypeFilter) ) {
      this.#recipeTypeFilter = "";
    }
    let groups = typeGroups;
    if ( this.#recipeGroup === "tool" ) {
      const toolGroups = new Map();
      for ( const row of listedRows ) {
        for ( const key of row.tools ) {
          if ( this.#toolFilter.size && !this.#toolFilter.has(key) ) continue;
          if ( !toolGroups.has(key) ) toolGroups.set(key, []);
          toolGroups.get(key).push(row);
        }
      }
      groups = Array.from(toolGroups, ([type, items]) => ({ type, items, label: toolName(type) }))
        .sort((a, b) => toolOrder(a.type, b.type));
    }
    context.recipeTable = buildItemTableSections({
      groups,
      emptyLabel: "SIMPLE_SHOP_CRAFT_5E.ShopManager.Recipes.None",
      columns: [
        { id: "materialValue", label: "SIMPLE_SHOP_CRAFT_5E.ShopManager.Recipes.MaterialValue" },
        { id: "duration", label: "DND5E.Duration" },
        { id: "requires", label: "SIMPLE_SHOP_CRAFT_5E.ShopManager.Recipes.Requires" },
        ...(context.isGM ? [
          { id: "unlocked", label: "SIMPLE_SHOP_CRAFT_5E.ShopManager.Recipes.Unlocked" },
          { id: "controls" }
        ] : [])
      ],
      rowTemplate: "modules/simple-shop-craft-5e/templates/shop-manager/recipe-row.hbs"
    });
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

  /**
   * Resolve the character the recipes are shown for, falling back to the default if the chosen one can no longer
   * be selected.
   * @returns {{ actor: Actor5e|null, actors: Actor5e[] }}  The character and all selectable characters.
   * @protected
   */
  _resolveActor() {
    const actors = selectableActors();
    const actor = actors.find(a => a.uuid === this.#actorUuid) ?? defaultActor(actors);
    this.#actorUuid = actor?.uuid ?? "";
    return { actor, actors };
  }

  /* -------------------------------------------- */
  /*  Life-Cycle Handlers                         */
  /* -------------------------------------------- */

  /** @inheritDoc */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    new game.dnd5e.applications.ContextMenu5e(this.element, "[data-shop-id]", [], {
      onOpen: element => {
        const shop = Shop.get(element.dataset.shopId);
        ui.context.menuItems = (game.user.isGM && shop) ? this._getShopContextOptions(shop) : [];
      },
      jQuery: false
    });
    new game.dnd5e.applications.ContextMenu5e(this.element, "[data-recipe-id]", [], {
      onOpen: element => {
        const recipe = Recipe.get(element.dataset.recipeId);
        ui.context.menuItems = (game.user.isGM && recipe) ? this._getRecipeContextOptions(recipe) : [];
      },
      jQuery: false
    });
    const refresh = document => {
      const { actor } = this._resolveActor();
      if ( actor && ((document === actor) || (document.parent === actor)) ) this.#refreshRecipes();
    };
    this.#hooks = ["createItem", "updateItem", "deleteItem", "updateActor"]
      .map(name => [name, Hooks.on(name, refresh)]);
  }

  /* -------------------------------------------- */

  /** @inheritDoc */
  _onClose(options) {
    super._onClose(options);
    for ( const [name, id] of this.#hooks ) Hooks.off(name, id);
    this.#hooks = [];
  }

  /* -------------------------------------------- */

  /** @inheritDoc */
  _attachPartListeners(partId, htmlElement, options) {
    super._attachPartListeners(partId, htmlElement, options);

    if ( partId === "shops" ) {
      applyListControls(htmlElement, {
        sortModes: SHOP_SORT_MODES, sort: this.#shopSort, setSort: v => this.#shopSort = v,
        search: this.#shopSearch, setSearch: v => this.#shopSearch = v,
        onSort: () => this.render()
      });
    }

    if ( partId === "recipes" ) {
      htmlElement.querySelector('select[name="actor"]')?.addEventListener("change", event => {
        this.#actorUuid = event.target.value;
        this.render({ parts: ["recipes"] });
      });
      htmlElement.querySelector(".tool-chips")?.addEventListener("click", event => {
        // "Any" is exclusive: it clears the selection, and deselecting the last tool restores it
        const { tool } = event.target.closest("[data-tool]")?.dataset ?? {};
        if ( !tool ) return;
        if ( tool === ANY_VALUE ) this.#toolFilter = new Set();
        else if ( !this.#toolFilter.delete(tool) ) this.#toolFilter.add(tool);
        this.render({ parts: ["recipes"] });
      });
      htmlElement.querySelector(".craftable-control")?.addEventListener("click", () => {
        this.#craftableOnly = !this.#craftableOnly;
        this.render({ parts: ["recipes"] });
      });
      htmlElement.querySelectorAll(".item-tooltip[data-uuid]").forEach(el => applyLoadingTooltip(el));
      const content = applyListControls(htmlElement, {
        sortModes: RECIPE_SORT_MODES, sort: this.#recipeSort, setSort: v => this.#recipeSort = v,
        typeFilter: this.#recipeTypeFilter, setTypeFilter: v => this.#recipeTypeFilter = v,
        search: this.#recipeSearch, setSearch: v => this.#recipeSearch = v,
        onSort: () => this.render()
      });
      if ( content ) applyItemSort(this.#recipeSort, content);

      const groupButton = htmlElement.querySelector(".group-control");
      if ( groupButton ) {
        const { icon, label } = RECIPE_GROUP_MODES[this.#recipeGroup];
        groupButton.querySelector("i").className = icon;
        groupButton.setAttribute("aria-label", _loc(label));
        groupButton.addEventListener("click", () => {
          const modes = Object.keys(RECIPE_GROUP_MODES);
          this.#recipeGroup = modes[(modes.indexOf(this.#recipeGroup) + 1) % modes.length];
          this.render();
        });
      }
    }
  }

  /* -------------------------------------------- */
  /*  Event Listeners and Handlers                */
  /* -------------------------------------------- */

  /**
   * Handle creating a new recipe and opening its editor immediately.
   * @this {ShopManager}
   * @returns {Promise<void>}
   */
  static async #createRecipe() {
    const created = await Recipe.create({ name: "" });
    new RecipeSheet({ recipeId: created._id }).render({ force: true });
  }

  /* -------------------------------------------- */

  /**
   * Handle importing one or more recipes, each from its own exported JSON file.
   * @this {ShopManager}
   * @returns {Promise<void>}
   */
  static async #importRecipes() {
    const files = await promptImportFiles({
      title: "SIMPLE_SHOP_CRAFT_5E.ShopManager.Recipes.Import",
      hint: "SIMPLE_SHOP_CRAFT_5E.ShopManager.Recipes.ImportHint", multiple: true
    });
    if ( !files ) return;
    const created = [];
    const updated = [];
    const failed = [];
    for ( const file of files ) {
      try {
        const data = JSON.parse(await foundry.utils.readTextFromFile(file));
        const name = data.name || data.targetItem?.identifier || data.targetItem?.uuid
          || _loc("SIMPLE_SHOP_CRAFT_5E.NewRecipePlaceholder");
        if ( Recipe.get(data._id) ) {
          await Recipe.update(data._id, data);
          updated.push(name);
        } else {
          await Recipe.create(data);
          created.push(name);
        }
      } catch ( err ) {
        console.error(err);
        failed.push(file.name);
      }
    }
    const parts = [];
    if ( created.length ) {
      parts.push(_loc("SIMPLE_SHOP_CRAFT_5E.ShopManager.Recipes.ImportCreated", { names: created.join(", ") }));
    }
    if ( updated.length ) {
      parts.push(_loc("SIMPLE_SHOP_CRAFT_5E.ShopManager.Recipes.ImportUpdated", { names: updated.join(", ") }));
    }
    if ( parts.length ) ui.notifications.info(parts.join(" "));
    else ui.notifications.warn("SIMPLE_SHOP_CRAFT_5E.ShopManager.Recipes.ImportNone", { localize: true });
    if ( failed.length ) {
      ui.notifications.warn(_loc("SIMPLE_SHOP_CRAFT_5E.ShopManager.Recipes.ImportFailed", { names: failed.join(", ") }));
    }
  }

  /* -------------------------------------------- */

  /**
   * Handle creating the default recipes of a tool picked in a prompt.
   * @this {ShopManager}
   * @returns {Promise<void>}
   */
  static async #importDefaultRecipes() {
    const tools = Object.keys(CRAFTING_TOOLS)
      .map(value => ({ value, label: game.dnd5e.documents.Trait.keyLabel(value, { trait: "tool" }) }))
      .sort((a, b) => a.label.localeCompare(b.label, game.i18n.lang));
    const group = foundry.applications.fields.createFormGroup({
      label: _loc("SIMPLE_SHOP_CRAFT_5E.Tool"),
      hint: _loc("SIMPLE_SHOP_CRAFT_5E.ShopManager.Recipes.ImportDefaultsHint"),
      input: foundry.applications.fields.createSelectInput({ name: "tool", options: tools })
    }).outerHTML;
    const tool = await foundry.applications.api.DialogV2.prompt({
      rejectClose: false,
      content: `<fieldset>${group}</fieldset>`,
      window: { title: "SIMPLE_SHOP_CRAFT_5E.ShopManager.Recipes.ImportDefaults" },
      ok: {
        label: "DOCUMENT.ImportData", icon: "fa-solid fa-file-import",
        callback: (event, button) => button.form.elements.tool.value
      }
    });
    if ( !tool ) return;
    const created = await Recipe.createDefaults(tool);
    if ( created.length ) {
      ui.notifications.info(_loc("SIMPLE_SHOP_CRAFT_5E.ShopManager.Recipes.ImportCreated", { names: created.join(", ") }));
    } else ui.notifications.warn("SIMPLE_SHOP_CRAFT_5E.ShopManager.Recipes.ImportNone", { localize: true });
  }

  /* -------------------------------------------- */

  /**
   * Handle creating a new shop: small name/starter-pack prompt, then opens the full edit view.
   * @this {ShopManager}
   * @returns {Promise<void>}
   */
  static async #createShop() {
    await new ShopCreateDialog().render({ force: true });
  }

  /* -------------------------------------------- */

  /**
   * Open the editor for an existing recipe.
   * @param {string} recipeId
   */
  #editRecipe(recipeId) {
    new RecipeSheet({ recipeId }).render({ force: true });
  }

  /* -------------------------------------------- */

  /**
   * Handle opening the editor for an existing shop.
   * @this {ShopManager}
   * @param {Event} event         Triggering click event.
   * @param {HTMLElement} target  Button that was clicked.
   */
  static #editShop(event, target) {
    const shop = Shop.get(target.dataset.shopId);
    if ( !game.user.isGM && !shop.isOpen() ) {
      ui.notifications.warn("SIMPLE_SHOP_CRAFT_5E.ShopManager.Shops.Closed", { localize: true });
      return;
    }
    new ShopSheet({ shopId: shop._id }).render({ force: true });
  }

  /* -------------------------------------------- */

  /**
   * Handle starting a craft from a recipe row.
   * @this {ShopManager}
   * @param {Event} event         Triggering click event.
   * @param {HTMLElement} target  Element that was clicked.
   */
  static #startCraft(event, target) {
    const recipe = Recipe.get(target.dataset.recipeId);
    if ( !recipe ) return;
    const { actor } = this._resolveActor();
    if ( !actor ) {
      ui.notifications.warn("SIMPLE_SHOP_CRAFT_5E.NoActorSelectedHint", { localize: true });
      return;
    }
    if ( !game.user.isGM && !recipe.canCraft(actor) ) {
      ui.notifications.warn("SIMPLE_SHOP_CRAFT_5E.ShopManager.Recipes.Locked", { localize: true });
      return;
    }
    new CraftStartDialog({ recipeId: recipe._id, actorUuid: actor.uuid }).render({ force: true });
  }

  /* -------------------------------------------- */

  /**
   * Handle toggling a shop's active/visible state.
   * @this {ShopManager}
   * @param {Event} event         Triggering click event.
   * @param {HTMLElement} target  Element that was clicked.
   * @returns {Promise<void>}
   */
  static async #toggleActive(event, target) {
    const shop = Shop.get(target.dataset.shopId);
    await this.#setShopActive(shop, !shop.active);
  }

  /* -------------------------------------------- */
  /*  Helpers                                     */
  /* -------------------------------------------- */

  /**
   * Add a button to the Item Directory sidebar header to open this application.
   * @param {HTMLElement} html  Rendered Item Directory element.
   */
  static injectSidebarButton(html) {
    if ( html.querySelector(".header-actions .open-shop-manager") ) return;
    const button = document.createElement("button");
    button.type = "button";
    button.classList.add("open-shop-manager");
    button.innerHTML = `<i class="fas fa-store" inert></i> ${_loc("SIMPLE_SHOP_CRAFT_5E.ShopManager.Title")}`;
    button.addEventListener("click", () => (new ShopManager()).render({ force: true }));
    html.querySelector(".header-actions").append(button);
  }

  /* -------------------------------------------- */

  /**
   * Prepare an array of context menu options which are available for a recipe row.
   * @param {Recipe} recipe
   * @returns {ContextMenuEntry[]}
   * @protected
   */
  _getRecipeContextOptions(recipe) {
    return [
      {
        label: "DND5E.ContextMenuActionEdit",
        icon: '<i class="fa-solid fa-pen-to-square fa-fw"></i>',
        onClick: () => this.#editRecipe(recipe._id)
      },
      {
        label: "SIMPLE_SHOP_CRAFT_5E.ShopManager.Recipes.Export",
        icon: '<i class="fa-solid fa-file-export fa-fw"></i>',
        onClick: () => this.#exportRecipe(recipe)
      },
      {
        label: "SIMPLE_SHOP_CRAFT_5E.ShopManager.Recipes.Delete",
        icon: '<i class="fa-solid fa-trash fa-fw"></i>',
        onClick: () => this.#confirmDeleteRecipe(recipe)
      }
    ];
  }

  /* -------------------------------------------- */

  /**
   * Handle exporting a recipe to a JSON file.
   * @param {Recipe} recipe
   */
  #exportRecipe(recipe) {
    const data = recipe.toObject();
    const filename = ["simple-shop-craft-5e-recipe", recipe.name?.slugify(), recipe._id].filterJoin("-");
    foundry.utils.saveDataToFile(JSON.stringify(data, null, 2), "application/json", `${filename}.json`);
  }

  /* -------------------------------------------- */

  /**
   * Prepare an array of context menu options which are available for a shop row.
   * @param {Shop} shop
   * @returns {ContextMenuEntry[]}
   * @protected
   */
  _getShopContextOptions(shop) {
    return [
      {
        label: shop.active
          ? "SIMPLE_SHOP_CRAFT_5E.ShopManager.Shops.Deactivate"
          : "SIMPLE_SHOP_CRAFT_5E.ShopManager.Shops.Activate",
        icon: `<i class="fa-solid fa-toggle-${shop.active ? "off" : "on"} fa-fw"></i>`,
        onClick: () => this.#setShopActive(shop, !shop.active)
      },
      {
        label: "SIMPLE_SHOP_CRAFT_5E.ShopEditor.VendorSettings",
        icon: '<i class="fa-solid fa-cog fa-fw"></i>',
        onClick: () => this.#editVendorSettings(shop)
      },
      {
        label: "SIMPLE_SHOP_CRAFT_5E.TransactionLog.Open",
        icon: '<i class="fa-solid fa-scroll fa-fw"></i>',
        onClick: () => new TransactionLog({ shopId: shop._id }).render({ force: true })
      },
      {
        label: "SIMPLE_SHOP_CRAFT_5E.ShopEditor.Spotlight",
        icon: '<i class="fa-solid fa-bullhorn fa-fw"></i>',
        onClick: () => spotlightShop(shop._id)
      },
      {
        label: "SIMPLE_SHOP_CRAFT_5E.ShopManager.Shops.Duplicate",
        icon: '<i class="fa-solid fa-copy fa-fw"></i>',
        onClick: () => this.#duplicateShop(shop)
      },
      {
        label: "SIMPLE_SHOP_CRAFT_5E.ShopManager.Shops.Delete",
        icon: '<i class="fa-solid fa-trash fa-fw"></i>',
        onClick: () => this.#confirmDeleteShop(shop)
      }
    ];
  }

  /* -------------------------------------------- */

  /**
   * Handle deleting an existing recipe, after confirmation.
   * @param {Recipe} recipe
   * @returns {Promise<void>}
   */
  async #confirmDeleteRecipe(recipe) {
    const confirmed = await foundry.applications.api.DialogV2.confirm({
      window: { title: "SIMPLE_SHOP_CRAFT_5E.ShopManager.Recipes.Delete" },
      content: `<p>${_loc("SIMPLE_SHOP_CRAFT_5E.ShopManager.Recipes.DeleteConfirm")}</p>`
    });
    if ( !confirmed ) return;
    await Recipe.delete(recipe._id);
  }

  /* -------------------------------------------- */

  /**
   * Handle deleting an existing shop, after confirmation.
   * @param {Shop} shop
   * @returns {Promise<void>}
   */
  async #confirmDeleteShop(shop) {
    const confirmed = await confirmDeleteShop();
    if ( !confirmed ) return;
    await Shop.delete(shop._id);
  }

  /* -------------------------------------------- */

  /**
   * Handle duplicating an existing shop.
   * @param {Shop} shop
   * @returns {Promise<void>}
   */
  async #duplicateShop(shop) {
    await Shop.duplicate(shop);
  }

  /* -------------------------------------------- */

  /**
   * Open the Vendor Settings dialog for a shop.
   * @param {Shop} shop
   */
  #editVendorSettings(shop) {
    new VendorConfig({ shop, onUpdate: updateData => Shop.update(shop._id, updateData) })
      .render({ force: true });
  }

  /* -------------------------------------------- */

  /**
   * Set a shop's active/visible state.
   * @param {Shop} shop
   * @param {boolean} active
   * @returns {Promise<void>}
   */
  async #setShopActive(shop, active) {
    await Shop.update(shop._id, { active });
  }
}
