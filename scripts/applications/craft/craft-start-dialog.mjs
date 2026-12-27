import { CraftMessageData } from "../../data/craft-message.mjs";
import { Recipe, RecipeMaterial } from "../../data/recipe-data.mjs";
import { ShopItemEntry } from "../../data/shop-data.mjs";
import {
  applyDropArea, breakdownCopper, formatDuration, maxHoursPerWorkday, openItemSheet,
  rarityLabel, recipeCraftCost, resolveBundleSize, resolveTotalHours
} from "../../utils.mjs";
import { applyOptionTooltip, describeOption } from "./material-dialog.mjs";

const { Dialog5e } = game.dnd5e.applications.api;

/**
 * @import { RecipeMaterialCard, RecipeMaterialLine } from "../../_types.mjs";
 */

/**
 * Number of stacks of a material line shown before the rest is collapsed.
 * @type {number}
 */
const VISIBLE_STACKS = 4;

/**
 * Player-facing dialog to request starting a craft: tool/material selection against a recipe's
 * requirements, with optional gold fill-in, ending in a GM-confirmation chat card.
 */
export default class CraftStartDialog extends Dialog5e {
  constructor({ recipeId, actorUuid, ...options }={}) {
    super(options);
    this.recipeId = recipeId;
    this.selectedActorUuid = actorUuid ?? "";
  }

  /* -------------------------------------------- */

  /** @override */
  static DEFAULT_OPTIONS = {
    id: "craft-start-dialog-{id}",
    classes: ["simple-shop-craft-5e", "craft-start-dialog", "standard-form"],
    window: { resizable: true },
    position: { width: 480, height: "auto" },
    actions: {
      chooseSpell: CraftStartDialog.#chooseSpell,
      openItemSheet: CraftStartDialog.#openItemSheet,
      removeMaterial: CraftStartDialog.#removeMaterial,
      removeSpell: CraftStartDialog.#removeSpell,
      startCraft: CraftStartDialog.#startCraft,
      stepCount: CraftStartDialog.#stepCount,
      stepMaterialQuantity: CraftStartDialog.#stepMaterialQuantity
    }
  };

  /* -------------------------------------------- */

  /** @override */
  static PARTS = {
    ...super.PARTS,
    content: {
      template: "modules/simple-shop-craft-5e/templates/craft/craft-start-dialog/content.hbs",
      templates: [
        "modules/simple-shop-craft-5e/templates/craft/craft-start-dialog/material-card.hbs",
        "modules/simple-shop-craft-5e/templates/shared/currency-parts.hbs"
      ]
    }
  };

  /* -------------------------------------------- */
  /*  Properties                                  */
  /* -------------------------------------------- */

  /**
   * Id of the recipe being crafted.
   * @type {string}
   */
  recipeId;

  /* -------------------------------------------- */

  /**
   * UUID of the crafting actor, passed in when the dialog is opened.
   * @type {string}
   */
  selectedActorUuid;

  /* -------------------------------------------- */

  /**
   * Ids of owned items added as freeform materials.
   * @type {Set<string>}
   */
  #freeformIds = new Set();

  /* -------------------------------------------- */

  /**
   * Whether the player has claimed workshop access in place of owning the tool.
   * @type {boolean}
   */
  #workshopClaimed = false;

  /* -------------------------------------------- */

  /**
   * Gold payments chosen, `"value"` for the missing material value or the index of a material paid with its currency.
   * @type {Set<string>}
   */
  #paid = new Set();

  /* -------------------------------------------- */

  /**
   * Selected quantity per candidate item, keyed by `{index}:{optionIndex}:{itemId}`.
   * @type {Map<string, number>}
   */
  #materialQuantities = new Map();

  /* -------------------------------------------- */

  /**
   * Number of runs of the recipe to craft at once.
   * @type {number}
   */
  #count = 1;

  /* -------------------------------------------- */

  /**
   * Name of the resolved target item, cached as a title fallback once known.
   * @type {string|null}
   */
  #targetItemName = null;

  /* -------------------------------------------- */

  /**
   * UUID of the chosen spell for a spell-scroll recipe.
   * @type {string|null}
   */
  #chosenSpellUuid = null;

  /* -------------------------------------------- */

  /**
   * Save DC override for a spell-scroll recipe, or `null` to use the computed default.
   * @type {number|null}
   */
  #scrollDC = null;

  /* -------------------------------------------- */

  /**
   * Attack bonus override for a spell-scroll recipe, or `null` to use the computed default.
   * @type {number|null}
   */
  #scrollBonus = null;

  /* -------------------------------------------- */

  /**
   * Whether the craft is currently being requested.
   * @type {boolean}
   */
  #requesting = false;

  /* -------------------------------------------- */

  /**
   * The crafting actor.
   * @type {Actor5e|null}
   */
  get actor() {
    return this.selectedActorUuid ? fromUuidSync(this.selectedActorUuid) : null;
  }

  /* -------------------------------------------- */

  /**
   * The recipe being crafted.
   * @type {Recipe}
   */
  get recipe() {
    return Recipe.get(this.recipeId);
  }

  /* -------------------------------------------- */

  /** @override */
  get title() {
    return this.#targetItemName || _loc("SIMPLE_SHOP_CRAFT_5E.NewRecipePlaceholder");
  }

  /* -------------------------------------------- */

  /** @inheritDoc */
  get subtitle() {
    return this.actor?.name ?? "";
  }

  /* -------------------------------------------- */
  /*  Rendering                                   */
  /* -------------------------------------------- */

  /** @inheritDoc */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.state = await this.#computeState();
    this.#targetItemName = context.state.recipe.displayName(context.state.targetItem);
    return context;
  }

  /* -------------------------------------------- */

  /** @inheritDoc */
  async _prepareContentContext(context, options) {
    context = await super._prepareContentContext(context, options);
    const state = context.state;

    context.recipe = state.recipe;
    context.targetItem = state.targetItem;
    context.workshop = (state.recipe.allowWorkshopOverride && state.toolStatuses.length)
      ? { checked: this.#workshopClaimed } : null;
    context.noActor = !state.actor;
    context.locked = !state.unlocked;

    context.count = (state.targetItem?.type === "container") ? null : state.count;
    const makes = state.recipe.targetQuantity;
    const duration = formatDuration(state.totalHours);
    context.targetTile = state.targetItem ? {
      img: state.targetItem.img, name: state.targetItem.name, uuid: state.targetItem.uuid,
      quantity: (makes > 1) ? makes : null, note: duration
    } : null;

    context.spellField = null;
    context.noEligibleSpell = false;
    context.chosenSpell = null;
    context.spellValueFields = null;
    if ( state.recipe.spellScroll ) {
      if ( state.recipe.spellScroll.spellSource === "compendium" ) {
        context.chosenSpell = state.chosenSpell;
      } else {
        context.noEligibleSpell = !state.spellOptions.length;
        if ( state.spellOptions.length ) {
          context.spellField = [{
            field: new foundry.data.fields.StringField(), name: "spellUuid", value: state.chosenSpell?.uuid ?? "",
            options: state.spellOptions.map(i => ({ value: i.uuid, label: i.name }))
          }];
        }
      }
      context.spellValueFields = [
        {
          field: new foundry.data.fields.NumberField(), name: "scrollDC", value: state.scrollValues?.dc,
          label: _loc("DND5E.Scroll.SaveDC")
        },
        {
          field: new foundry.data.fields.NumberField(), name: "scrollBonus", value: state.scrollValues?.bonus,
          label: _loc("DND5E.BonusAttack")
        }
      ];
    }

    context.materialCards = buildMaterialCards(state);
    context.suppliedParts = breakdownCopper(state.suppliedCP);
    context.thresholdParts = breakdownCopper(state.thresholdCP);
    context.materialsMet = state.materialsMet;
    context.requirementGroups = this.#prepareRequirementGroups(state);

    context.startBlocker = startBlocker(state);

    return context;
  }

  /* -------------------------------------------- */

  /** @inheritDoc */
  async _prepareFooterContext(context, options) {
    context = await super._prepareFooterContext(context, options);
    context.buttons = [{
      type: "button", action: "startCraft", icon: "fas fa-hammer",
      label: "SIMPLE_SHOP_CRAFT_5E.CraftStart.Start", disabled: !context.state.canStart
    }];
    return context;
  }

  /* -------------------------------------------- */
  /*  Life-Cycle Handlers                         */
  /* -------------------------------------------- */

  /** @inheritDoc */
  async _onRender(context, options) {
    await super._onRender(context, options);
    if ( this.hasFrame ) this.window.title.innerText = this.title;

    applyDropArea(this.element.querySelector("[data-drop-area]"), event => this.#onDropItem(event));

    this.element.querySelectorAll(".item-tooltip").forEach(applyOptionTooltip);
  }

  /* -------------------------------------------- */

  /** @inheritDoc */
  _onChangeForm(formConfig, event) {
    super._onChangeForm(formConfig, event);
    if ( event.target.name === "workshopClaimed" ) this.#workshopClaimed = event.target.checked;
    else if ( event.target.name?.startsWith("pay.") ) {
      const key = event.target.name.slice(4);
      if ( event.target.checked ) this.#paid.add(key);
      else this.#paid.delete(key);
    }
    else if ( event.target.name === "spellUuid" ) this.#chosenSpellUuid = event.target.value || null;
    else if ( event.target.name === "scrollDC" ) this.#scrollDC = event.target.value === "" ? null : Number(event.target.value);
    else if ( event.target.name === "scrollBonus" ) this.#scrollBonus = event.target.value === "" ? null : Number(event.target.value);
    else return;
    this.render({ parts: ["content", "footer"] });
  }

  /* -------------------------------------------- */
  /*  Event Listeners and Handlers                */
  /* -------------------------------------------- */

  /**
   * Handle a drop of an owned item onto the freeform-materials drop area.
   * @param {DragEvent} event
   * @returns {Promise<void>}
   */
  async #onDropItem(event) {
    event.preventDefault();
    event.currentTarget.classList.remove("is-dragover");
    const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
    if ( data?.type !== "Item" ) return;
    const item = await Item.implementation.fromDropData(data);
    if ( !item || (item.parent !== this.actor) || !CONFIG.Item.dataModels[item.type]?.inventorySection ) {
      ui.notifications.warn("SIMPLE_SHOP_CRAFT_5E.CraftStart.MustOwnMaterial", { localize: true });
      return;
    }
    this.#freeformIds.add(item.id);
    this.render({ parts: ["content", "footer"] });
  }

  /* -------------------------------------------- */

  /**
   * Handle removing a freeform material.
   * @this {CraftStartDialog}
   * @param {Event} event         Triggering click event.
   * @param {HTMLElement} target  Button that was clicked.
   */
  static #removeMaterial(event, target) {
    this.#freeformIds.delete(target.dataset.itemId);
    this.render({ parts: ["content", "footer"] });
  }

  /* -------------------------------------------- */

  /**
   * Handle adjusting the number of runs of the recipe.
   * @this {CraftStartDialog}
   * @param {Event} event         Triggering click event.
   * @param {HTMLElement} target  Button that was clicked.
   */
  static #stepCount(event, target) {
    this.#count = Math.max(1, this.#count + Number(target.dataset.step));
    this.render({ parts: ["content", "footer"] });
  }

  /* -------------------------------------------- */

  /**
   * Handle adjusting how many units of a material candidate are contributed.
   * @this {CraftStartDialog}
   * @param {Event} event         Triggering click event.
   * @param {HTMLElement} target  Button that was clicked.
   */
  static #stepMaterialQuantity(event, target) {
    const key = `${target.dataset.index}:${target.dataset.itemId}`;
    const step = Number(target.dataset.step);
    const max = Number(target.dataset.max ?? Infinity);
    const current = Math.min(this.#materialQuantities.get(key) ?? 0, max);
    this.#materialQuantities.set(key, Math.clamp(current + step, 0, max));
    this.render({ parts: ["content", "footer"] });
  }

  /* -------------------------------------------- */

  /**
   * Handle opening the sheet of an item.
   * @this {CraftStartDialog}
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
   * Handle picking the spell for a compendium-source spell-scroll recipe, locked to its configured level.
   * @this {CraftStartDialog}
   * @returns {Promise<void>}
   */
  static async #chooseSpell() {
    if ( !this.recipe?.spellScroll ) {
      this.render({ parts: ["content", "footer"] });
      return;
    }
    const uuid = await game.dnd5e.applications.CompendiumBrowser.selectOne({
      tab: "spells",
      filters: { locked: {
        types: new Set(["spell"]),
        additional: { level: { min: this.recipe.spellScroll.level, max: this.recipe.spellScroll.level } }
      } }
    });
    if ( !uuid ) return;
    this.#chosenSpellUuid = uuid;
    this.render({ parts: ["content", "footer"] });
  }

  /* -------------------------------------------- */

  /**
   * Handle clearing the chosen compendium spell.
   * @this {CraftStartDialog}
   */
  static #removeSpell() {
    this.#chosenSpellUuid = null;
    this.render({ parts: ["content", "footer"] });
  }

  /* -------------------------------------------- */

  /**
   * Handle requesting the craft start: sends a GM-confirmation chat card.
   * @this {CraftStartDialog}
   * @returns {Promise<void>}
   */
  static async #startCraft() {
    if ( this.#requesting ) return;
    this.#requesting = true;
    try {
      const state = await this.#computeState();
      if ( !state.canStart ) return;

      const materialLines = [
        ...state.cards.flatMap(card => card.options.flatMap(o => o.candidates.filter(c => c.selected > 0)
          .map(c => ({ item: c.item, quantity: c.selected })))),
        ...state.freeformItems.map(item => ({ item, quantity: 1 }))
      ];
      await CraftMessageData.create({
        actor: state.actor, recipe: state.recipe, targetItem: state.chosenSpell ?? state.targetItem,
        materialLines, spellUuid: state.chosenSpell?.uuid ?? null, scrollValues: state.scrollValues,
        goldCP: state.goldCP, totalHours: state.totalHours,
        hoursPerUse: state.hoursPerUse, weight: state.weight, halfPrice: state.halfPrice, count: state.count
      });
      ui.notifications.info("SIMPLE_SHOP_CRAFT_5E.CraftStart.Requested", { localize: true });
      this.close();
    } finally {
      this.#requesting = false;
    }
  }

  /* -------------------------------------------- */
  /*  Helpers                                     */
  /* -------------------------------------------- */

  /**
   * Prepare the tool and skill requirements for display, grouped by how many of them are needed.
   * @param {object} state  State from `#computeState`.
   * @returns {object[]}
   */
  #prepareRequirementGroups(state) {
    const { recipe, toolStatuses, skillStatuses } = state;
    const tools = toolStatuses.map(({ key, proficient, owned, met }) => {
      const workshop = !owned && recipe.allowWorkshopOverride && this.#workshopClaimed;
      return {
        met, label: game.dnd5e.documents.Trait.keyLabel(key, { trait: "tool" }),
        notProficient: !proficient, notInInventory: !owned && !workshop, workshop: met && workshop
      };
    });
    const skills = skillStatuses.map(({ key, proficient }) => ({
      met: proficient, label: _loc(CONFIG.DND5E.skills[key]?.label ?? key), notProficient: !proficient
    }));

    const needsAll = recipe.proficiencyMode === "all";
    const groups = (recipe.proficiencyMode === "both") ? [
      { label: _loc("SIMPLE_SHOP_CRAFT_5E.Tool"), entries: tools },
      { label: _loc("DND5E.Skill"), entries: skills }
    ] : [{ label: _loc("SIMPLE_SHOP_CRAFT_5E.CraftStart.Requires"), entries: [...tools, ...skills] }];
    return groups.filter(g => g.entries.length).map(({ label, entries }) => {
      const satisfied = !needsAll && entries.some(e => e.met);
      const count = (entries.length > 1)
        ? _loc(needsAll ? "SIMPLE_SHOP_CRAFT_5E.CraftStart.AllNeeded" : "SIMPLE_SHOP_CRAFT_5E.CraftStart.OneNeeded")
        : null;
      return {
        heading: count ? `${label} (${count})` : label,
        entries: entries.map(e => ({
          ...e, dimmed: satisfied && !e.met,
          note: [
            e.workshop && _loc("SIMPLE_SHOP_CRAFT_5E.CraftStart.Workshop"),
            e.notProficient && _loc("SIMPLE_SHOP_CRAFT_5E.CraftStart.NotProficient"),
            e.notInInventory && _loc("SIMPLE_SHOP_CRAFT_5E.CraftStart.NotInInventory")
          ].filter(Boolean).join(" · ")
        })),
        atLeastOne: !needsAll && !satisfied && (entries.length > 1)
      };
    });
  }

  /* -------------------------------------------- */

  /**
   * Compute the current selection state, shared by rendering and starting the craft.
   * @returns {Promise<object>}
   */
  async #computeState() {
    const recipe = this.recipe;
    const actor = this.actor;

    const [targetResolved] = await ShopItemEntry.resolveMany([recipe.targetItem]);
    const targetItem = targetResolved.item;
    const count = (targetItem?.type === "container") ? 1 : this.#count;
    const units = count * recipe.targetQuantity;
    const craftCost = await recipeCraftCost(recipe, targetItem);
    let weight = null;
    let halfPrice = null;
    if ( !recipe.spellScroll && targetItem ) {
      const fullTargetItem = targetItem.uuid ? await fromUuid(targetItem.uuid) : targetItem;
      if ( fullTargetItem ) {
        weight = { ...fullTargetItem.system.weight, value: fullTargetItem.system.weight.value * units };
        halfPrice = {
          value: (fullTargetItem.system.price.value * units) / (resolveBundleSize(fullTargetItem) * 2),
          denomination: fullTargetItem.system.price.denomination
        };
      }
    }

    let spellOptions = null;
    let chosenSpell = null;
    let scrollValues = null;
    if ( recipe.spellScroll ) {
      if ( recipe.spellScroll.spellSource === "compendium" ) {
        chosenSpell = this.#chosenSpellUuid ? await fromUuid(this.#chosenSpellUuid) : null;
      } else {
        spellOptions = actor ? actor.items.filter(i => (i.type === "spell")
          && (i.system.level === recipe.spellScroll.level)
          && ((recipe.spellScroll.spellSource !== "prepared")
            || !CONFIG.DND5E.spellcasting[i.system.method]?.prepares || i.system.prepared || !i.system.level)) : [];
        chosenSpell = spellOptions.find(i => i.uuid === this.#chosenSpellUuid) ?? spellOptions[0] ?? null;
        this.#chosenSpellUuid = chosenSpell?.uuid ?? null;
      }
      const fallback = CONFIG.DND5E.spellScrollValues[recipe.spellScroll.level] ?? {};
      scrollValues = {
        dc: this.#scrollDC ?? (actor ? actor.system.attributes.spell.dc : fallback.dc),
        bonus: this.#scrollBonus ?? (actor ? actor.system.attributes.spell.attack : fallback.bonus)
      };
    }

    const freeformItems = actor
      ? Array.from(this.#freeformIds).map(id => actor.items.get(id)).filter(Boolean)
      : [];
    const thresholdCP = recipe.craftThreshold(craftCost, targetItem) * count;
    const stock = recipe.allocateStock(
      await recipe.checkStock(actor, freeformItems),
      { count, quantities: this.#materialQuantities, paid: this.#paid }
    );
    const {
      cards, suppliedCP, shortfallCP, materialsMet, cardsMet, goldCP, goldInsufficient
    } = recipe.checkGold(actor, stock, { count, thresholdCP, paid: this.#paid });

    const { toolStatuses, skillStatuses, eligible } = recipe.checkProficiency(
      actor, { workshopClaimed: this.#workshopClaimed }
    );

    const spellChosen = !recipe.spellScroll || !!chosenSpell;
    const unlocked = game.user.isGM || recipe.canCraft(actor);
    const canStart = !!actor && unlocked && !!targetItem && spellChosen && eligible && cardsMet
      && materialsMet && !goldInsufficient;

    const totalHours = resolveTotalHours(recipe, craftCost, targetItem);
    const hoursPerUse = Math.min(maxHoursPerWorkday(), totalHours);

    return {
      recipe, actor, targetItem, cards, freeformItems,
      suppliedCP, thresholdCP, shortfallCP, materialsMet, goldCP,
      payValue: this.#paid.has("value"),
      toolStatuses, skillStatuses, canStart, unlocked, totalHours,
      hoursPerUse, weight, halfPrice, count, cardsMet, eligible, spellChosen, spellOptions, chosenSpell,
      scrollValues
    };
  }
}

/* -------------------------------------------- */

/**
 * Build the cards of the materials list, one per material, followed by the gold card and the freeform items.
 * @param {object} state  Computed dialog state.
 * @returns {object[]}
 */
function buildMaterialCards(state) {
  const { ignoreCraftValue } = state.recipe;
  const cards = state.cards.map(card => {
    const group = card.options.length > 1;
    const lanes = card.options.map(line => {
      const { name, subtitle, tile, rows, rule } = buildMaterialOption(line, card, { ignoreCraftValue });
      const stacks = rows.filter((row, i) => (i < VISIBLE_STACKS) || (row.selected > 0) || row.payField);
      const label = (!group || rule) ? { name, subtitle } : null;
      return {
        key: `${card.index}-${line.optionIndex}`, tile, label, stacks,
        moreStacks: rows.filter(row => !stacks.includes(row)),
        note: (!rows.length && !label) ? _loc("SIMPLE_SHOP_CRAFT_5E.CraftStart.MaterialMissing") : null
      };
    });
    const lead = card.options.find(o => o.met)
      ?? card.options.filter(o => !o.option.currency).reduce((a, b) => (b.suppliedUnits > a.suppliedUnits) ? b : a);
    const label = lead.option.currency ? null : `${lead.suppliedUnits}/${lead.quantity}`;
    return {
      lanes, inventory: lanes.some(l => l.stacks.length || l.note),
      progress: (label || card.slotMet) ? { label, met: card.slotMet } : null
    };
  });
  if ( state.cardsMet && (state.shortfallCP > 0) ) {
    const name = _loc("DND5E.CurrencyGP");
    cards.push({
      virtual: true,
      lanes: [{
        key: "value", label: { name, subtitle: _loc("SIMPLE_SHOP_CRAFT_5E.CraftStart.GoldCoversValue") },
        tile: { img: RecipeMaterial.CURRENCY_ICON, name, price: breakdownCopper(state.shortfallCP) },
        payField: { name: "pay.value", checked: state.payValue }
      }]
    });
  }
  for ( const item of state.freeformItems ) {
    cards.push({
      lanes: [{
        key: item.id, label: { name: item.name }, tile: { img: item.img, name: item.name, uuid: item.uuid },
        removable: true, itemId: item.id
      }]
    });
  }
  return cards;
}

/* -------------------------------------------- */

/**
 * Build the tile and the owned stacks of an option of a material.
 * @param {RecipeMaterialLine} line           Option from the computed dialog state.
 * @param {RecipeMaterialCard} card           Material the option belongs to.
 * @param {object} options
 * @param {boolean} options.ignoreCraftValue  Whether the recipe has no material value.
 * @returns {{ name: string, subtitle: string|null, tile: object, rows: object[], rule: boolean }}
 */
function buildMaterialOption(line, card, { ignoreCraftValue }) {
  const { index, options } = card;
  const { option, item } = line;
  const { img, name, tooltipOverrides, richTooltip } = describeOption(option, item, { ignoreCraftValue });
  const group = options.length > 1;
  const tile = { img, name, uuid: item?.uuid ?? null, tooltipOverrides, richTooltip };
  if ( option.currency ) {
    const price = breakdownCopper(line.costCP);
    return {
      name, tile: { ...tile, price }, rule: false,
      subtitle: group ? null : _loc("SIMPLE_SHOP_CRAFT_5E.GoldPaid"),
      rows: group ? [{ img, name, richTooltip, price, payField: { name: `pay.${index}`, checked: line.paid } }] : []
    };
  }
  const criteria = option.criteria?.type ? option.criteria : null;
  const candidates = line.candidates.map(({ item: stack, ...c }) => ({
    ...c, id: stack.id, name: stack.name, img: stack.img, uuid: stack.uuid, price: breakdownCopper(c.valueCP),
    index: `${index}:${line.optionIndex}`
  }));
  const availableUnits = candidates.reduce((sum, c) => sum + c.available, 0);
  let subtitle = null;
  if ( criteria ) {
    const rarities = Array.from(criteria.rarities, rarityLabel).join(", ");
    subtitle = candidates.length
      ? (rarities || _loc("SIMPLE_SHOP_CRAFT_5E.MaterialRule"))
      : [rarities, _loc("SIMPLE_SHOP_CRAFT_5E.CraftStart.MaterialMissing")].filterJoin(" · ");
  } else if ( availableUnits < line.quantity ) {
    subtitle = availableUnits > 0
      ? _loc("SIMPLE_SHOP_CRAFT_5E.CraftStart.MaterialInsufficient", { owned: availableUnits, required: line.quantity })
      : _loc("SIMPLE_SHOP_CRAFT_5E.CraftStart.MaterialMissing");
  }
  return {
    name, subtitle, rows: candidates, rule: !!criteria,
    tile: {
      ...tile, quantity: line.quantity, dim: group && !candidates.length,
      price: (!ignoreCraftValue && (option.value.value != null)) ? [option.value] : null
    }
  };
}

/* -------------------------------------------- */

/**
 * Describe why a craft can't be started yet, in the order of the conditions of `canStart`.
 * @param {object} state  Computed dialog state.
 * @returns {string|null}
 */
function startBlocker(state) {
  if ( !state.actor || !state.unlocked || !state.targetItem || state.canStart ) return null;
  if ( !state.eligible ) return _loc("SIMPLE_SHOP_CRAFT_5E.CraftStart.RequirementsMissing");
  if ( !state.spellChosen ) return _loc("SIMPLE_SHOP_CRAFT_5E.CraftStart.SpellMissing");
  if ( !state.cardsMet ) return _loc("SIMPLE_SHOP_CRAFT_5E.CraftStart.RequiredMissing");
  if ( !state.materialsMet ) return _loc("SIMPLE_SHOP_CRAFT_5E.CraftStart.ValueMissing");
  return _loc("SIMPLE_SHOP_CRAFT_5E.ShopCart.InsufficientFunds");
}

