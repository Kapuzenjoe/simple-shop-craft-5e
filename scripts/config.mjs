/**
 * Simple Shop & Craft 5e module id.
 * @type {string}
 */
export const MODULE_ID = "simple-shop-craft-5e";

/**
 * Setting keys used by this module.
 * All settings are registered under {@link MODULE_ID} using these keys.
 *
 * @readonly
 * @enum {string}
 */
export const SETTING_KEYS = {
  SHOPS: "shops",
  RECIPES: "recipes",
  DEFAULT_BUY_MODIFIER: "defaultBuyModifier",
  DEFAULT_SELL_MODIFIER: "defaultSellModifier",
  DEFAULT_GOLD_POOL: "defaultGoldPool",
  DEFAULT_STOCK_MAGIC_RULE: "defaultStockMagicRule",
  MAX_HOURS_PER_WORKDAY: "maxHoursPerWorkday",
  CALENDAR_MODE: "calendarMode",
  ASSISTANTS_ENABLED: "assistantsEnabled",
  MAX_ASSISTANTS: "maxAssistants",
  TRANSACTIONS: "transactions",
  LOG_TRANSACTIONS: "logTransactions",
  TRANSACTION_LIMIT: "transactionLimit"
};

/**
 * Compendium packs excluded as shop-goods sources — monster/class "feature" packs whose weapon-typed
 * entries are combat abilities (e.g. a monster's claw), not real items.
 * @type {Set<string>}
 */
export const EXCLUDED_PACKS = new Set(["dnd5e.monsterfeatures", "dnd5e.monsterfeatures24", "dnd-monster-manual.features"]);

/**
 * Items whose quantity in the compendium is a default stack and not the amount their price buys, by item
 * identifier. The value is the rules version the exception is limited to, or `null` for every version.
 * @type {Record<string, "2014"|"2024"|null>}
 */
export const NON_BUNDLE_ITEMS = {
  "ball-bearings": "2014",
  "bead-of-force": null
};

/**
 * Compendium packs, in priority order, that supply the items of a starter pack for each rules version.
 * @type {Record<"modern"|"legacy", string[]>}
 */
export const STARTER_SOURCES = {
  modern: ["dnd-players-handbook.equipment", "dnd5e.equipment24"],
  legacy: ["dnd5e.items", "dnd5e.tradegoods"]
};

/**
 * Identifiers of starter pack items that the legacy rules spell differently.
 * @type {Record<string, string>}
 */
export const LEGACY_IDENTIFIERS = {
  acid: "acid-vial",
  arrows: "arrow",
  bolts: "crossbow-bolt",
  "bottle-glass": "glass-bottle",
  "bullets-sling": "sling-bullet",
  "case-crossbow-bolt": "crossbow-bolt-case",
  "case-map-or-scroll": "map-or-scroll-case",
  chain: "chain-10-feet",
  "clothes-fine": "fine-clothes",
  "clothes-travelers": "travelers-clothes",
  costume: "costume-clothes",
  dice: "dice-set",
  "holy-water": "flask-of-holy-water",
  ink: "ink-bottle",
  ladder: "ladder-10-foot",
  "lantern-bullseye": "bullseye-lantern",
  "lantern-hooded": "hooded-lantern",
  mirror: "steel-mirror",
  oil: "oil-flask",
  "playing-cards": "playing-cards-set",
  "poison-basic": "basic-poison",
  "pot-iron": "iron-pot",
  "ram-portable": "portable-ram",
  robe: "robes",
  rope: "hempen-rope-50-ft",
  "spikes-iron": "iron-spike",
  tent: "two-person-tent"
};

/**
 * Settlement cap guideline values per DMG 2024 "Settlements by Size".
 * @type {Record<string, { label: string, value: number }>}
 */
export const SETTLEMENT_CAPS = {
  village: { label: "SIMPLE_SHOP_CRAFT_5E.ShopEditor.Village", value: 20 },
  town: { label: "SIMPLE_SHOP_CRAFT_5E.ShopEditor.Town", value: 2000 },
  city: { label: "SIMPLE_SHOP_CRAFT_5E.ShopEditor.City", value: 200000 }
};

/**
 * Suggested default stock formula per item type for newly created shops, editable per shop afterward.
 * @type {Record<string, string>}
 */
export const DEFAULT_STOCK_BY_TYPE = {
  weapon: "1d3",
  equipment: "1d3",
  tool: "1d3",
  consumable: "2d4",
  loot: "1d6",
  container: "1d2"
};

/**
 * Setting key for a given item type's default stock quantity.
 * @param {string} type
 * @returns {string}
 */
export function defaultStockKey(type) {
  return `defaultStock${type.charAt(0).toUpperCase()}${type.slice(1)}`;
}

/**
 * Item types eligible for the magic-item stock exemption.
 * @type {Set<string>}
 */
export const MAGIC_EXEMPT_TYPES = new Set(["weapon", "equipment", "tool", "container"]);

/**
 * Magic-item stock exemption rules for a shop's default stock.
 * @type {Record<string, { label: string }>}
 */
export const STOCK_MAGIC_RULES = {
  gear: { label: "SIMPLE_SHOP_CRAFT_5E.ShopEditor.StockMagicRuleGear" },
  all: { label: "SIMPLE_SHOP_CRAFT_5E.ShopEditor.StockMagicRuleAll" },
  none: { label: "SIMPLE_SHOP_CRAFT_5E.ShopEditor.StockMagicRuleNone" }
};

/**
 * Restock behaviors for a shop item entry.
 * @type {Record<string, { label: string }>}
 */
export const RESTOCK_MODES = {
  normal: { label: "SIMPLE_SHOP_CRAFT_5E.ShopEditor.RestockModeNormal" },
  unlimited: { label: "SIMPLE_SHOP_CRAFT_5E.ShopEditor.RestockModeUnlimited" },
  exclude: { label: "SIMPLE_SHOP_CRAFT_5E.ShopEditor.RestockModeExclude" }
};

/**
 * Ways a shop is activated and deactivated.
 * @type {Record<string, { label: string }>}
 */
export const ACTIVATION_MODES = {
  manual: { label: "SIMPLE_SHOP_CRAFT_5E.ShopEditor.ActivationModeManual" },
  scene: { label: "SIMPLE_SHOP_CRAFT_5E.ShopEditor.ActivationModeScene" }
};

/**
 * Nightly lodging tiers and their default price, per PHB 2024 "Food, Drink, and Lodging".
 * @type {Record<string, { label: string, price: { value: number, denomination: string } }>}
 */
export const LODGING_TIERS = {
  squalid: { label: "SIMPLE_SHOP_CRAFT_5E.ShopEditor.LodgingSqualid", price: { value: 7, denomination: "cp" } },
  poor: { label: "SIMPLE_SHOP_CRAFT_5E.ShopEditor.LodgingPoor", price: { value: 1, denomination: "sp" } },
  modest: { label: "SIMPLE_SHOP_CRAFT_5E.ShopEditor.LodgingModest", price: { value: 5, denomination: "sp" } },
  comfortable: {
    label: "SIMPLE_SHOP_CRAFT_5E.ShopEditor.LodgingComfortable", price: { value: 8, denomination: "sp" }
  },
  wealthy: { label: "SIMPLE_SHOP_CRAFT_5E.ShopEditor.LodgingWealthy", price: { value: 2, denomination: "gp" } },
  aristocratic: {
    label: "SIMPLE_SHOP_CRAFT_5E.ShopEditor.LodgingAristocratic", price: { value: 4, denomination: "gp" }
  }
};

/**
 * Hireling types and their default daily price, per PHB 2024 "Hirelings" (Messenger deliberately excluded).
 * @type {Record<string, { label: string, price: { value: number, denomination: string } }>}
 */
export const HIRELING_TYPES = {
  skilled: { label: "SIMPLE_SHOP_CRAFT_5E.ShopEditor.HirelingSkilled", price: { value: 2, denomination: "gp" } },
  untrained: { label: "SIMPLE_SHOP_CRAFT_5E.ShopEditor.HirelingUntrained", price: { value: 2, denomination: "sp" } }
};

/**
 * Synthesized item type used for a shop's item-less Lodging entries.
 * @type {string}
 */
export const LODGING_ITEM_TYPE = "lodging";

/**
 * Synthesized item type used for a shop's item-less Hireling entries.
 * @type {string}
 */
export const HIRELING_ITEM_TYPE = "hireling";

/**
 * Calendar-coupled crafting override modes.
 * @type {Record<string, { label: string }>}
 */
export const CALENDAR_MODES = {
  default: { label: "SIMPLE_SHOP_CRAFT_5E.Settings.Homebrew.CalendarMode.Default" },
  on: { label: "SIMPLE_SHOP_CRAFT_5E.Settings.Homebrew.CalendarMode.On" },
  off: { label: "SIMPLE_SHOP_CRAFT_5E.Settings.Homebrew.CalendarMode.Off" }
};

/**
 * Statuses of a purchase or craft chat card awaiting GM confirmation.
 * @type {Record<string, { label: string }>}
 */
export const CARD_STATUSES = {
  pending: { label: "SIMPLE_SHOP_CRAFT_5E.Status.Pending" },
  accepted: { label: "SIMPLE_SHOP_CRAFT_5E.Status.Accepted" },
  rejected: { label: "SIMPLE_SHOP_CRAFT_5E.Status.Rejected" }
};

/**
 * Percentages the GM can choose for a successful haggling roll, and the one preselected.
 * @type {number[]}
 */
export const HAGGLE_PERCENTS = [5, 10, 15, 20, 25];
export const HAGGLE_DEFAULT_PERCENT = 10;

/**
 * Unlock behaviors for a recipe.
 * @type {Record<string, { label: string }>}
 */
export const UNLOCK_MODES = {
  individual: { label: "SIMPLE_SHOP_CRAFT_5E.RecipeEditor.UnlockModeIndividual" },
  all: { label: "SIMPLE_SHOP_CRAFT_5E.RecipeEditor.UnlockModeAll" },
  toolProficiency: { label: "SIMPLE_SHOP_CRAFT_5E.RecipeEditor.UnlockModeToolProficient" }
};

/**
 * How a recipe's tool and skill proficiencies combine to determine crafting eligibility.
 * @type {Record<string, { label: string }>}
 */
export const PROFICIENCY_MODES = {
  both: { label: "SIMPLE_SHOP_CRAFT_5E.RecipeEditor.ProficiencyModeBoth" },
  either: { label: "SIMPLE_SHOP_CRAFT_5E.RecipeEditor.ProficiencyModeEither" },
  all: { label: "SIMPLE_SHOP_CRAFT_5E.RecipeEditor.ProficiencyModeAll" }
};

/**
 * Which of an actor's spells are eligible for a spell-scroll recipe.
 * @type {Record<string, { label: string }>}
 */
export const SPELL_SCROLL_SOURCES = {
  prepared: { label: "SIMPLE_SHOP_CRAFT_5E.RecipeEditor.SpellScrollSourcePrepared" },
  owned: { label: "SIMPLE_SHOP_CRAFT_5E.RecipeEditor.SpellScrollSourceOwned" },
  compendium: { label: "SIMPLE_SHOP_CRAFT_5E.RecipeEditor.SpellScrollSourceCompendium" }
};

/**
 * Multi-select value representing no restriction.
 * @type {string}
 */
export const ANY_VALUE = "any";

/**
 * Hours of progress granted per use of the "Progress Craft" activity (one downtime workday), per DMG
 * 2024 crafting rules.
 * @type {number}
 */
export const HOURS_PER_USE = 8;

/**
 * Default gp price per rarity, per DMG 2024 "Magic Item Rarities and Values".
 * @type {Record<string, { durable: number, consumable: number }>}
 */
export const RARITY_DEFAULT_PRICES = {
  common: { durable: 100, consumable: 50 },
  uncommon: { durable: 400, consumable: 200 },
  rare: { durable: 4000, consumable: 2000 },
  veryRare: { durable: 40000, consumable: 20000 },
  legendary: { durable: 200000, consumable: 100000 }
};

/**
 * Spell levels of the spell scrolls of each rarity, per DMG 2024 magic item "Spell Scroll".
 * @type {Record<string, number[]>}
 */
export const SPELL_SCROLL_LEVELS = {
  common: [0, 1], uncommon: [2, 3], rare: [4, 5], veryRare: [6, 7, 8], legendary: [9]
};

/**
 * ID of the Foundry References journal page that dnd5e embeds in the description of every enchantment template of
 * the SRD and the DMG.
 * @type {string}
 */
export const ENCHANT_TEMPLATE_PAGE_ID = "Ok4iCgD25ENgoRxE";

/**
 * Items with an Enchant Activity that aren't enchantment templates although their data looks like one, by item
 * identifier. Only consulted for items without the embedded journal page.
 * @type {Set<string>}
 */
export const NON_TEMPLATE_ITEMS = new Set(["helm-of-brilliance"]);

/**
 * Enchant items by item identifier whose first profile is the item itself and whose further profiles are options
 * added to it, so that only the first profile is offered.
 * @type {Set<string>}
 */
export const MAIN_PROFILE_ITEMS = new Set(["hammer-of-thunderbolts", "moonblade"]);

/**
 * Base item of enchant items whose restrictions don't name any, as item identifier by the identifier of the enchant
 * item.
 * @type {Record<string, string>}
 */
export const ENCHANT_BASE_ITEMS = {
  "wraps-of-unarmed-power": "unarmed-strike"
};

/**
 * Spell schools an Enspelled item's bound spell may belong to, per DMG 2024 "Enspelled Armor/Staff/Weapon",
 * keyed by the template's `system.identifier`. `null` allows any school.
 * @type {Record<string, string[]|null>}
 */
export const ENSPELLED_ITEMS = {
  "enspelled-armor": ["abj", "ill"],
  "enspelled-staff": null,
  "enspelled-weapon": ["con", "div", "evo", "nec", "trs"]
};

/**
 * Starter packs a GM can pick from when creating a new shop, to pre-fill its item list.
 * @type {Record<string, { label: string, items: string[] }>}
 */
export const STARTER_PACKS = {
  blacksmith: {
    label: "SIMPLE_SHOP_CRAFT_5E.StarterPack.Blacksmith",
    items: [
      "battleaxe", "blowgun", "club", "dagger", "dart", "flail", "glaive", "greataxe", "greatclub", "greatsword",
      "halberd", "hand-crossbow", "handaxe", "heavy-crossbow", "javelin", "lance", "light-crossbow", "light-hammer",
      "longbow", "longsword", "mace", "maul", "morningstar", "pike", "quarterstaff", "rapier", "scimitar",
      "shortbow", "shortsword", "sickle", "sling", "spear", "trident", "war-pick", "warhammer", "whip",
      "breastplate", "chain-mail", "chain-shirt", "half-plate-armor", "hide-armor", "leather-armor", "padded-armor",
      "plate-armor", "ring-mail", "scale-mail", "shield", "splint-armor", "studded-leather-armor",
      "arrows", "bolts", "bullets-sling", "quiver", "case-crossbow-bolt", "smiths-tools"
    ]
  },
  alchemist: {
    label: "SIMPLE_SHOP_CRAFT_5E.StarterPack.Alchemist",
    items: [
      "acid", "alchemists-fire", "alchemists-supplies", "antitoxin", "candle", "component-pouch", "healers-kit",
      "herbalism-kit", "oil", "paper", "perfume", "poisoners-kit", "potion-of-climbing", "potion-of-healing",
      "sprig-of-mistletoe", "truth-serum", "vial"
    ]
  },
  magicShop: {
    label: "SIMPLE_SHOP_CRAFT_5E.StarterPack.MagicShop",
    items: [
      "amulet", "book", "calligraphers-supplies", "component-pouch", "crystal", "emblem", "ink-pen",
      "magnifying-glass", "orb", "reliquary", "rod",
      "sprig-of-mistletoe", "staff", "wand", "wooden-staff", "yew-wand"
    ]
  },
  blackmarket: {
    label: "SIMPLE_SHOP_CRAFT_5E.StarterPack.Blackmarket",
    items: [
      "blowgun", "bullets-sling", "caltrops", "crowbar", "dagger", "disguise-kit", "forgery-kit", "lantern-hooded",
      "lock", "manacles", "poison-basic", "poisoners-kit", "sling", "thieves-tools"
    ]
  },
  generalStore: {
    label: "SIMPLE_SHOP_CRAFT_5E.StarterPack.GeneralStore",
    items: [
      "acid", "alchemists-fire", "antitoxin", "backpack", "ball-bearings", "barrel", "basket", "bedroll", "bell",
      "blanket", "block-and-tackle", "book", "bottle-glass", "bucket", "burglars-pack", "caltrops", "candle",
      "case-crossbow-bolt", "case-map-or-scroll", "chain", "chest", "climbers-kit", "clothes-fine",
      "clothes-travelers", "component-pouch", "costume", "crowbar", "diplomats-pack", "dungeoneers-pack",
      "entertainers-pack", "explorers-pack", "flask", "grappling-hook", "healers-kit", "holy-water", "hunting-trap",
      "ink", "ink-pen", "jug", "ladder", "lamp", "lantern-bullseye", "lantern-hooded", "lock", "magnifying-glass",
      "manacles", "map", "mirror", "net", "oil", "paper", "parchment", "perfume", "poison-basic", "pole",
      "pot-iron", "potion-of-healing", "pouch", "priests-pack", "quiver", "ram-portable", "rations", "robe", "rope",
      "sack", "scholars-pack", "shovel", "signal-whistle",
      "spikes-iron", "spyglass", "string", "tent", "tinderbox", "torch", "vial", "waterskin",
      "alchemists-supplies", "bagpipes", "brewers-supplies", "calligraphers-supplies", "carpenters-tools",
      "cartographers-tools", "cobblers-tools", "cooks-utensils", "dice", "dragonchess", "drum", "dulcimer", "flute",
      "glassblowers-tools", "herbalism-kit", "horn", "jewelers-tools", "leatherworkers-tools", "lute", "lyre",
      "masons-tools", "navigators-tools", "painters-supplies", "pan-flute", "playing-cards", "potters-tools",
      "shawm", "smiths-tools", "three-dragon-ante", "tinkers-tools", "viol", "weavers-tools", "woodcarvers-tools"
    ]
  },
  tavern: {
    label: "SIMPLE_SHOP_CRAFT_5E.StarterPack.Tavern",
    items: ["rations", "waterskin"]
  }
};

/**
 * Identifiers of the items each tool can craft.
 * @type {Record<string, string[]>}
 */
export const CRAFTING_TOOLS = {
  alchemist: ["acid", "alchemists-fire", "component-pouch", "oil", "paper", "perfume"],
  brewer: ["antitoxin"],
  calligrapher: ["ink"],
  carpenter: [
    "club", "greatclub", "quarterstaff", "barrel", "chest", "ladder", "pole", "ram-portable", "torch"
  ],
  cartographer: ["map"],
  cobbler: ["climbers-kit"],
  cook: ["rations"],
  glassblower: ["bottle-glass", "magnifying-glass", "spyglass", "vial"],
  jeweler: ["crystal", "orb", "rod", "staff", "wand", "amulet", "emblem", "reliquary"],
  leatherworker: [
    "sling", "whip", "hide-armor", "leather-armor", "studded-leather-armor", "backpack", "case-crossbow-bolt",
    "case-map-or-scroll", "parchment", "pouch", "quiver", "waterskin"
  ],
  mason: ["block-and-tackle"],
  painter: ["sprig-of-mistletoe", "wooden-staff", "yew-wand", "amulet", "emblem", "reliquary"],
  potter: ["jug", "lamp"],
  smith: [
    "dagger", "handaxe", "javelin", "light-hammer", "mace", "sickle", "spear", "battleaxe", "flail", "glaive",
    "greataxe", "greatsword", "halberd", "lance", "longsword", "maul", "morningstar", "pike", "rapier", "scimitar",
    "shortsword", "trident", "war-pick", "warhammer", "breastplate", "chain-shirt", "half-plate-armor", "scale-mail",
    "chain-mail", "plate-armor", "ring-mail", "splint-armor", "shield", "ball-bearings", "bucket", "caltrops",
    "chain", "crowbar", "bullets-firearm", "grappling-hook", "pot-iron", "spikes-iron", "bullets-sling"
  ],
  tinker: [
    "musket", "pistol", "bell", "lantern-bullseye", "flask", "lantern-hooded", "hunting-trap", "lock", "manacles",
    "mirror", "shovel", "signal-whistle", "tinderbox"
  ],
  weaver: [
    "padded-armor", "basket", "bedroll", "blanket", "clothes-fine", "net", "robe", "rope", "sack", "string", "tent",
    "clothes-travelers"
  ],
  woodcarver: [
    "club", "greatclub", "quarterstaff", "blowgun", "dart", "hand-crossbow", "heavy-crossbow", "light-crossbow",
    "longbow", "shortbow", "crystal", "orb", "rod", "staff", "wand", "arrows", "bolts", "sprig-of-mistletoe",
    "wooden-staff", "yew-wand", "ink-pen", "needles"
  ],
  disg: ["costume"],
  herb: ["antitoxin", "candle", "healers-kit", "potion-of-healing"],
  pois: ["poison-basic"]
};
