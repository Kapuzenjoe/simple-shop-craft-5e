import { CRAFTING_TOOLS, PROFICIENCY_MODES, SETTING_KEYS, SPELL_SCROLL_SOURCES, UNLOCK_MODES } from "../config.mjs";
import { bulkFromUuid, getCraftingTools, getStarterUuids, itemRef, resolveBundleSize, toCopper } from "../utils.mjs";
import { EnchantedItemBlueprint } from "./enchanted-item-blueprint.mjs";
import SettingCollectionMixin from "./setting-collection-mixin.mjs";

const {
  ArrayField, BooleanField, DocumentIdField, DocumentUUIDField, EmbeddedDataField, FilePathField, NumberField,
  ObjectField, SchemaField, SetField, StringField
} = foundry.data.fields;

/**
 * @import { RecipeData, RecipeMaterialData, RecipeProficiencyResult } from "../_types.mjs";
 */

/**
 * A data model that represents a single required material for a recipe.
 * @extends {foundry.abstract.DataModel<RecipeMaterialData>}
 * @mixes RecipeMaterialData
 */
export class RecipeMaterial extends foundry.abstract.DataModel {

  /**
   * Icon used for currency materials.
   * @type {string}
   */
  static CURRENCY_ICON = "icons/commodities/currency/coins-plain-stack-gold.webp";

  /* -------------------------------------------- */

  /** @override */
  static defineSchema() {
    return {
      ...itemRefSchema(),
      identifierOverride: new StringField({ blank: true }),
      criteria: new SchemaField({
        type: new StringField({ blank: true }),
        subtype: new StringField({ blank: true })
      }, { nullable: true, initial: null }),
      required: new BooleanField({ initial: false }),
      currency: new BooleanField({ initial: false }),
      quantity: new NumberField({ initial: 1, integer: true, min: 1 }),
      value: new SchemaField({
        value: new NumberField({ initial: null, nullable: true, min: 0 }),
        denomination: new StringField({ initial: () => CONFIG.DND5E.defaultCurrency })
      })
    };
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
      allowGold: new BooleanField({ initial: false }),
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
