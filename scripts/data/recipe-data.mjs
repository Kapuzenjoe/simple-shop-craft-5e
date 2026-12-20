import { CRAFTING_TOOLS, PROFICIENCY_MODES, SETTING_KEYS, SPELL_SCROLL_SOURCES, UNLOCK_MODES } from "../config.mjs";
import {
  bulkFromUuid, canAffordCP, getCraftingTools, getStarterUuids, itemRarity, itemRef, matchIdentifier,
  resolveBundleSize, resolveBundleSizes, resolveEntries, resolveUnitPrice, toCopper
} from "../utils.mjs";
import { EnchantedItemBlueprint } from "./enchanted-item-blueprint.mjs";
import SettingCollectionMixin from "./setting-collection-mixin.mjs";

const {
  ArrayField, BooleanField, DocumentIdField, DocumentUUIDField, EmbeddedDataField, FilePathField, NumberField,
  ObjectField, SchemaField, SetField, StringField
} = foundry.data.fields;

/**
 * @import {
 *   RecipeCraftCheck, RecipeData, RecipeMaterialData, RecipeMaterialResult, RecipeProficiencyResult
 * } from "../_types.mjs";
 */

/**
 * A data model that represents a single material of a recipe: its options, of which one has to be supplied.
 * @extends {foundry.abstract.DataModel<RecipeMaterialData>}
 * @mixes RecipeMaterialData
 */
export class RecipeMaterial extends foundry.abstract.DataModel {

  /**
   * Icon used for currency options.
   * @type {string}
   */
  static CURRENCY_ICON = "icons/commodities/currency/coins-plain-stack-gold.webp";

  /* -------------------------------------------- */

  /** @override */
  static defineSchema() {
    return {
      options: new ArrayField(new SchemaField({
        ...itemRefSchema(),
        identifierOverride: new StringField({ blank: true }),
        img: new FilePathField({ categories: ["IMAGE"], blank: true }),
        criteria: new SchemaField({
          type: new StringField({ blank: true }),
          subtype: new StringField({ blank: true }),
          rarities: new SetField(new StringField())
        }, { nullable: true, initial: null }),
        currency: new BooleanField({ initial: false }),
        quantity: new NumberField({ initial: 1, integer: true, min: 1 }),
        value: new SchemaField({
          value: new NumberField({ initial: null, nullable: true, min: 0 }),
          denomination: new StringField({ initial: () => CONFIG.DND5E.defaultCurrency })
        })
      }))
    };
  }

  /* -------------------------------------------- */

  /** @inheritDoc */
  static migrateData(source) {
    source = super.migrateData(source);
    RecipeMaterial.#migrateOptions(source);
    return source;
  }

  /* -------------------------------------------- */

  /**
   * Migrate a material that is a single item or rule to its only option.
   * @param {object} source  The candidate source data from which the model will be constructed.
   */
  static #migrateOptions(source) {
    if ( ("options" in source) || !["identifier", "uuid", "criteria"].some(key => key in source) ) return;
    const { identifier, uuid, identifierOverride, criteria, currency, quantity, value } = source;
    source.options = [{ identifier, uuid, identifierOverride, criteria, currency, quantity, value }];
  }

  /* -------------------------------------------- */

  /**
   * Find the items of an actor that can supply an option of this material.
   * @param {Actor5e} actor
   * @param {object} option            An option of this material.
   * @param {Item5e|object|null} item  The item the option resolves to.
   * @returns {Item5e[]}
   */
  findItems(actor, option, item) {
    const { type, subtype, rarities } = option.criteria ?? {};
    if ( type ) return (actor.itemTypes[type] ?? []).filter(i => (!subtype || (i.system.type?.value === subtype))
      && (!rarities.size || rarities.has(itemRarity(i))));
    const identifier = matchIdentifier(option, item);
    return identifier ? Array.from(actor.identifiedItems.get(identifier, { type: item?.type }) ?? []) : [];
  }
}

/* -------------------------------------------- */

/**
 * A data model that represents a craft recipe.
 * @extends {foundry.abstract.DataModel<RecipeData>}
 * @mixes RecipeData
 */
export class Recipe extends SettingCollectionMixin(foundry.abstract.DataModel, SETTING_KEYS.RECIPES) {

  /**
   * Default icon used for recipes without a custom image.
   * @type {string}
   */
  static DEFAULT_ICON = "icons/svg/book.svg";

  /* -------------------------------------------- */

  /** @override */
  static LOCALIZATION_PREFIXES = ["SIMPLE_SHOP_CRAFT_5E.RECIPE"];

  /* -------------------------------------------- */

  /**
   * Localization keys of the reasons a craft can't be started, in the order they are checked.
   * @type {Record<string, string>}
   */
  static BLOCKER_LABELS = {
    eligible: "SIMPLE_SHOP_CRAFT_5E.CraftStart.RequirementsMissing",
    required: "SIMPLE_SHOP_CRAFT_5E.CraftStart.RequiredMissing",
    value: "SIMPLE_SHOP_CRAFT_5E.CraftStart.ValueMissing",
    funds: "SIMPLE_SHOP_CRAFT_5E.ShopCart.InsufficientFunds"
  };

  /* -------------------------------------------- */

  /** @override */
  static defineSchema() {
    return {
      _id: new DocumentIdField({ initial: () => foundry.utils.randomID() }),
      name: new StringField({ blank: true }),
      img: new FilePathField({ categories: ["IMAGE"], initial: () => Recipe.DEFAULT_ICON }),
      targetItem: new SchemaField({
        ...itemRefSchema(),
        generated: new EmbeddedDataField(EnchantedItemBlueprint, { nullable: true, initial: null })
      }),
      targetQuantity: new NumberField({ initial: 1, integer: true, min: 1 }),
      materials: new ArrayField(new EmbeddedDataField(RecipeMaterial)),
      allowFreeformMaterials: new BooleanField({ initial: false }),
      ignoreCraftValue: new BooleanField({ initial: false }),
      unlockedFor: new SetField(new DocumentUUIDField({ type: "Actor" })),
      unlockMode: new StringField({ initial: "individual", choices: Object.keys(UNLOCK_MODES), required: true }),
      materialPrice: new ObjectField({ initial: {} }),
      toolProficiencies: new SetField(new StringField()),
      skillProficiencies: new SetField(new StringField()),
      proficiencyMode: new StringField({
        initial: "both", choices: Object.keys(PROFICIENCY_MODES), required: true
      }),
      allowWorkshopOverride: new BooleanField({ initial: false }),
      durationOverride: new SchemaField({
        value: new NumberField({ initial: null, nullable: true, integer: true, min: 0 }),
        units: new StringField({ initial: "day", choices: ["minute", "hour", "day"] })
      }),
      spellScroll: new SchemaField({
        level: new NumberField({ initial: 0, integer: true, min: 0, max: 9, required: true }),
        spellSource: new StringField({
          initial: "prepared", choices: Object.keys(SPELL_SCROLL_SOURCES), required: true
        })
      }, { nullable: true, initial: null })
    };
  }

  /* -------------------------------------------- */
  /*  Default Recipes                             */
  /* -------------------------------------------- */

  /**
   * Create a recipe for each item a tool can craft that no recipe targets yet.
   * @param {string} tool  Key of the tool in `CONFIG.DND5E.tools`.
   * @returns {Promise<string[]>}  Names of the items targeted by the new recipes.
   */
  static async createDefaults(tool) {
    const byIdentifier = await getStarterUuids(true);
    const uuids = CRAFTING_TOOLS[tool].map(identifier => byIdentifier.get(identifier)).filter(_ => _);
    const documents = await bulkFromUuid(uuids);
    const items = uuids.map(uuid => documents.get(uuid)).filter(_ => _);
    const created = [];
    await this.updateAll(entries => {
      const targeted = new Set(entries.flatMap(({ targetItem }) => [targetItem.uuid, targetItem.identifier]));
      for ( const item of items ) {
        if ( targeted.has(item.uuid) || targeted.has(item.system.identifier) ) continue;
        entries.push({
          targetItem: itemRef(item), targetQuantity: resolveBundleSize(item), img: item.img,
          toolProficiencies: getCraftingTools(item), unlockMode: "toolProficiency", allowFreeformMaterials: true
        });
        created.push(item.name);
      }
      return entries;
    });
    return created;
  }

  /* -------------------------------------------- */
  /*  Data Migration                              */
  /* -------------------------------------------- */

  /** @inheritDoc */
  static _migrateData(source) {
    super._migrateData(source);
    Recipe.#migrateUnlockMode(source);
    return source;
  }

  /* -------------------------------------------- */

  /**
   * Migrate the `openToAll` boolean to the three-way `unlockMode`.
   * @param {object} source  The candidate source data from which the model will be constructed.
   */
  static #migrateUnlockMode(source) {
    if ( !("openToAll" in source) ) return;
    source.unlockMode = source.openToAll ? "all" : "individual";
    delete source.openToAll;
  }

  /* -------------------------------------------- */

  /**
   * This recipe's display name: its own name if set, otherwise the target item's name — with the spell
   * level appended for a spell-scroll recipe, or a placeholder if nothing resolves.
   * @param {Item5e|null} targetItem  The resolved target item, if any.
   * @returns {string}
   */
  displayName(targetItem) {
    const itemName = this.spellScroll
      ? `${_loc("SIMPLE_SHOP_CRAFT_5E.RecipeEditor.SpellScroll")}, ${_loc(CONFIG.DND5E.spellLevels[this.spellScroll.level])}`
      : targetItem?.name;
    const placeholder = this.isTargetMissing(targetItem)
      ? "SIMPLE_SHOP_CRAFT_5E.ItemNotFound" : "SIMPLE_SHOP_CRAFT_5E.NewRecipePlaceholder";
    return this.name || itemName || _loc(placeholder);
  }

  /* -------------------------------------------- */

  /**
   * Whether this recipe names a target item that could not be resolved.
   * @param {Item5e|null} targetItem  The resolved target item, if any.
   * @returns {boolean}
   */
  isTargetMissing(targetItem) {
    return !targetItem && !!(this.targetItem.uuid || this.targetItem.identifier || this.targetItem.generated);
  }

  /* -------------------------------------------- */

  /**
   * Determine whether the given actor may start this craft.
   * @param {Actor5e|null} actor  Actor attempting to craft.
   * @returns {boolean}
   */
  canCraft(actor) {
    if ( this.unlockMode === "all" ) return true;
    if ( !actor ) return false;
    if ( this.unlockedFor.has(actor.uuid) ) return true;
    if ( this.unlockMode === "toolProficiency" ) {
      return Array.from(this.toolProficiencies).some(key => (actor.system.tools?.[key]?.value ?? 0) > 0);
    }
    return false;
  }

  /* -------------------------------------------- */

  /**
   * Evaluate an actor's tool and skill proficiencies against this recipe's requirements, according to its
   * proficiency mode.
   * @param {Actor5e|null} actor
   * @param {object} [options]
   * @param {boolean} [options.workshopClaimed=false]  Whether workshop access counts in place of owning the tool,
   *                                                   if the recipe allows it.
   * @returns {RecipeProficiencyResult}
   */
  checkProficiency(actor, { workshopClaimed=false }={}) {
    const toolKeys = Array.from(this.toolProficiencies);
    const skillKeys = Array.from(this.skillProficiencies);
    const mode = this.proficiencyMode;

    const toolStatuses = toolKeys.map(key => {
      const keyProficient = !!actor && ((actor.system.tools[key]?.value ?? 0) > 0);
      const owned = !!actor?.items.some(i => (i.type === "tool") && (i.system.type?.baseItem === key));
      return {
        key, proficient: keyProficient, owned,
        met: keyProficient && (owned || (this.allowWorkshopOverride && workshopClaimed))
      };
    });
    const skillStatuses = skillKeys.map(key => ({
      key, proficient: !!actor && ((actor.system.skills[key]?.value ?? 0) > 0)
    }));

    const toolEligible = !toolKeys.length || toolStatuses.some(t => t.met);
    const skillEligible = !skillKeys.length || skillStatuses.some(s => s.proficient);

    let eligible = toolEligible && skillEligible;
    if ( mode === "all" ) {
      eligible = toolStatuses.every(t => t.met) && skillStatuses.every(s => s.proficient);
    } else if ( mode === "either" ) {
      eligible = (!toolKeys.length && !skillKeys.length)
        || toolStatuses.some(t => t.met) || skillStatuses.some(s => s.proficient);
    }

    return { toolStatuses, skillStatuses, eligible };
  }

  /* -------------------------------------------- */

  /**
   * Find what an actor owns of the options of this recipe's materials, with the crafting value of one unit of each
   * item. Options that name nothing, such as a rule without an item type, are left out.
   * @param {Actor5e|null} actor
   * @param {Item5e[]} [freeformItems]  Further owned items offered as materials.
   * @returns {Promise<{ lines: object[], freeform: object[] }>}  Per option the owned `stacks`, which for a rule
   *   are the items worth at least its value.
   */
  async checkStock(actor, freeformItems=[]) {
    const lines = this.materials.flatMap((entry, index) => entry.options
      .map((option, optionIndex) => ({ entry, index, option, optionIndex }))
      .filter(({ option }) => option.currency || option.uuid || option.identifier || option.criteria?.type));
    const resolved = await resolveEntries(lines.map(({ option }) => option));
    const found = lines.map(({ entry, option }, i) => {
      return (actor && !option.currency) ? entry.findItems(actor, option, resolved[i].item) : [];
    });
    const bundleSizes = await resolveBundleSizes([...found.flat(), ...freeformItems]);
    const stackOf = item => {
      const price = resolveUnitPrice(item, { bundleSize: bundleSizes.get(item.id) });
      return { item, quantity: item.system.quantity, valueCP: price ? toCopper(price.value, price.denomination) : 0 };
    };
    return {
      lines: lines.map((line, i) => {
        const { option } = line;
        const minCP = (option.criteria?.type && (option.value.value != null))
          ? toCopper(option.value.value, option.value.denomination) : 0;
        return {
          ...line, item: resolved[i].item, stacks: found[i].map(stackOf).filter(stack => stack.valueCP >= minCP)
        };
      }),
      freeform: freeformItems.map(stackOf)
    };
  }

  /* -------------------------------------------- */

  /**
   * Choose which units of the owned stacks supply each option. A rule without a value takes any number of units, as
   * each counts by its price; other options only as many as they need. A material is supplied by one option only, the
   * first with chosen units, and by none if it is paid in gold.
   * @param {{ lines: object[], freeform: object[] }} stock  Result of `checkStock`.
   * @param {object} [options]
   * @param {number} [options.count=1]                  Number of runs of the recipe.
   * @param {Map<string, number>} [options.quantities]  Units chosen per stack, keyed `{index}:{optionIndex}:{itemId}`.
   *   Without it, every unit that can be used is chosen, in every option.
   * @param {Set<string>} [options.paid]                Gold payments chosen, as for `checkGold`.
   * @returns {{ lines: object[], freeform: object[] }}  The stock, with `candidates` added to each option.
   */
  allocateStock(stock, { count=1, quantities=null, paid=new Set() }={}) {
    const allocated = new Map(stock.freeform.map(({ item }) => [item.id, 1]));
    const supplying = new Map();
    const lines = stock.lines.map(line => {
      const { index, optionIndex, option } = line;
      const limit = (option.criteria?.type && (option.value.value == null)) ? Infinity : option.quantity * count;
      const blocked = !!quantities
        && (paid.has(String(index)) || ((supplying.get(index) ?? optionIndex) !== optionIndex));
      let units = 0;
      const candidates = line.stacks.map(({ item, quantity, valueCP }) => {
        const available = Math.max(0, quantity - (allocated.get(item.id) ?? 0));
        const max = blocked ? 0 : Math.min(available, limit - units);
        const requested = quantities ? (quantities.get(`${index}:${optionIndex}:${item.id}`) ?? 0) : Infinity;
        const selected = Math.min(requested, max);
        units += selected;
        allocated.set(item.id, (allocated.get(item.id) ?? 0) + selected);
        return { item, available, max, selected, valueCP };
      });
      if ( units && !supplying.has(index) ) supplying.set(index, optionIndex);
      return { ...line, candidates };
    });
    return { ...stock, lines };
  }

  /* -------------------------------------------- */

  /**
   * Evaluate the chosen materials against the recipe: the gold to pay for what is missing, and whether the
   * materials and the gold are available.
   * @param {Actor5e|null} actor
   * @param {{ lines: object[], freeform: object[] }} stock  Result of `allocateStock`.
   * @param {object} options
   * @param {number} [options.count=1]  Number of runs of the recipe.
   * @param {number} options.thresholdCP  Material value required, in copper.
   * @param {Set<string>} [options.paid]  Gold payments chosen: `"value"` or the index of a material to pay with its
   *   currency option. Without it, gold fills the missing material value.
   * @returns {RecipeMaterialResult}
   */
  checkGold(actor, { lines, freeform }, { count=1, thresholdCP, paid=new Set(["value"]) }) {
    const byIndex = new Map();
    for ( const line of lines ) {
      const { index, entry, option, candidates } = line;
      const quantity = option.quantity * count;
      const result = { ...line, quantity };
      if ( option.currency ) {
        result.costCP = toCopper(option.value.value ?? 0, option.value.denomination) * count;
        result.paid = paid.has(String(index)) || (entry.options.length === 1);
        result.met = result.paid;
        result.supplyCP = result.paid ? result.costCP : 0;
      } else {
        result.suppliedUnits = candidates.reduce((sum, c) => sum + c.selected, 0);
        result.met = result.suppliedUnits >= quantity;
        result.supplyCP = (option.value.value != null)
          ? Math.min(result.suppliedUnits, quantity) * toCopper(option.value.value, option.value.denomination)
          : candidates.reduce((sum, c) => sum + (c.selected * c.valueCP), 0);
      }
      if ( !byIndex.has(index) ) byIndex.set(index, { index, entry, options: [] });
      byIndex.get(index).options.push(result);
    }
    const cards = Array.from(byIndex.values()).map(card => ({
      ...card, slotMet: card.options.some(o => o.met), supplyCP: Math.max(...card.options.map(o => o.supplyCP))
    }));
    const currencyCP = cards.flatMap(c => c.options).filter(o => o.paid).reduce((sum, o) => sum + o.costCP, 0);
    const baseCP = cards.reduce((sum, c) => sum + c.supplyCP, 0)
      + freeform.reduce((sum, stack) => sum + stack.valueCP, 0);
    const shortfallCP = this.ignoreCraftValue ? 0 : Math.max(0, thresholdCP - baseCP);
    const dynamicCP = paid.has("value") ? shortfallCP : 0;
    const suppliedCP = baseCP + dynamicCP;
    const materialsMet = this.ignoreCraftValue || (suppliedCP >= thresholdCP);
    const requiredMet = cards.every(c => c.slotMet);

    const goldCP = currencyCP + dynamicCP;
    const goldInsufficient = !!actor && (goldCP > 0) && !canAffordCP(actor, goldCP);

    return { cards, suppliedCP, shortfallCP, materialsMet, requiredMet, goldCP, goldInsufficient };
  }

  /* -------------------------------------------- */

  /**
   * Check whether an actor can craft this recipe with what it owns, and what is missing if not. Further materials
   * of a recipe that allows freeform materials are not known beforehand.
   * @param {Actor5e} actor
   * @param {object} options
   * @param {number} options.thresholdCP  Material value required, in copper.
   * @returns {Promise<RecipeCraftCheck>}
   */
  async checkCraft(actor, { thresholdCP }) {
    const { eligible } = this.checkProficiency(actor);
    const stock = this.allocateStock(await this.checkStock(actor));
    const met = ({ requiredMet, materialsMet, goldInsufficient }) => requiredMet && materialsMet && !goldInsufficient;
    const withoutGold = this.checkGold(actor, stock, { thresholdCP, paid: new Set() });
    const payable = this.materials.flatMap((m, i) => m.options.some(o => o.currency) ? [String(i)] : []);
    const withGold = this.checkGold(actor, stock, { thresholdCP, paid: new Set(["value", ...payable]) });

    let status = "blocked";
    if ( eligible ) {
      if ( met(withoutGold) ) status = "ready";
      else if ( met(withGold) ) status = "gold";
      else if ( this.allowFreeformMaterials ) status = "neutral";
    }
    const reasons = [
      !eligible && "eligible", !withGold.requiredMet && "required", !withGold.materialsMet && "value",
      withGold.goldInsufficient && "funds"
    ].filter(Boolean);
    return { status, reasons };
  }

  /* -------------------------------------------- */

  /**
   * Resolve this recipe's material-value threshold in copper — its own explicit threshold if set,
   * otherwise the rules-based crafting cost of the target item — scaled by the ratio of the recipe's
   * target quantity to the target item's own bundle size.
   * @param {{ gold: number, days: number }|null} craftCost
   * @param {Item5e} [targetItem]
   * @returns {number}
   */
  craftThreshold(craftCost, targetItem) {
    const explicit = Object.entries(this.materialPrice)
      .reduce((sum, [denom, value]) => sum + toCopper(value ?? 0, denom), 0);
    const scale = this.targetQuantity / resolveBundleSize(targetItem);
    if ( explicit > 0 ) return Math.ceil(explicit * scale);
    return craftCost ? toCopper(craftCost.gold * scale, "gp") : 0;
  }
}

/* -------------------------------------------- */

/**
 * Shared identifier/uuid fields used for an item reference (recipe target item or material).
 * @returns {object}
 */
function itemRefSchema() {
  return {
    identifier: new StringField({ blank: true }),
    uuid: new DocumentUUIDField({ type: "Item", blank: true })
  };
}
