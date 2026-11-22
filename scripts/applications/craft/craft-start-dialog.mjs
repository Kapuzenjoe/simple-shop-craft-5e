import { CraftMessageData } from "../../data/craft-message.mjs";
import { Recipe, RecipeMaterial } from "../../data/recipe-data.mjs";
import { ShopItemEntry } from "../../data/shop-data.mjs";
import {
  applyDropArea, applyLoadingTooltip, breakdownCopper, canAffordCP, formatDuration, matchIdentifier,
  maxHoursPerWorkday, openItemSheet, recipeCraftCost, resolveBundleSize, resolveBundleSizes, resolveEntries,
  resolveMaterialPrice, resolveTotalHours, resolveUnitPrice, subtypeOptions, toCopper
} from "../../utils.mjs";

const { Dialog5e } = game.dnd5e.applications.api;

/**
 * Number of stacks of a material line shown before the rest is collapsed.
 * @type {number}
 */
const VISIBLE_STACKS = 4;

/**
 * Icons of the requirement groups of a recipe.
 * @enum {string}
 */
const REQUIREMENT_ICONS = {
  tool: "fa-solid fa-hammer",
  skill: "fa-solid fa-briefcase"
};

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
   * Gold payments chosen by the player: `"required"` to replace missing required materials, `"value"` to fill the
   * missing material value, or the index of a currency supplement to pay it.
   * @type {Set<string>}
   */
  #paid = new Set();

  /* -------------------------------------------- */

  /**
   * Selected quantity per material candidate, keyed by `{index}:{itemId}`.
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
    context.duration = formatDuration(state.totalHours);
    context.workshop = (state.recipe.allowWorkshopOverride && state.toolStatuses.length)
      ? { checked: this.#workshopClaimed } : null;
    context.noActor = !state.actor;
    context.locked = !state.unlocked;

    context.count = (state.targetItem?.type === "container") ? null : state.count;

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

    context.materialSections = buildMaterialSections(state);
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

    this.element.querySelectorAll(".item-tooltip[data-uuid]").forEach(applyLoadingTooltip);
  }

  /* -------------------------------------------- */

  /** @inheritDoc */
  _onChangeForm(formConfig, event) {
    super._onChangeForm(formConfig, event);
    if ( event.target.name === "count" ) this.#count = Math.max(1, Math.floor(Number(event.target.value)) || 1);
    else if ( event.target.name === "workshopClaimed" ) this.#workshopClaimed = event.target.checked;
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
    if ( !item || (item.parent !== this.actor) ) {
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
   * Handle opening a material's or criteria candidate's item sheet.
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
    const state = await this.#computeState();
    if ( !state.canStart ) return;

    const materialLines = [
      ...state.fixedLines.flatMap(l => l.candidates.filter(c => c.selected > 0)
        .map(c => ({ item: state.actor.items.get(c.id), quantity: c.selected }))),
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
      { label: _loc("SIMPLE_SHOP_CRAFT_5E.Tool"), icons: [REQUIREMENT_ICONS.tool], entries: tools },
      { label: _loc("DND5E.Skill"), icons: [REQUIREMENT_ICONS.skill], entries: skills }
    ] : [{
      label: null, entries: [...tools, ...skills],
      icons: [tools.length && REQUIREMENT_ICONS.tool, skills.length && REQUIREMENT_ICONS.skill].filter(Boolean)
    }];
    return groups.filter(g => g.entries.length).map(({ label, icons, entries }) => {
      const satisfied = !needsAll && entries.some(e => e.met);
      const count = (entries.length > 1)
        ? _loc(needsAll ? "SIMPLE_SHOP_CRAFT_5E.CraftStart.AllNeeded" : "SIMPLE_SHOP_CRAFT_5E.CraftStart.OneNeeded")
        : null;
      return {
        icons, separator: needsAll ? "+" : "/",
        heading: label ? (count ? `${label} (${count})` : label) : count?.capitalize(),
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
   * Compute the current selection state: resolved target/materials, running value vs. threshold, gold
   * payments, and tool eligibility. Shared between rendering and the actual start action.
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

    const materialsResolved = await resolveEntries(recipe.materials);
    const freeformItems = actor
      ? Array.from(this.#freeformIds).map(id => actor.items.get(id)).filter(Boolean)
      : [];
    const rawCandidates = materialsResolved.map(({ entry, item }) => {
      if ( !actor ) return [];
      if ( entry.criteria?.type ) {
        return actor.items.filter(i => {
          if ( i.type !== entry.criteria.type ) return false;
          if ( entry.criteria.subtype && (i.system.type?.value !== entry.criteria.subtype) ) return false;
          return true;
        });
      }
      const identifier = matchIdentifier(entry, item);
      return identifier
        ? actor.items.filter(i => (i.system.identifier === identifier) && (!item || (i.type === item.type)))
        : [];
    });
    const bundleSizes = await resolveBundleSizes([...rawCandidates.flat(), ...freeformItems]);
    const allocated = new Map(freeformItems.map(item => [item.id, 1]));

    const fixedLines = materialsResolved.map(({ entry, item }, index) => {
      if ( entry.currency ) return null;
      const isRule = !!entry.criteria?.type;
      const needed = entry.quantity * count;
      const limit = isRule ? Infinity : needed;
      const minValueCP = (entry.value?.value != null) ? toCopper(entry.value.value, entry.value.denomination) : null;
      let suppliedUnits = 0;
      const candidates = rawCandidates[index]
        .filter(i => !isRule || (materialValueCP(i, bundleSizes.get(i.id)) >= (minValueCP ?? 0)))
        .map(i => {
          const valueCP = materialValueCP(i, bundleSizes.get(i.id));
          const available = Math.max(0, i.system.quantity - (allocated.get(i.id) ?? 0));
          const max = Math.min(available, limit - suppliedUnits);
          const requested = this.#materialQuantities.get(`${index}:${i.id}`) ?? 0;
          const selected = Math.min(requested, max);
          suppliedUnits += selected;
          allocated.set(i.id, (allocated.get(i.id) ?? 0) + selected);
          return {
            id: i.id, name: i.name, img: i.img, uuid: i.uuid, available, max, selected, valueCP,
            price: breakdownCopper(valueCP)
          };
        });
      const suppliedLineCP = (minValueCP != null)
        ? Math.min(suppliedUnits, needed) * minValueCP
        : candidates.reduce((sum, c) => sum + (c.selected * c.valueCP), 0);
      const unitPrice = resolveMaterialPrice(entry, item);
      const unitCP = unitPrice ? toCopper(unitPrice.value, unitPrice.denomination) : 0;
      const missingUnits = Math.max(0, needed - suppliedUnits);
      const replaceable = entry.required && recipe.allowGold && (unitCP > 0) && (missingUnits > 0);
      const replacedCP = (replaceable && this.#paid.has("required")) ? missingUnits * unitCP : 0;
      const subtypeLabel = entry.criteria?.subtype
        ? subtypeOptions([entry.criteria.type]).find(o => o.value === entry.criteria.subtype)?.label
        : null;
      const name = isRule
        ? (subtypeLabel ?? _loc(`TYPES.Item.${entry.criteria.type}Pl`))
        : (item?.name || entry.identifier || entry.uuid);
      return {
        name, img: item?.img, uuid: item?.uuid ?? null, criteria: isRule ? entry.criteria : null, candidates, index,
        required: entry.required, quantity: needed, suppliedUnits,
        availableUnits: candidates.reduce((sum, c) => sum + c.available, 0), suppliedLineCP,
        slotMet: suppliedUnits >= needed, unitCP, replaceable, replacedCP,
        priceOverride: (entry.value?.value != null) ? entry.value : null
      };
    }).filter(Boolean);
    const currencyLines = materialsResolved.flatMap(({ entry }, index) => {
      if ( !entry.currency ) return [];
      const costCP = toCopper(entry.value.value ?? 0, entry.value.denomination) * count;
      return [{
        currency: true, index, required: entry.required, costCP, price: breakdownCopper(costCP),
        paid: entry.required || this.#paid.has(String(index))
      }];
    });
    const currencyCP = currencyLines.filter(l => l.paid).reduce((sum, l) => sum + l.costCP, 0);
    const replacedCP = fixedLines.reduce((sum, l) => sum + l.replacedCP, 0);
    const replaceableCP = fixedLines.reduce((sum, l) => {
      return sum + (l.replaceable ? (l.quantity - l.suppliedUnits) * l.unitCP : 0);
    }, 0);
    const baseCP = fixedLines.reduce((sum, l) => sum + l.suppliedLineCP, 0)
      + freeformItems.reduce((sum, item) => sum + materialValueCP(item, bundleSizes.get(item.id)), 0)
      + replacedCP + currencyCP;
    const thresholdCP = recipe.craftThreshold(craftCost, targetItem) * count;
    const listedCP = fixedLines.reduce((sum, l) => sum + (l.unitCP * l.quantity), 0)
      + currencyLines.reduce((sum, l) => sum + l.costCP, 0);
    const shortfallCP = recipe.ignoreCraftValue ? 0 : Math.max(0, thresholdCP - baseCP);
    const goldValueOffered = (shortfallCP > 0) && (thresholdCP > listedCP);
    const dynamicCP = (goldValueOffered && this.#paid.has("value")) ? shortfallCP : 0;
    const suppliedCP = baseCP + dynamicCP;
    const materialsMet = recipe.ignoreCraftValue || (suppliedCP >= thresholdCP);
    const requiredMet = fixedLines.every(l => !l.required || l.slotMet || (l.replacedCP > 0));

    const goldCP = replacedCP + currencyCP + dynamicCP;
    const goldInsufficient = !!actor && (goldCP > 0) && !canAffordCP(actor, goldCP);

    const { toolStatuses, skillStatuses, eligible } = recipe.checkProficiency(
      actor, { workshopClaimed: this.#workshopClaimed }
    );

    const spellChosen = !recipe.spellScroll || !!chosenSpell;
    const unlocked = game.user.isGM || recipe.canCraft(actor);
    const canStart = !!actor && unlocked && !!targetItem && spellChosen && eligible && requiredMet
      && materialsMet && !goldInsufficient;

    const totalHours = resolveTotalHours(recipe, craftCost, targetItem);
    const hoursPerUse = Math.min(maxHoursPerWorkday(), totalHours);

    return {
      recipe, actor, targetItem, craftCost, fixedLines, currencyLines, freeformItems,
      suppliedCP, thresholdCP, shortfallCP, materialsMet, goldCP, goldInsufficient,
      replaceableCP, goldValueOffered, payRequired: this.#paid.has("required"), payValue: this.#paid.has("value"),
      toolStatuses, skillStatuses, canStart, unlocked, totalHours,
      hoursPerUse, weight, halfPrice, count, requiredMet, eligible, spellChosen, spellOptions, chosenSpell,
      scrollValues
    };
  }
}

/* -------------------------------------------- */

/**
 * Build the cards of the crafting-materials list, grouped into required materials and supplements: one card per
 * material line with its stacks nested, the gold cards, and freeform items.
 * @param {object} state  Computed dialog state.
 * @returns {{ label: string, cards: object[], dropArea: boolean }[]}
 */
function buildMaterialSections(state) {
  const lines = [...state.fixedLines, ...state.currencyLines].sort((a, b) => a.index - b.index);
  const required = lines.filter(l => l.required).map(buildMaterialCard);
  const supplements = lines.filter(l => !l.required).map(buildMaterialCard);
  if ( state.replaceableCP ) {
    required.push({
      virtual: true, img: RecipeMaterial.CURRENCY_ICON, name: _loc("DND5E.CurrencyGP"),
      price: breakdownCopper(state.replaceableCP),
      subtitle: _loc("SIMPLE_SHOP_CRAFT_5E.CraftStart.GoldReplacesRequired"),
      payField: { name: "pay.required", checked: state.payRequired }
    });
  }
  if ( state.goldValueOffered ) {
    supplements.push({
      virtual: true, img: RecipeMaterial.CURRENCY_ICON, name: _loc("DND5E.CurrencyGP"),
      price: breakdownCopper(state.shortfallCP),
      subtitle: _loc("SIMPLE_SHOP_CRAFT_5E.CraftStart.GoldCoversValue"),
      payField: { name: "pay.value", checked: state.payValue }
    });
  }
  for ( const item of state.freeformItems ) {
    supplements.push({ img: item.img, name: item.name, uuid: item.uuid, removable: true, itemId: item.id });
  }
  return [
    { label: "SIMPLE_SHOP_CRAFT_5E.CraftStart.Required", cards: required },
    {
      label: "SIMPLE_SHOP_CRAFT_5E.CraftStart.Supplements", cards: supplements,
      dropArea: state.recipe.allowFreeformMaterials
    }
  ].filter(section => section.cards.length || section.dropArea);
}

/* -------------------------------------------- */

/**
 * Build the card of a material line. Lines with a single stack get their stepper on the card, lines with more
 * keep the selected stacks and the first few visible and collapse the rest.
 * @param {object} line  Fixed or currency line from the computed dialog state.
 * @returns {object}
 */
function buildMaterialCard(line) {
  if ( line.currency ) {
    return {
      index: line.index, img: RecipeMaterial.CURRENCY_ICON, name: _loc("DND5E.Currency"), price: line.price,
      subtitle: line.required ? _loc("SIMPLE_SHOP_CRAFT_5E.GoldPaid") : null,
      payField: line.required ? null : { name: `pay.${line.index}`, checked: line.paid }
    };
  }
  let subtitle = null;
  if ( line.replacedCP > 0 ) subtitle = _loc("SIMPLE_SHOP_CRAFT_5E.CraftStart.ReplacedByGold");
  else if ( line.criteria ) {
    subtitle = _loc(line.candidates.length
      ? "SIMPLE_SHOP_CRAFT_5E.MaterialRule" : "SIMPLE_SHOP_CRAFT_5E.CraftStart.MaterialMissing");
  } else if ( line.availableUnits < line.quantity ) {
    subtitle = line.availableUnits > 0
      ? _loc("SIMPLE_SHOP_CRAFT_5E.CraftStart.MaterialInsufficient", { owned: line.availableUnits, required: line.quantity })
      : _loc("SIMPLE_SHOP_CRAFT_5E.CraftStart.MaterialMissing");
  }
  const many = line.candidates.length > 1;
  const stacks = many ? line.candidates.filter((c, i) => (i < VISIBLE_STACKS) || (c.selected > 0)) : [];
  return {
    index: line.index, img: line.criteria ? "systems/dnd5e/icons/svg/item-choice.svg" : line.img,
    name: line.name, uuid: line.uuid, price: line.priceOverride ? [line.priceOverride] : null, subtitle,
    quantityLabel: `${line.suppliedUnits}/${line.quantity}`,
    stepper: (line.candidates.length === 1) ? line.candidates[0] : null,
    stacks, moreStacks: many ? line.candidates.filter(c => !stacks.includes(c)) : []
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
  if ( !state.requiredMet ) return _loc("SIMPLE_SHOP_CRAFT_5E.CraftStart.RequiredMissing");
  if ( !state.materialsMet ) return _loc("SIMPLE_SHOP_CRAFT_5E.CraftStart.ValueMissing");
  return _loc("SIMPLE_SHOP_CRAFT_5E.ShopCart.InsufficientFunds");
}

/* -------------------------------------------- */

/**
 * Resolve an owned item's contributed value in copper, per unit — via its own price or the rarity-based
 * fallback, divided by its bundle size (e.g. a stack of 20 arrows priced as a whole).
 * @param {Item5e} item
 * @param {number} [bundleSize]  Size of the bundle of the item, from `resolveBundleSizes`.
 * @returns {number}
 */
function materialValueCP(item, bundleSize) {
  const price = resolveUnitPrice(item, { bundleSize });
  return price ? toCopper(price.value, price.denomination) : 0;
}
