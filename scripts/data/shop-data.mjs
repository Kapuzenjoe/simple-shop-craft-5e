import {
  ACTIVATION_MODES, DEFAULT_STOCK_BY_TYPE, MAGIC_EXEMPT_TYPES, MODULE_ID, RESTOCK_MODES, SETTING_KEYS,
  STOCK_MAGIC_RULES
} from "../config.mjs";
import { calendariaDayOfWeek, isCalendariaActive } from "../integrations/calendaria.mjs";
import {
  breakdownCopper, currencyRows, deductActorCurrencyChecked, isCalendarModeActive, findStack, isDefaultIdentifier,
  secondsPerDay, itemRefKey, matchesTypeFilter, resolveBundleSize, resolveEntries, resolveItemPrice,
  shouldHandleWorldTimeAdvance, toCopper
} from "../utils.mjs";
import { EnchantedItemBlueprint } from "./enchanted-item-blueprint.mjs";
import { HirelingBlueprint } from "./hireling-blueprint.mjs";
import { LodgingBlueprint } from "./lodging-blueprint.mjs";
import SettingCollectionMixin from "./setting-collection-mixin.mjs";
import { SpellScrollBlueprint } from "./spell-scroll-blueprint.mjs";
import Transaction from "./transaction-data.mjs";

const {
  ArrayField, BooleanField, DocumentIdField, DocumentUUIDField, EmbeddedDataField, FilePathField, HTMLField,
  NumberField, ObjectField, SchemaField, SetField, StringField, TypedObjectField
} = foundry.data.fields;
const { FormulaField } = globalThis.dnd5e.dataModels.fields;

/**
 * @import { ShopPlayerDiscountData, ShopItemEntryData, ShopData, ShopOwner } from "../_types.mjs";
 */

/**
 * A data model that represents a single item entry within a shop.
 * Item entries reference their item by `uuid`. Entries without one are resolved by their `identifier`.
 * @extends {foundry.abstract.DataModel<ShopItemEntryData>}
 * @mixes ShopItemEntryData
 */
export class ShopItemEntry extends foundry.abstract.DataModel {

  /** @override */
  static defineSchema() {
    return {
      identifier: new StringField({ blank: true }),
      _id: new DocumentIdField({ initial: () => foundry.utils.randomID() }),
      uuid: new DocumentUUIDField({ type: "Item", blank: true }),
      img: new FilePathField({ categories: ["IMAGE"], blank: true }),
      stock: new SchemaField({
        max: new FormulaField({ initial: null, nullable: true }),
        current: new NumberField({ initial: null, nullable: true, integer: true, min: 0 })
      }),
      discount: new NumberField({ initial: null, nullable: true, integer: true, min: -100, max: 1000 }),
      restockMode: new StringField({ initial: "normal", choices: Object.keys(RESTOCK_MODES), required: true }),
      price: new SchemaField({
        value: new NumberField({ initial: null, nullable: true, min: 0 }),
        denomination: new StringField({ initial: () => CONFIG.DND5E.defaultCurrency })
      }),
      bundleSize: new NumberField({ initial: null, nullable: true, integer: true, min: 1 }),
      generated: new EmbeddedDataField(EnchantedItemBlueprint, { nullable: true, initial: null }),
      spellScroll: new EmbeddedDataField(SpellScrollBlueprint, { nullable: true, initial: null }),
      isService: new BooleanField({ initial: false }),
      lodging: new EmbeddedDataField(LodgingBlueprint, { nullable: true, initial: null }),
      hireling: new EmbeddedDataField(HirelingBlueprint, { nullable: true, initial: null })
    };
  }

  /* -------------------------------------------- */
  /*  Data Migration                              */
  /* -------------------------------------------- */

  /** @inheritDoc */
  static migrateData(source) {
    source = super.migrateData(source);
    ShopItemEntry.#migrateRestockMode(source);
    return source;
  }

  /* -------------------------------------------- */

  /**
   * Migrate the `noRestock` boolean to the three-way `restockMode`.
   * @param {object} source  The candidate source data from which the model will be constructed.
   */
  static #migrateRestockMode(source) {
    if ( !("noRestock" in source) ) return;
    source.restockMode = source.noRestock ? "exclude" : "normal";
    delete source.noRestock;
  }

  /* -------------------------------------------- */

  /**
   * Stable key identifying the item an entry offers — a composite of the generation blueprint for generated
   * entries, the spell UUID for spell scroll entries, otherwise the generic identifier/uuid key. Used to detect
   * items already in the shop; entries themselves are told apart by `_id`.
   * @param {ShopItemEntryData} entry
   * @param {Item5e|object|null} [item]  The item the entry resolves to.
   * @returns {string}
   */
  static key(entry, item) {
    if ( entry.generated ) {
      const { baseItemUuid, enchantItemUuid, effectId, spellUuid } = entry.generated;
      return [baseItemUuid, enchantItemUuid, effectId, ...(spellUuid ? [spellUuid] : [])].join("|");
    }
    if ( entry.spellScroll ) return entry.spellScroll.spellUuid;
    return itemRefKey(entry, item) || entry._id;
  }

  /* -------------------------------------------- */

  /**
   * Index a batch of shop item entries by their key. The first entry wins if several share a key.
   * @param {ShopItemEntryData[]} entries
   * @returns {Promise<Map<string, ShopItemEntryData>>}
   */
  static async byKey(entries) {
    const resolved = await resolveEntries(entries);
    const items = new Map(resolved.map(({ entry, item }) => [entry, item]));
    const byKey = new Map();
    for ( const entry of entries ) {
      const key = ShopItemEntry.key(entry, items.get(entry));
      if ( !byKey.has(key) ) byKey.set(key, entry);
    }
    return byKey;
  }

  /* -------------------------------------------- */

  /**
   * Resolve a batch of shop item entries to their referenced items.
   * Generated, spell scroll, lodging, and hireling entries are synthesized fresh from their blueprint instead.
   * @param {ShopItemEntryData[]} entries
   * @returns {Promise<{ entry: ShopItemEntryData, item: object|null }[]>}
   */
  static async resolveMany(entries) {
    const resolved = await resolveEntries(entries);
    return Promise.all(resolved.map(async ({ entry, item }) => {
      if ( entry.generated ) return { entry, item: await new EnchantedItemBlueprint(entry.generated).resolve() };
      if ( entry.spellScroll ) return { entry, item: await new SpellScrollBlueprint(entry.spellScroll).resolve() };
      if ( entry.lodging ) return { entry, item: new LodgingBlueprint(entry.lodging).resolve() };
      if ( entry.hireling ) return { entry, item: await new HirelingBlueprint(entry.hireling).resolve() };
      return { entry, item };
    }));
  }
}

/* -------------------------------------------- */

/**
 * A data model that represents a per-actor discount override for a shop.
 * @extends {foundry.abstract.DataModel<ShopPlayerDiscountData>}
 * @mixes ShopPlayerDiscountData
 */
export class ShopPlayerDiscount extends foundry.abstract.DataModel {

  /** @override */
  static defineSchema() {
    return {
      actor: new DocumentUUIDField({ type: "Actor" }),
      buyModifier: new NumberField({ initial: null, nullable: true, integer: true, min: -100, max: 1000 }),
      sellModifier: new NumberField({ initial: null, nullable: true, integer: true, min: -100, max: 1000 }),
      hagglingLocks: new TypedObjectField(new NumberField({ integer: true }), { initial: () => ({}) })
    };
  }
}

/* -------------------------------------------- */

/**
 * A data model that represents a shop.
 * @extends {foundry.abstract.DataModel<ShopData>}
 * @mixes ShopData
 */
export class Shop extends SettingCollectionMixin(foundry.abstract.DataModel, SETTING_KEYS.SHOPS) {

  /**
   * Default icon used for shops without a custom image.
   * @type {string}
   */
  static DEFAULT_ICON = "icons/svg/chest.svg";

  /* -------------------------------------------- */

  /**
   * Queue serializing the application of accepted purchases on this client.
   * @type {foundry.utils.Semaphore}
   */
  static #purchases = new foundry.utils.Semaphore(1);

  /* -------------------------------------------- */

  /** @override */
  static LOCALIZATION_PREFIXES = ["SIMPLE_SHOP_CRAFT_5E.SHOP"];

  /* -------------------------------------------- */

  /** @override */
  static defineSchema() {
    return {
      _id: new DocumentIdField({ initial: () => foundry.utils.randomID() }),
      name: new StringField({ required: true, blank: false }),
      img: new FilePathField({ categories: ["IMAGE"], initial: () => Shop.DEFAULT_ICON }),
      active: new BooleanField({ initial: false }),
      buyModifier: new NumberField({ required: true, initial: 0, integer: true, min: -100, max: 1000 }),
      sellModifier: new NumberField({ required: true, initial: -50, integer: true, min: -100, max: 1000 }),
      fixedValueLootTypes: new SetField(new StringField(), { initial: ["gem", "art", "trade"] }),
      sellTypes: new TypedObjectField(new SetField(new StringField())),
      playerDiscounts: new ArrayField(new EmbeddedDataField(ShopPlayerDiscount)),
      npc: new DocumentUUIDField({ type: "Actor", blank: true }),
      npcName: new StringField({ blank: true }),
      location: new StringField({ blank: true }),
      scenes: new SetField(new DocumentUUIDField({ type: "Scene" })),
      activationMode: new StringField({ initial: "manual", choices: Object.keys(ACTIVATION_MODES), required: true }),
      openHour: new NumberField({ initial: null, nullable: true, integer: true, min: 0, max: 23 }),
      openMinute: new NumberField({ required: true, initial: 0, integer: true, min: 0, max: 59 }),
      closeHour: new NumberField({ initial: null, nullable: true, integer: true, min: 0, max: 23 }),
      closeMinute: new NumberField({ required: true, initial: 0, integer: true, min: 0, max: 59 }),
      settlementCap: new SchemaField({
        value: new NumberField({ initial: null, nullable: true, min: 0 }),
        denomination: new StringField({ required: true, blank: false, initial: () => CONFIG.DND5E.defaultCurrency }),
        appliesToSell: new BooleanField({ initial: true })
      }),
      haggle: new SchemaField({
        skills: new SetField(new StringField(), {
          initial: () => Object.entries(CONFIG.DND5E.skills).filter(([, s]) => s.ability === "cha").map(([key]) => key)
        }),
        dc: new NumberField({ initial: null, nullable: true, integer: true, min: 1 })
      }),
      goldPool: new SchemaField({
        max: new ObjectField({ initial: {} }),
        current: new ObjectField({ initial: {} }),
        unlimited: new BooleanField({ initial: false }),
        sellDisabled: new BooleanField({ initial: false })
      }),
      stockDefaults: new SchemaField({
        byType: new TypedObjectField(new FormulaField({ nullable: true }), {
          initial: () => ({ ...DEFAULT_STOCK_BY_TYPE })
        }),
        magicRule: new StringField({ initial: "gear", choices: Object.keys(STOCK_MAGIC_RULES), required: true })
      }),
      restockWeekdays: new SetField(new NumberField({ integer: true, min: 0 })),
      closedWeekdays: new SetField(new NumberField({ integer: true, min: 0 })),
      closedFestivals: new SetField(new StringField()),
      statusOverride: new StringField({ initial: "", blank: true, choices: ["", "open", "closed"] }),
      description: new HTMLField(),
      items: new ArrayField(new EmbeddedDataField(ShopItemEntry))
    };
  }

  /* -------------------------------------------- */

  /**
   * Merge an update into one actor's playerDiscounts entry, creating one with no discount overrides yet
   * if it doesn't already exist.
   * @param {string} actorUuid
   * @param {object} updateData
   * @returns {function(Shop): object}  Update function for {@link Shop.update}.
   */
  static mergePlayerDiscount(actorUuid, updateData) {
    return shop => {
      const existing = shop.playerDiscounts.map(pd => pd.toObject());
      const index = existing.findIndex(pd => pd.actor === actorUuid);
      const playerDiscounts = index >= 0
        ? existing.map((pd, i) => i === index ? { ...pd, ...updateData } : pd)
        : [...existing, { actor: actorUuid, buyModifier: null, sellModifier: null, ...updateData }];
      return { playerDiscounts };
    };
  }

  /* -------------------------------------------- */

  /**
   * Create a copy of a shop, named "Copy of X".
   * @param {Shop} shop
   * @returns {Promise<ShopData>}
   */
  static async duplicate(shop) {
    const clone = shop.toObject();
    delete clone._id;
    clone.name = _loc("DOCUMENT.CopyOf", { name: shop.name });
    clone.active = false;
    for ( const discount of clone.playerDiscounts ) discount.hagglingLocks = {};
    return Shop.create(clone);
  }

  /* -------------------------------------------- */

  /**
   * Delete a shop along with its transaction log entries.
   * @inheritDoc
   */
  static async delete(id) {
    await super.delete(id);
    try {
      await Transaction.deleteWhere(entry => entry.shopId === id);
    } catch ( err ) {
      console.warn(`${MODULE_ID} | Failed to remove the transaction log entries of shop ${id}:`, err);
    }
  }

  /* -------------------------------------------- */

  /**
   * The owner of this shop, or `null` if it has none.
   * @type {ShopOwner|null}
   */
  get owner() {
    if ( !this.npc && !this.npcName ) return null;
    let actor = null;
    if ( this.npc ) {
      try {
        actor = fromUuidSync(this.npc);
      } catch ( err ) {
        console.warn(`${MODULE_ID} | Failed to resolve shop NPC ${this.npc}:`, err);
      }
    }
    return { name: this.npcName || actor?.name || "—", actor, broken: Boolean(this.npc) && !actor };
  }

  /* -------------------------------------------- */

  /**
   * The icon shown for this shop: its own icon, or the portrait of the owner's actor if it has none, or the default
   * icon.
   * @type {string}
   */
  get displayImg() {
    if ( this.img && (this.img !== Shop.DEFAULT_ICON) ) return this.img;
    return this.owner?.actor?.img || Shop.DEFAULT_ICON;
  }

  /* -------------------------------------------- */

  /**
   * Resolve this shop's effective gold pool for buy-back transactions, summed to copper.
   * @returns {number|null}  Copper amount available, or `null` if unlimited (no cap enforced).
   */
  effectiveGoldPool() {
    if ( this.goldPool.unlimited ) return null;
    return Object.entries(this.goldPool.current ?? {}).reduce((sum, [denom, value]) => {
      return value ? sum + toCopper(value, denom) : sum;
    }, 0);
  }

  /* -------------------------------------------- */

  /**
   * Whether this shop buys an item from players: any item if no accepted types are set, otherwise only items
   * of those types and subtypes.
   * @param {Item5e} item
   * @returns {boolean}
   */
  acceptsSellItem(item) {
    return foundry.utils.isEmpty(this.sellTypes)
      || matchesTypeFilter(this.sellTypes, item.type, item.system.type?.value);
  }

  /* -------------------------------------------- */

  /**
   * Resolve a shop's default stock formula for an item with no per-item override, from its per-type defaults
   * and magic-item rule.
   * @param {Item5e|object} item
   * @param {{ byType: Record<string, string|null>, magicRule: string }} stockDefaults
   * @returns {string|null}  Default stock formula, or `null` for unlimited.
   */
  static defaultStockMax(item, stockDefaults) {
    const props = item.system.properties;
    const isMagic = props?.has?.("mgc") ?? props?.includes?.("mgc") ?? false;
    const { magicRule, byType } = stockDefaults;
    const exempt = isMagic
      && ((magicRule === "all") || ((magicRule === "gear") && MAGIC_EXEMPT_TYPES.has(item.type)));
    return exempt ? null : (byType[item.type] || null);
  }

  /* -------------------------------------------- */

  /**
   * Evaluate a stock formula into a whole number of items, at least 0.
   * @param {string} formula
   * @returns {Promise<number>}
   */
  static async rollStock(formula) {
    const { total } = await new Roll(formula).evaluate();
    return Math.max(0, Math.round(total));
  }

  /* -------------------------------------------- */

  /**
   * Skills allowed for Haggling in this shop, without keys missing from the current skill configuration.
   * @type {string[]}
   */
  get haggleSkills() {
    return Array.from(this.haggle.skills).filter(key => key in CONFIG.DND5E.skills);
  }

  /* -------------------------------------------- */

  /**
   * Whether an actor is currently locked out from Haggling with a skill on one side of this shop, after an
   * attempt within the last 24 hours.
   * @param {string} [actorUuid]  UUID of the actor.
   * @param {string} skill        Skill the actor would use.
   * @param {"buy"|"sell"} side   Side of the shop that is haggled on.
   * @returns {boolean}
   */
  isHagglingLocked(actorUuid, skill, side) {
    const locks = actorUuid ? this.playerDiscounts.find(pd => pd.actor === actorUuid)?.hagglingLocks : null;
    const lock = locks?.[`${side}-${skill}`];
    return (lock != null) && ((game.time.worldTime - lock) < secondsPerDay());
  }

  /* -------------------------------------------- */

  /**
   * Whether an actor has any currently active Haggling lock for this shop, regardless of side or skill.
   * @param {string} [actorUuid]
   * @returns {boolean}
   */
  hasHagglingLocks(actorUuid) {
    const locks = actorUuid ? this.playerDiscounts.find(pd => pd.actor === actorUuid)?.hagglingLocks : null;
    return Object.values(locks ?? {}).some(lock => (game.time.worldTime - lock) < secondsPerDay());
  }

  /* -------------------------------------------- */

  /**
   * Whether this shop is currently open. `statusOverride`, if set, decides this outright; otherwise the
   * shop is closed when outside its daily hours, on a closed weekday, or on a closed festival day — open
   * by default when none of these are set.
   * @param {number} [worldTime]
   * @returns {boolean}
   */
  isOpen(worldTime=game.time.worldTime) {
    if ( this.statusOverride ) return this.statusOverride === "open";

    const components = game.time.calendar.timeToComponents(worldTime);
    const dayOfWeek = isCalendariaActive() ? calendariaDayOfWeek(worldTime) : components.dayOfWeek;
    if ( this.closedWeekdays.has(dayOfWeek) ) return false;

    const calendar = game.time.calendar;
    const festivalDay = (typeof calendar.findFestivalDay === "function") ? calendar.findFestivalDay(worldTime) : null;
    if ( festivalDay && this.closedFestivals.has(festivalDay.name) ) return false;

    if ( (this.openHour == null) || (this.closeHour == null) ) return true;
    const minutesNow = (components.hour * 60) + components.minute;
    const openMinutes = (this.openHour * 60) + this.openMinute;
    const closeMinutes = (this.closeHour * 60) + this.closeMinute;
    return (openMinutes > closeMinutes)
      ? (minutesNow >= openMinutes) || (minutesNow < closeMinutes)
      : (minutesNow >= openMinutes) && (minutesNow < closeMinutes);
  }

  /* -------------------------------------------- */

  /**
   * Format this shop's opening hours as a display string.
   * @returns {string}
   */
  openingHoursDisplay() {
    if ( (this.openHour == null) || (this.closeHour == null) ) {
      return _loc("SIMPLE_SHOP_CRAFT_5E.ShopEditor.OpeningHoursAlways");
    }
    return `${this.openHour.toString().padStart(2, "0")}:${this.openMinute.toString().padStart(2, "0")}`
      + `–${this.closeHour.toString().padStart(2, "0")}:${this.closeMinute.toString().padStart(2, "0")}`;
  }

  /* -------------------------------------------- */

  /**
   * Build currency-input row data for this shop's current gold pool.
   * @param {object} [options]
   * @param {string} [options.namePrefix]
   * @returns {{ denomination: string, value: number|null, name: string, label: string, icon: string }[]|null}
   */
  resolveGoldPoolRows({ namePrefix="" }={}) {
    if ( this.goldPool.unlimited ) return null;
    return currencyRows(this.goldPool.current, namePrefix);
  }

  /* -------------------------------------------- */

  /**
   * Resolve the acting actor's discount override for this shop, if one is configured.
   * @param {string} [actorUuid]
   * @returns {{ buy: number|null, sell: number|null }}
   */
  resolvePlayerOverride(actorUuid) {
    const override = actorUuid ? this.playerDiscounts.find(pd => pd.actor === actorUuid) : null;
    return { buy: override?.buyModifier ?? null, sell: override?.sellModifier ?? null };
  }

  /* -------------------------------------------- */

  /**
   * Resolve this shop's restock updates: newly rolled stock for normal-mode items (falling back to the shop's
   * per-type default when unset, and to unlimited stock when the type has none) and gold pool.
   * @returns {Promise<{ items: object[], goldPool: object }>}
   */
  async restockUpdates() {
    const needsDefaults = this.items.some(e => (e.restockMode === "normal") && (e.stock.max === null));
    const resolved = needsDefaults ? await ShopItemEntry.resolveMany(this.items) : [];
    const items = await Promise.all(this.items.map(async (entry, index) => {
      const obj = entry.toObject();
      if ( obj.restockMode === "normal" ) {
        const item = resolved[index]?.item;
        const defaultMax = item ? Shop.defaultStockMax(item, this.stockDefaults) : null;
        const max = obj.stock.max ?? defaultMax;
        if ( max !== null ) obj.stock = { ...obj.stock, current: await Shop.rollStock(max) };
        else if ( item && ((await newEntryStock(item, this.stockDefaults)).restockMode === "unlimited") ) {
          obj.stock = { ...obj.stock, current: null };
          obj.restockMode = "unlimited";
        }
      }
      return obj;
    }));
    const goldPool = { ...this.goldPool };
    if ( !goldPool.unlimited ) goldPool.current = { ...goldPool.max };
    return { items, goldPool };
  }

  /* -------------------------------------------- */

  /**
   * Determine how many bundles of stock the items sold to this shop add back to its entries. Items match the
   * entries they stack with, by identifier and type, except containers and items with the default identifier.
   * @param {{ item: Item5e, quantity: number }[]} sold  The items sold to the shop and the quantity of each.
   * @returns {Promise<Map<string, number>>}             Bundles to add, by entry ID.
   */
  async stockFromSales(sold) {
    const stackable = sold.filter(({ item }) => (item.type !== "container") && !isDefaultIdentifier(item));
    if ( !stackable.length ) return new Map();
    const resolved = await resolveEntries(this.items.filter(entry => {
      return (entry.restockMode !== "unlimited") && !entry.isService
        && !entry.generated && !entry.spellScroll && !entry.lodging && !entry.hireling;
    }));
    const quantities = new Map();
    for ( const { item, quantity } of stackable ) {
      const match = resolved.find(candidate => candidate.item && (candidate.item.type === item.type)
        && (candidate.item.system.identifier === item.system.identifier));
      if ( match ) quantities.set(match, (quantities.get(match) ?? 0) + quantity);
    }
    const stock = new Map();
    for ( const [{ entry, item }, quantity] of quantities ) {
      stock.set(entry._id, Math.floor(quantity / (entry.bundleSize ?? resolveBundleSize(item))));
    }
    return stock;
  }

  /* -------------------------------------------- */

  /**
   * Validate and apply an accepted purchase: deduct/credit currency, transfer items both ways, adjust
   * stock. All changes are persisted to the actor and the shop's own data.
   * @param {object} purchase  Purchase flag data.
   * @returns {Promise<{ ok: true }|{ ok: false, error: string }>}
   */
  static async applyPurchase(purchase) {
    return Shop.#purchases.add(() => Shop.#applyPurchase(purchase));
  }

  /* -------------------------------------------- */

  /**
   * Apply a purchase once all earlier ones have been applied.
   * @param {object} purchase  Purchase flag data.
   * @returns {Promise<{ ok: true }|{ ok: false, error: string }>}
   */
  static async #applyPurchase(purchase) {
    const actor = fromUuidSync(purchase.actorUuid);
    if ( !actor ) return { ok: false, error: "SIMPLE_SHOP_CRAFT_5E.PurchaseCard.MissingActor" };

    const shops = Shop.getAll();
    const shop = shops.find(s => s._id === purchase.shopId);
    if ( !shop ) return { ok: false, error: "SIMPLE_SHOP_CRAFT_5E.PurchaseCard.MissingShop" };

    if ( shop.goldPool.sellDisabled && purchase.sellLines.length ) {
      return { ok: false, error: "SIMPLE_SHOP_CRAFT_5E.PurchaseCard.SellDisabled" };
    }

    for ( const line of purchase.buyLines ) {
      const entry = shop.items.find(i => i._id === line._id);
      const current = (entry && (entry.restockMode !== "unlimited")) ? (entry.stock.current ?? 0) : null;
      if ( (current !== null) && (current < line.quantity) ) {
        return { ok: false, error: "SIMPLE_SHOP_CRAFT_5E.PurchaseCard.InsufficientStock" };
      }
    }

    for ( const line of purchase.sellLines ) {
      const owned = actor.items.get(line.itemId);
      if ( !owned || (owned.system.quantity < line.quantity) ) {
        return { ok: false, error: "SIMPLE_SHOP_CRAFT_5E.PurchaseCard.InsufficientSellQuantity" };
      }
      if ( !shop.acceptsSellItem(owned) ) {
        return { ok: false, error: "SIMPLE_SHOP_CRAFT_5E.PurchaseCard.SellTypeNotAccepted" };
      }
    }

    const effectiveGoldCurrent = shop.effectiveGoldPool();
    if ( (effectiveGoldCurrent !== null) && (purchase.netCP > 0) && (effectiveGoldCurrent < purchase.netCP) ) {
      return { ok: false, error: "SIMPLE_SHOP_CRAFT_5E.PurchaseCard.InsufficientShopGold" };
    }

    const resolved = await ShopItemEntry.resolveMany(
      purchase.buyLines.map(line => ({
        identifier: line.identifier, uuid: line.uuid, generated: line.generated, spellScroll: line.spellScroll
      }))
    );
    const itemsToCreate = [];
    const quantities = new Map();
    const currentQuantity = id => quantities.get(id) ?? actor.items.get(id).system.quantity;
    for ( const [index, line] of purchase.buyLines.entries() ) {
      if ( line.isService ) continue;
      const indexEntry = resolved[index].item;
      const totalQuantity = line.quantity * line.bundleSize;

      const existing = findStack(actor, indexEntry);
      if ( existing ) {
        quantities.set(existing.id, currentQuantity(existing.id) + totalQuantity);
        continue;
      }

      const fullItem = (line.generated || line.spellScroll)
        ? indexEntry
        : (indexEntry?.uuid ? await fromUuid(indexEntry.uuid) : null);
      if ( !fullItem ) return { ok: false, error: "SIMPLE_SHOP_CRAFT_5E.PurchaseCard.MissingItem" };
      const itemData = game.items.fromCompendium(fullItem, { clearFolder: true });
      if ( line.img && !line.generated && !line.spellScroll ) itemData.img = line.img;
      if ( !fullItem.system.price?.value ) {
        const defaultPrice = resolveItemPrice(fullItem);
        if ( defaultPrice ) itemData.system.price = defaultPrice;
      }
      if ( fullItem.type === "container" ) {
        const copies = Array.from({ length: totalQuantity }, () => fullItem);
        itemsToCreate.push(...await Item.implementation.createWithContents(copies, {
          transformFirst: () => foundry.utils.deepClone(itemData)
        }));
      } else {
        itemData.system.quantity = totalQuantity;
        itemsToCreate.push(itemData);
        if ( line.generated ) {
          itemData._id = foundry.utils.randomID();
          itemsToCreate.push(...await new EnchantedItemBlueprint(line.generated)
            .collectRiderItems(`${actor.uuid}.Item.${itemData._id}`));
        }
      }
    }

    for ( const line of purchase.sellLines ) {
      quantities.set(line.itemId, currentQuantity(line.itemId) - line.quantity);
    }

    const restocked = await shop.stockFromSales(
      purchase.sellLines.map(line => ({ item: actor.items.get(line.itemId), quantity: line.quantity }))
    );

    const itemUpdates = [];
    const itemsToDelete = [];
    for ( const [id, quantity] of quantities ) {
      if ( quantity > 0 ) itemUpdates.push({ _id: id, "system.quantity": quantity });
      else itemsToDelete.push(id);
    }

    if ( purchase.netCP < 0 ) {
      const result = await deductActorCurrencyChecked(actor, -purchase.netCP);
      if ( !result.ok ) return result;
    } else if ( purchase.netCP > 0 ) {
      const amounts = breakdownCopper(purchase.netCP)
        .reduce((obj, part) => Object.assign(obj, { [part.denomination]: part.value }), {});
      await game.dnd5e.applications.Award.awardCurrency(amounts, [actor]);
    }

    if ( itemsToCreate.length ) await actor.createEmbeddedDocuments("Item", itemsToCreate, { keepId: true });
    if ( itemUpdates.length ) await actor.updateEmbeddedDocuments("Item", itemUpdates);
    for ( const item of itemsToDelete.map(id => actor.items.get(id)).filter(i => i.type === "container") ) {
      await game.dnd5e.applications.Award.awardCurrency({ ...item.system.currency }, [actor], { origin: item });
    }
    if ( itemsToDelete.length ) await actor.deleteEmbeddedDocuments("Item", itemsToDelete);

    await Shop.update(shop._id, freshShop => {
      const items = freshShop.items.map(entry => {
        const obj = entry.toObject();
        if ( entry.restockMode === "unlimited" ) return obj;
        const bought = purchase.buyLines.find(l => l._id === entry._id)?.quantity ?? 0;
        const change = (restocked.get(entry._id) ?? 0) - bought;
        if ( change ) obj.stock = { ...obj.stock, current: (obj.stock.current ?? 0) + change };
        return obj;
      });

      const goldPool = { ...freshShop.goldPool };
      const effectiveGold = freshShop.effectiveGoldPool();
      if ( effectiveGold !== null ) {
        const parts = breakdownCopper(effectiveGold - purchase.netCP);
        goldPool.current = Object.fromEntries(parts.map(p => [p.denomination, p.value]));
      }

      return { items, goldPool };
    });

    return { ok: true };
  }

  /* -------------------------------------------- */

  /**
   * Restock due shops.
   * @param {number[]|null} weekdaysPassed  Weekday indices crossed since the last check, or `null` for a
   *   full week or more.
   * @returns {Promise<void>}
   */
  static async handleDayChange(weekdaysPassed) {
    if ( !game.user.isActiveGM ) return;

    const due = Shop.getAll().filter(shop => {
      return weekdaysPassed === null
        ? (shop.restockWeekdays.size > 0)
        : weekdaysPassed.some(d => shop.restockWeekdays.has(d));
    });
    if ( !due.length ) return;

    const restocks = new Map(await Promise.all(due.map(async shop => [shop._id, await shop.restockUpdates()])));
    await Shop.updateAll(entries => entries.map(entry => {
      const restock = restocks.get(entry._id);
      return restock ? { ...entry, ...restock } : entry;
    }));
  }

  /* -------------------------------------------- */

  /**
   * Handle Foundry's `updateWorldTime` hook, restocking due shops.
   * @param {number} worldTime
   * @param {number} dt
   * @returns {Promise<void>}
   */
  static async onUpdateWorldTime(worldTime, dt) {
    if ( !shouldHandleWorldTimeAdvance(dt) ) return;
    if ( !isCalendarModeActive() ) return;
    const perDay = secondsPerDay();
    const midnights = Math.floor(worldTime / perDay) - Math.floor((worldTime - dt) / perDay);
    if ( midnights <= 0 ) return;
    const weekLength = game.time.calendar.days.values.length;
    const dayOfWeek = isCalendariaActive()
      ? calendariaDayOfWeek(worldTime) : game.time.calendar.timeToComponents(worldTime).dayOfWeek;
    const weekdaysPassed = (midnights >= weekLength)
      ? null
      : Array.from({ length: midnights }, (_, i) => (dayOfWeek - i + weekLength) % weekLength);
    await Shop.handleDayChange(weekdaysPassed);
  }

  /* -------------------------------------------- */

  /**
   * Handle Foundry's `updateScene` hook, syncing the shops that follow scenes once the active scene changes.
   * @param {Scene} scene
   * @param {object} changed
   * @returns {Promise<void>}
   */
  static async onUpdateScene(scene, changed) {
    if ( !("active" in changed) || !game.user.isActiveGM ) return;
    await Shop.syncSceneActivation();
  }

  /* -------------------------------------------- */

  /**
   * Handle Foundry's `deleteScene` hook, syncing the shops that follow scenes after the active scene was deleted.
   * @returns {Promise<void>}
   */
  static async onDeleteScene() {
    if ( !game.user.isActiveGM ) return;
    await Shop.syncSceneActivation();
  }

  /* -------------------------------------------- */

  /**
   * Activate the shops that follow the active scene and deactivate those that follow other scenes. Shops that
   * follow scenes but have none assigned stay as they are.
   * @returns {Promise<void>}
   */
  static async syncSceneActivation() {
    const uuid = game.scenes.active?.uuid;
    await Shop.updateAll(entries => entries.map(entry => {
      if ( (entry.activationMode !== "scene") || !entry.scenes.length ) return entry;
      const active = entry.scenes.includes(uuid);
      return (entry.active === active) ? entry : { ...entry, active };
    }));
  }
}

/* -------------------------------------------- */

/**
 * Build the stock/restock fields for a newly added shop item entry: excluded from restock at a single
 * unit when magic-exempt, unlimited when its type has no configured default, otherwise its type's default
 * formula as `max`, with a rolled starting count.
 * @param {Item5e|object|null} item
 * @param {{ byType: Record<string, string|null>, magicRule: string }} stockDefaults
 * @returns {Promise<{ stock?: { max: string|null, current: number }, restockMode?: "exclude"|"unlimited" }>}
 */
export async function newEntryStock(item, stockDefaults) {
  if ( !item ) return {};
  const props = item.system.properties;
  const isMagic = props?.has?.("mgc") ?? props?.includes?.("mgc") ?? false;
  if ( isMagic ) {
    const { magicRule } = stockDefaults;
    const exempt = (magicRule === "all") || ((magicRule === "gear") && MAGIC_EXEMPT_TYPES.has(item.type));
    if ( exempt ) return { stock: { max: null, current: 1 }, restockMode: "exclude" };
  }
  const max = Shop.defaultStockMax(item, stockDefaults);
  if ( max === null ) return { restockMode: "unlimited" };
  return { stock: { max, current: await Shop.rollStock(max) } };
}
