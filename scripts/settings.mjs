import DefaultsConfig from "./applications/settings/defaults-config.mjs";
import HomebrewConfig from "./applications/settings/homebrew-config.mjs";
import TransactionLog from "./applications/transaction-log.mjs";
import {
  CALENDAR_MODES, DEFAULT_STOCK_BY_TYPE, defaultStockKey, HOURS_PER_USE, MODULE_ID, SETTING_KEYS, STOCK_MAGIC_RULES
} from "./config.mjs";
import { InProgressCraft } from "./data/in-progress-craft.mjs";
import { Recipe } from "./data/recipe-data.mjs";
import { Shop } from "./data/shop-data.mjs";
import Transaction from "./data/transaction-data.mjs";

const { ArrayField, BooleanField, EmbeddedDataField, NumberField, StringField } = foundry.data.fields;
const { FormulaField } = globalThis.dnd5e.dataModels.fields;

/**
 * Settings definitions for Simple Shop & Craft 5e.
 * These entries are registered under {@link MODULE_ID} by {@link registerSettings}.
 */
const SETTINGS = [
  {
    config: false,
    key: SETTING_KEYS.SHOPS,
    scope: "world",
    type: new ArrayField(new EmbeddedDataField(Shop)),
    onChange: refreshShopApplications
  },
  {
    config: false,
    key: SETTING_KEYS.RECIPES,
    scope: "world",
    type: new ArrayField(new EmbeddedDataField(Recipe)),
    onChange: refreshShopApplications
  },
  {
    config: false,
    key: SETTING_KEYS.TRANSACTIONS,
    scope: "world",
    type: new ArrayField(new EmbeddedDataField(Transaction)),
    onChange: refreshShopApplications
  },
  {
    config: true,
    name: "SIMPLE_SHOP_CRAFT_5E.Settings.Transactions.Log.Name",
    hint: "SIMPLE_SHOP_CRAFT_5E.Settings.Transactions.Log.Hint",
    key: SETTING_KEYS.LOG_TRANSACTIONS,
    scope: "world",
    type: new BooleanField({ initial: true })
  },
  {
    config: true,
    name: "SIMPLE_SHOP_CRAFT_5E.Settings.Transactions.Limit.Name",
    hint: "SIMPLE_SHOP_CRAFT_5E.Settings.Transactions.Limit.Hint",
    key: SETTING_KEYS.TRANSACTION_LIMIT,
    scope: "world",
    type: new NumberField({ required: true, nullable: false, initial: 1000, integer: true, min: 100, max: 5000 })
  },
  {
    config: false,
    name: "SIMPLE_SHOP_CRAFT_5E.Settings.Defaults.BuyModifier.Name",
    hint: "SIMPLE_SHOP_CRAFT_5E.Settings.Defaults.BuyModifier.Hint",
    key: SETTING_KEYS.DEFAULT_BUY_MODIFIER,
    scope: "world",
    type: new NumberField({ required: true, nullable: false, initial: 0, integer: true, min: -100, max: 200 })
  },
  {
    config: false,
    name: "SIMPLE_SHOP_CRAFT_5E.Settings.Defaults.SellModifier.Name",
    hint: "SIMPLE_SHOP_CRAFT_5E.Settings.Defaults.SellModifier.Hint",
    key: SETTING_KEYS.DEFAULT_SELL_MODIFIER,
    scope: "world",
    type: new NumberField({ required: true, nullable: false, initial: -50, integer: true, min: -100, max: 200 })
  },
  {
    config: false,
    name: "SIMPLE_SHOP_CRAFT_5E.Settings.Defaults.GoldPool.Name",
    hint: "SIMPLE_SHOP_CRAFT_5E.Settings.Defaults.GoldPool.Hint",
    key: SETTING_KEYS.DEFAULT_GOLD_POOL,
    scope: "world",
    type: new NumberField({ required: true, nullable: false, initial: 100, integer: true, min: 0 })
  },
  {
    config: false,
    name: "SIMPLE_SHOP_CRAFT_5E.Settings.Homebrew.MaxHoursPerWorkday.Name",
    hint: "SIMPLE_SHOP_CRAFT_5E.Settings.Homebrew.MaxHoursPerWorkday.Hint",
    key: SETTING_KEYS.MAX_HOURS_PER_WORKDAY,
    scope: "world",
    type: new NumberField({ required: true, nullable: false, initial: HOURS_PER_USE, integer: true, min: 1 })
  },
  {
    config: false,
    name: "SIMPLE_SHOP_CRAFT_5E.Settings.Homebrew.CalendarMode.Name",
    hint: "SIMPLE_SHOP_CRAFT_5E.Settings.Homebrew.CalendarMode.Hint",
    key: SETTING_KEYS.CALENDAR_MODE,
    scope: "world",
    type: new StringField({
      initial: "default", required: true,
      choices: Object.fromEntries(Object.entries(CALENDAR_MODES).map(([k, v]) => [k, v.label]))
    })
  },
  {
    config: false,
    name: "SIMPLE_SHOP_CRAFT_5E.Settings.Homebrew.Assistants.Name",
    hint: "SIMPLE_SHOP_CRAFT_5E.Settings.Homebrew.Assistants.Hint",
    key: SETTING_KEYS.ASSISTANTS_ENABLED,
    scope: "world",
    type: new BooleanField({ initial: true })
  },
  {
    config: false,
    name: "SIMPLE_SHOP_CRAFT_5E.Settings.Homebrew.MaxAssistants.Name",
    hint: "SIMPLE_SHOP_CRAFT_5E.Settings.Homebrew.MaxAssistants.Hint",
    key: SETTING_KEYS.MAX_ASSISTANTS,
    scope: "world",
    type: new NumberField({ nullable: true, initial: 1, integer: true, min: 1, placeholder: "∞" })
  },
  {
    config: false,
    name: "SIMPLE_SHOP_CRAFT_5E.Settings.Defaults.StockMagicRule.Name",
    hint: "SIMPLE_SHOP_CRAFT_5E.Settings.Defaults.StockMagicRule.Hint",
    key: SETTING_KEYS.DEFAULT_STOCK_MAGIC_RULE,
    scope: "world",
    type: new StringField({
      initial: "gear", required: true,
      choices: Object.fromEntries(Object.entries(STOCK_MAGIC_RULES).map(([k, v]) => [k, v.label]))
    })
  },
  ...Object.entries(DEFAULT_STOCK_BY_TYPE).map(([type, initial]) => ({
    config: false,
    name: `TYPES.Item.${type}Pl`,
    key: defaultStockKey(type),
    scope: "world",
    type: new FormulaField({ nullable: true, initial })
  }))
];

/* -------------------------------------------- */

/**
 * Register all module settings and the GM-relay queries used to write them from a non-GM client.
 */
export function registerSettings() {
  for ( const { key, ...data } of SETTINGS ) {
    game.settings.register(MODULE_ID, key, data);
  }

  game.settings.registerMenu(MODULE_ID, "defaultsMenu", {
    hint: "SIMPLE_SHOP_CRAFT_5E.Settings.Defaults.Hint",
    icon: "fa-solid fa-sliders",
    label: "SIMPLE_SHOP_CRAFT_5E.Settings.Defaults.Label",
    name: "SIMPLE_SHOP_CRAFT_5E.Settings.Defaults.Name",
    restricted: true,
    type: DefaultsConfig
  });

  game.settings.registerMenu(MODULE_ID, "homebrewMenu", {
    hint: "SIMPLE_SHOP_CRAFT_5E.Settings.Homebrew.Hint",
    icon: "fa-solid fa-book",
    label: "SIMPLE_SHOP_CRAFT_5E.Settings.Homebrew.Label",
    name: "SIMPLE_SHOP_CRAFT_5E.Settings.Homebrew.Name",
    restricted: true,
    type: HomebrewConfig
  });

  game.settings.registerMenu(MODULE_ID, "transactionLogMenu", {
    hint: "SIMPLE_SHOP_CRAFT_5E.Settings.Transactions.Hint",
    icon: "fa-solid fa-scroll",
    label: "SIMPLE_SHOP_CRAFT_5E.TransactionLog.Open",
    name: "SIMPLE_SHOP_CRAFT_5E.Settings.Transactions.Name",
    restricted: true,
    type: TransactionLog
  });

  CONFIG.queries[`${MODULE_ID}.updatePlayerDiscount`] = async ({ shopId, actorUuid, updateData }, { user }) => {
    if ( !game.user.isGM ) return;
    const actor = fromUuidSync(actorUuid);
    if ( !actor?.testUserPermission(user, "OWNER") ) return;
    await Shop.update(shopId, Shop.mergePlayerDiscount(actorUuid, { hagglingLocks: updateData?.hagglingLocks }));
  };

  CONFIG.queries[`${MODULE_ID}.chargeAssistants`] = async ({ itemUuid, assistantUuids, hours }, { user }) => {
    return InProgressCraft.chargeAssistants(itemUuid, assistantUuids, hours, user);
  };

  CONFIG.queries[`${MODULE_ID}.spotlight`] = async ({ shopId }) => {
    if ( !shopId ) return;
    const { default: ShopSheet } = await import("./applications/shops/shop-sheet.mjs");
    const sheet = Array.from(ShopSheet.instances()).find(app => app.shopId === shopId) ?? new ShopSheet({ shopId });
    sheet.render({ force: true });
  };
}

/* -------------------------------------------- */

/**
 * Re-render any open shop management, transaction log, shop config, and recipe applications after settings
 * change.
 * @returns {Promise<void>}
 */
async function refreshShopApplications() {
  const { default: ShopManager } = await import("./applications/shop-manager.mjs");
  const { default: ShopSheet } = await import("./applications/shops/shop-sheet.mjs");
  const { default: BaseShopConfig } = await import("./applications/shops/shop-config/base-shop-config.mjs");
  const { default: RecipeSheet } = await import("./applications/craft/recipe-sheet.mjs");
  const { default: CraftStartDialog } = await import("./applications/craft/craft-start-dialog.mjs");
  foundry.applications.instances.forEach(app => {
    if ( app instanceof ShopManager ) app.render();
    if ( (app instanceof BaseShopConfig) && app.onUpdate ) app.render();
    if ( app instanceof TransactionLog ) app.render();
    if ( app instanceof ShopSheet ) {
      if ( app.shop ) app.render();
      else app.close();
    }
    if ( (app instanceof RecipeSheet) || (app instanceof CraftStartDialog) ) {
      if ( app.recipe ) app.render();
      else app.close();
    }
  });
}
