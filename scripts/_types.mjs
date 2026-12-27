/**
 * @import { RecipeMaterial } from "./data/recipe-data.mjs";
 */

/**
 * @typedef ShopPlayerDiscountData
 * @property {string} actor                    UUID of the actor this override applies to.
 * @property {number|null} buyModifier         Percent discount (negative) or markup (positive) override, replacing
 *                                             the shop's buyModifier. `null` = no override.
 * @property {number|null} sellModifier        Percent discount (negative) or markup (positive) override, replacing
 *                                             the shop's sellModifier. `null` = no override.
 * @property {Record<string, number>} hagglingLocks  Map of `<side>-<skill>`, with side `buy` or `sell` and the
 *                                                    skill id, to the world time (`game.time.worldTime`) of
 *                                                    the attempt that locked it.
 */

/* -------------------------------------------- */

/**
 * @typedef ShopItemEntryData
 * @property {string} _id                Unique id of this entry.
 * @property {string} [identifier]       Fallback `system.identifier` reference, used if there is no `uuid`.
 * @property {string} [uuid]             UUID of the referenced item.
 * @property {string} [img]              Icon shown instead of the referenced item's own, for normal entries.
 * @property {object} stock
 * @property {string|null} stock.max      Stock formula, or `null` to use the shop's default for the item type.
 * @property {number|null} stock.current  Current stock, or `null` for unlimited.
 * @property {number|null} discount      Percent discount (negative) or markup (positive). `null` inherits the
 *                                       shop's buyModifier.
 * @property {string} restockMode        `"normal"` | `"unlimited"` | `"exclude"` — how this entry behaves on
 *                                       restock.
 * @property {object} price
 * @property {number|null} price.value        Price override. `null` means use the compendium item's price.
 * @property {string} price.denomination      Currency denomination of the override.
 * @property {number|null} bundleSize    Override for how many individual items the listed price buys
 *                                       (e.g. 20 for a bundle of arrows). `null` = quantity of the compendium item.
 * @property {EnchantedItemBlueprintData|null} generated  Generated magic item blueprint, `null` for normal entries.
 * @property {SpellScrollBlueprintData|null} spellScroll  Spell scroll blueprint, `null` for normal entries.
 * @property {boolean} isService         Whether this entry is a service (Services tab) instead of a normal item.
 * @property {LodgingBlueprintData|null} lodging  Lodging blueprint, `null` for non-lodging entries.
 * @property {HirelingBlueprintData|null} hireling  Hireling blueprint, `null` for non-hireling entries.
 */

/* -------------------------------------------- */

/**
 * @typedef ShopData
 * @property {string} _id                    Unique id of this shop.
 * @property {string} name                   Display name of this shop.
 * @property {string} img                    Shop image path.
 * @property {boolean} active                Whether players can currently see this shop.
 * @property {number} buyModifier            Default percent discount (negative) or markup (positive) when players
 *                                          buy; 0 = no change.
 * @property {number} sellModifier           Default percent discount (negative) or markup (positive) when this
 *                                          shop buys items back; 0 = no change.
 * @property {Set<string>} fixedValueLootTypes  Loot subtypes (e.g. gems, art objects) with a fixed market value,
 *                                          exempt from any buy/sell modifier.
 * @property {Record<string, Set<string>>} sellTypes  Subtypes by item type this shop buys from players. Empty = any
 *                                          type; an empty set = any subtype.
 * @property {ShopPlayerDiscountData[]} playerDiscounts  Per-actor buy/sell modifier overrides.
 * @property {string} [npc]                  UUID of the NPC actor this shop is assigned to.
 * @property {string} [npcName]              Name of the owner. Empty uses the name of the NPC actor.
 * @property {string} [location]             Optional free-text location (e.g. "Baldur's Gate").
 * @property {Set<string>} scenes            UUIDs of the scenes in which this shop is found.
 * @property {string} activationMode         Whether this shop is activated by hand or with its scenes.
 * @property {object} settlementCap
 * @property {number|null} settlementCap.value        Max. price of the most expensive item this shop sells
 *                                                    (DMG 2024 "Settlements by Size"). `null` = no cap.
 * @property {string} settlementCap.denomination      Currency denomination of the cap.
 * @property {boolean} settlementCap.appliesToSell     Whether the cap also blocks selling items to this shop
 *                                                    above the cap, not just buying them. Default `true`.
 * @property {object} haggle
 * @property {Set<string>} haggle.skills               Skills allowed for Haggling. Empty = Haggling is disabled.
 * @property {number|null} haggle.dc                   Fixed DC of the Haggling check. `null` = the higher of 15 and
 *                                                    the Intelligence score of the owner.
 * @property {object} goldPool
 * @property {Record<string, number>} goldPool.max      Maximum gold pool, per denomination.
 * @property {Record<string, number>} goldPool.current  Current gold pool, per denomination.
 * @property {boolean} goldPool.unlimited                Whether this shop's buy-back funds are unlimited.
 * @property {boolean} goldPool.sellDisabled             Whether this shop is purchase-only (doesn't buy from
 *                                                       players at all).
 * @property {object} stockDefaults
 * @property {Record<string, string|null>} stockDefaults.byType  Default stock formula per item type, for entries
 *                                                    with no per-item override. `null` per type = unlimited.
 * @property {string} stockDefaults.magicRule         `"all"` | `"none"` | `"gear"` — which magic items skip
 *                                                    the type default above and start unlimited instead.
 * @property {Set<number>} restockWeekdays   Weekday indices (`dayOfWeek`) this shop restocks on automatically.
 *                                           Empty = disabled.
 * @property {Set<number>} closedWeekdays    Weekday indices (`dayOfWeek`) this shop is closed on. Empty = never.
 * @property {Set<string>} closedFestivals   Festival names (from the active calendar's festival day, if any) this
 *                                           shop is closed on. Empty = never.
 * @property {string} statusOverride         `""` (automatic) | `"open"` | `"closed"` — forces the shop's open
 *                                           status, bypassing hours/weekdays/festivals entirely.
 * @property {number|null} openHour          Hour (0-23) this shop opens each day, or `null` for no restriction.
 * @property {number|null} closeHour         Hour (0-23) this shop closes each day, or `null` for no restriction.
 * @property {number} openMinute             Minute (0-59) this shop opens each day.
 * @property {number} closeMinute            Minute (0-59) this shop closes each day.
 * @property {string} [description]          Optional shop description.
 * @property {ShopItemEntryData[]} items     Items available in this shop.
 */

/* -------------------------------------------- */

/**
 * @typedef ShopOwner
 * @property {string} name         Name of the owner, or of the linked actor. `—` if neither is set.
 * @property {Actor5e|null} actor  Linked actor, or `null` if there is none or it can't be resolved.
 * @property {boolean} broken      Whether an actor is linked but can't be resolved.
 */

/* -------------------------------------------- */

/**
 * @typedef TransactionData
 * @property {string} _id           Unique id of this log entry.
 * @property {number} timestamp     Real-world time the transaction was completed, in milliseconds since the epoch.
 * @property {number} worldTime     World time (`game.time.worldTime`) the transaction was completed.
 * @property {string} shopId        Id of the shop the transaction took place in.
 * @property {string} shopName      Name of that shop when the transaction was completed.
 * @property {string} actorName     Name of the acting character.
 * @property {number} netCP         Combined total in copper; negative = the actor owes, positive = the actor is owed.
 * @property {TransactionLineData[]} buyLines   Items and services the actor bought.
 * @property {TransactionLineData[]} sellLines  Items the actor sold.
 */

/* -------------------------------------------- */

/**
 * @typedef TransactionLineData
 * @property {string} name        Name of the item or service.
 * @property {number} quantity    Quantity bought or sold.
 * @property {number} priceCP     Price of one unit in copper.
 * @property {boolean} isService  Whether the line is a service.
 */

/* -------------------------------------------- */

/**
 * @typedef RecipeMaterialData
 * @property {RecipeMaterialOption[]} options  Ways to supply the material, of which one has to be met.
 */

/* -------------------------------------------- */

/**
 * @typedef RecipeMaterialOption
 * @property {string} [identifier]  Fallback `system.identifier` reference, used if there is no `uuid`.
 * @property {string} [identifierOverride]  Identifier used to recognize owned items instead of the item's own.
 * @property {string} [name]        Name shown instead of the one of the item, rule or currency.
 * @property {string} [img]         Icon shown instead of the one of the item, rule or currency.
 * @property {string} [uuid]        UUID of the referenced item.
 * @property {RecipeMaterialCriteria|null} [criteria]  Type/subtype/rarity rule instead of a fixed reference.
 * @property {boolean} currency     Whether this option is an amount of currency, given by `value`, instead of items.
 * @property {number} quantity      Number of matching units that meet the option.
 * @property {object} value               Crafting value of one unit. If set, it replaces the item's own price and,
 *                                         for a rule, is also the minimum value an item must have. For a currency
 *                                         option it is the amount.
 * @property {number|null} value.value    The amount. `null` means the item's own price.
 * @property {string} value.denomination  Currency denomination of the amount.
 */

/* -------------------------------------------- */

/**
 * @typedef RecipeMaterialCriteria
 * @property {string} type             Item type (`CONFIG.Item.dataModels` key).
 * @property {string} [subtype]        Item subtype within `type`, if applicable.
 * @property {Set<string>} rarities    Allowed rarities ("" for mundane). Empty allows any rarity.
 */

/* -------------------------------------------- */

/**
 * @typedef RecipeMaterialOptionDescription
 * @property {string} img                      Icon of the option.
 * @property {string} name                     Name of the option.
 * @property {string|null} uuid                UUID of the item of the option, if it has one.
 * @property {string|null} subtitle            Identifier of the item, or the rarities of a rule.
 * @property {CurrencyPart[]|null} price       Crafting value of one unit, if it has one.
 * @property {boolean} [warning]               Whether the option has a problem.
 * @property {string} [warningTooltip]         Explanation of the problem.
 * @property {string|null} [tooltipOverrides]  JSON of the name, icon and value of an item option that replace the
 *                                             ones of the item in its tooltip.
 * @property {string} [richTooltip]            JSON of the content of the tooltip of a rule or currency option.
 */

/* -------------------------------------------- */

/**
 * @typedef RecipeData
 * @property {string} _id                        Unique id of this recipe.
 * @property {string} name                       Display name of this recipe.
 * @property {string} img                        Recipe image path.
 * @property {object} targetItem
 * @property {string} [targetItem.identifier]    Fallback `system.identifier` reference, used if there is no `uuid`.
 * @property {string} [targetItem.uuid]          UUID of the item this recipe produces.
 * @property {EnchantedItemBlueprintData|null} [targetItem.generated]  Blueprint of the enchanted item it produces.
 * @property {number} targetQuantity              Units produced per craft (e.g. 20 for a stack of arrows).
 * @property {RecipeMaterialData[]} materials    Materials of this recipe.
 * @property {boolean} allowFreeformMaterials    Whether players may substitute any sufficiently valuable item.
 * @property {boolean} ignoreCraftValue           Whether this recipe requires only material presence, ignoring
 *                                                the crafting-value threshold entirely.
 * @property {Set<string>} unlockedFor           Actor UUIDs allowed to start this craft.
 * @property {string} unlockMode                 Who else may start this craft, in addition to `unlockedFor`:
 *                                                `"individual"` (only `unlockedFor`), `"all"` (any actor), or
 *                                                `"toolProficiency"` (any actor proficient in `toolProficiencies`).
 * @property {Record<string, number>} materialPrice  Required value of the selected materials, per denomination.
 * @property {Set<string>} toolProficiencies     Required tool proficiency keys (`CONFIG.DND5E.tools`) — any one
 *                                               satisfies the tool requirement.
 * @property {Set<string>} skillProficiencies    Required skill proficiency keys (`CONFIG.DND5E.skills`) — any one
 *                                               satisfies the skill requirement.
 * @property {string} proficiencyMode            How `toolProficiencies` and `skillProficiencies` combine:
 *                                                `"both"` (at least one tool and one skill), `"either"` (at least
 *                                                one tool or skill), or `"all"` (every listed tool and skill).
 * @property {boolean} allowWorkshopOverride     Whether players may claim workshop access instead of owning the tool.
 * @property {object} durationOverride
 * @property {number|null} durationOverride.value  Manual override amount. `null` uses the rules-based value.
 * @property {string} durationOverride.units       Unit for the override (`minute`, `hour`, or `day`).
 * @property {object|null} spellScroll             Spell-scroll mode config, or `null` for a normal recipe.
 * @property {number} spellScroll.level             Spell level this recipe produces a scroll for (0 = cantrip).
 * @property {string} spellScroll.spellSource       Which of the actor's spells are eligible: `"prepared"`,
 *                                                  `"owned"`, or `"compendium"`.
 */

/* -------------------------------------------- */

/**
 * @typedef RecipeProficiencyResult
 * @property {{ key: string, proficient: boolean, owned: boolean, met: boolean }[]} toolStatuses
 *                                         Proficiency, ownership, and whether the requirement is met for each
 *                                         listed tool.
 * @property {{ key: string, proficient: boolean }[]} skillStatuses  Proficiency in each listed skill.
 * @property {boolean} eligible            Whether the requirements are met for the recipe's proficiency mode.
 */

/* -------------------------------------------- */

/* -------------------------------------------- */

/**
 * @typedef RecipeStockStack
 * @property {Item5e} item      Owned item.
 * @property {number} quantity  Units of the item owned.
 * @property {number} valueCP   Crafting value of one unit, in copper.
 */

/* -------------------------------------------- */

/**
 * @typedef RecipeStockCandidate
 * @property {Item5e} item       Owned item.
 * @property {number} available  Units of the item not taken by another option.
 * @property {number} max        Units of the item that can be chosen for the option.
 * @property {number} selected   Units of the item chosen for the option.
 * @property {number} valueCP    Crafting value of one unit, in copper.
 */

/* -------------------------------------------- */

/**
 * @typedef RecipeStockLine
 * @property {RecipeMaterial} entry                 Material the option belongs to.
 * @property {number} index                         Index of the material in the recipe.
 * @property {RecipeMaterialOption} option          Option of the material.
 * @property {number} optionIndex                   Index of the option in the material.
 * @property {Item5e|object|null} item              Item the option resolves to.
 * @property {RecipeStockStack[]} stacks            Owned stacks that can supply the option.
 * @property {RecipeStockCandidate[]} [candidates]  Units of the stacks chosen, added by `allocateStock`.
 */

/* -------------------------------------------- */

/**
 * @typedef RecipeStock
 * @property {RecipeStockLine[]} lines      Owned stacks of each option of the materials.
 * @property {RecipeStockStack[]} freeform  Further owned items offered as materials.
 */

/* -------------------------------------------- */

/**
 * @typedef {RecipeStockLine} RecipeMaterialLine
 * @property {number} quantity         Units the option needs.
 * @property {number} supplyCP         Material value the option supplies, in copper.
 * @property {boolean} met             Whether the option is met.
 * @property {number} [suppliedUnits]  Units chosen, for an option that is not currency.
 * @property {number} [costCP]         Gold the option costs, for a currency option.
 * @property {boolean} [paid]          Whether the gold of a currency option is paid.
 */

/* -------------------------------------------- */

/**
 * @typedef RecipeMaterialCard
 * @property {number} index                  Index of the material in the recipe.
 * @property {RecipeMaterial} entry          The material.
 * @property {RecipeMaterialLine[]} options  Its options.
 * @property {boolean} slotMet               Whether one of the options is met.
 * @property {number} supplyCP               Material value the best option supplies, in copper.
 */

/* -------------------------------------------- */

/**
 * @typedef RecipeMaterialResult
 * @property {RecipeMaterialCard[]} cards  Materials, each with its options and the owned items that can supply them.
 * @property {number} suppliedCP           Material value supplied, in copper.
 * @property {number} shortfallCP          Material value still missing, in copper.
 * @property {boolean} materialsMet        Whether the supplied value reaches the threshold.
 * @property {boolean} cardsMet            Whether every material card is met by one of its options.
 * @property {number} goldCP               Gold to pay, in copper.
 * @property {boolean} goldInsufficient    Whether the actor cannot afford the gold to pay.
 */

/* -------------------------------------------- */

/**
 * @typedef InProgressCraftData
 * @property {string} recipeId                 Id of the recipe this craft was started from.
 * @property {object} targetItem
 * @property {string} [targetItem.identifier]  Fallback `system.identifier` reference, used if there is no `uuid`.
 * @property {string} [targetItem.uuid]        UUID of the item this craft produces.
 * @property {EnchantedItemBlueprintData|null} [targetItem.generated]  Blueprint of the enchanted item it produces.
 * @property {number} targetQuantity           Units to produce when this craft completes.
 * @property {number} remaining                Runs of this craft still to finish, including the current one.
 * @property {string} spellUuid                Chosen spell UUID for a spell-scroll craft, or blank.
 * @property {{ dc: number, bonus: number }|null} scrollValues  Save DC/attack bonus for the crafted scroll.
 * @property {string} activityId               Id of the "Progress Craft" activity on the tracked item.
 * @property {number} totalHours               Total progress hours needed to finish the craft.
 * @property {number|null} hoursPerUse         Progress hours added per activation. `null` uses the module default.
 * @property {number} progress                 Progress hours accumulated so far.
 * @property {number|null} pendingStart        World time a calendar-mode progress session started, or `null` if
 *                                             none is running.
 * @property {number|null} pendingHours        Hours planned for the current calendar-mode progress session.
 * @property {string} pendingMessageId         Id of the chat message announcing the pending session, so it
 *                                             can be marked resolved once the session ends.
 * @property {string[]} pendingAssistants      UUIDs of the actors assisting the current calendar-mode progress
 *                                             session.
 */

/* -------------------------------------------- */

/**
 * @typedef EnchantedItemBlueprintData
 * @property {string} baseItemUuid      UUID of the base item the enchantment is applied to.
 * @property {string} enchantItemUuid   UUID of the item granting the enchantment.
 * @property {string} effectId          Id of the specific enchantment effect applied.
 * @property {string} spellUuid         UUID of the spell bound into an Enspelled item, empty otherwise.
 * @property {string} img               Icon override, falls back to the base item's own icon.
 * @property {string} identifier        Identifier override, falls back to the resolved enchant identifier.
 */

/* -------------------------------------------- */

/**
 * @typedef SpellScrollBlueprintData
 * @property {string} spellUuid  UUID of the spell the scroll casts.
 * @property {string} img         Icon override, falls back to the generated scroll's own icon.
 * @property {string} identifier  Identifier override, falls back to the resolved scroll identifier.
 */

/* -------------------------------------------- */

/**
 * @typedef LodgingBlueprintData
 * @property {string} tier         Lodging tier key (`LODGING_TIERS`).
 * @property {string} name         Display name override, falls back to the tier's own name.
 * @property {string} description  Description text.
 * @property {string} img          Icon path.
 */

/* -------------------------------------------- */

/**
 * @typedef HirelingBlueprintData
 * @property {string} type          Hireling type key (`HIRELING_TYPES`).
 * @property {string} name          Display name override, falls back to the type's own name.
 * @property {string} description   Description text.
 * @property {string} img           Icon path override; falls back to the linked actor's image, then a
 *                                  generic placeholder.
 * @property {string} actorUuid     Optional UUID of a linked Actor.
 */

/* -------------------------------------------- */

/**
 * @typedef CraftMaterialLine
 * @property {string} itemId    Id of the contributed item.
 * @property {string} name      Display name of the contributed item.
 * @property {string} img       Image path of the contributed item.
 * @property {number} quantity  Quantity contributed from this item.
 */

/* -------------------------------------------- */

/**
 * @typedef CraftMessageCardData
 * @property {string} status                     Status of the pending craft: "pending", "accepted", or "rejected".
 * @property {string} recipeId                   Id of the recipe this craft was started from.
 * @property {object} targetItem
 * @property {string} [targetItem.identifier]     Fallback `system.identifier` reference, used if there is no `uuid`.
 * @property {string} [targetItem.uuid]           UUID of the produced item.
 * @property {EnchantedItemBlueprintData|null} [targetItem.generated]  Blueprint of the enchanted item it produces.
 * @property {number} targetQuantity              Units to produce when this craft completes.
 * @property {number} count                       Runs of the recipe started by this craft.
 * @property {string} targetName                  Display name of the produced item.
 * @property {string} targetImg                   Image path of the produced item.
 * @property {string} spellUuid                   Chosen spell UUID for a spell-scroll craft, or blank.
 * @property {{ dc: number, bonus: number }|null} scrollValues  Save DC/attack bonus for the crafted scroll.
 * @property {string} actorUuid                   UUID of the crafting actor.
 * @property {string} actorName                   Display name of the crafting actor.
 * @property {CraftMaterialLine[]} materialLines   Materials contributed toward this craft.
 * @property {number} goldCP                      Copper amount filled in from the actor's own currency.
 * @property {number} totalHours                  Total progress hours needed to finish the craft.
 * @property {number|null} hoursPerUse            Progress hours added per activation. `null` uses the module default.
 * @property {object} weight
 * @property {number} weight.value                Weight of the produced item.
 * @property {string} weight.units                Weight unit of the produced item.
 * @property {object} halfPrice
 * @property {number} halfPrice.value             Half the produced item's market price, for refund display.
 * @property {string} halfPrice.denomination      Currency denomination of `halfPrice.value`.
 */

/* -------------------------------------------- */

/**
 * @typedef ProgressSessionMessageCardData
 * @property {boolean} resolved     Whether this session has ended, hiding its "End Progress" action.
 * @property {string} itemUuid      UUID of the in-progress craft item this session belongs to.
 * @property {string} actorUuid     UUID of the crafting actor.
 * @property {string} actorName     Display name of the crafting actor.
 * @property {string} assistantNames  Comma-separated display names of the assisting actors, or blank.
 * @property {string} itemName      Display name of the in-progress craft item.
 * @property {string} itemImg       Image path of the in-progress craft item.
 * @property {number} pendingHours  Hours planned for this session.
 */

/* -------------------------------------------- */

/**
 * @typedef CurrencyPart
 * @property {string} denomination  Currency denomination.
 * @property {number} value         Amount in this denomination.
 */

/* -------------------------------------------- */

/**
 * @typedef PurchaseBuyLine
 * @property {string} [_id]                                 Stable id, used when neither identifier nor uuid is set.
 * @property {string} [identifier]                         Fallback `system.identifier` reference of the item.
 * @property {string} [uuid]                                UUID of the referenced item.
 * @property {EnchantedItemBlueprintData|null} generated    Enchant-generation blueprint, `null` for normal items.
 * @property {SpellScrollBlueprintData|null} spellScroll    Spell-scroll blueprint, `null` for normal items.
 * @property {boolean} [isService]                          Whether this is a Services-tab entry — money-only,
 *                                                          no item transfer on purchase.
 * @property {string} name                                  Display name of the purchased item.
 * @property {string} img                                   Image path of the purchased item.
 * @property {number} quantity                              Quantity purchased.
 * @property {number} priceCP                                Price per unit, in copper.
 * @property {number} bundleSize                             Units the listed price buys (e.g. 20 for a bundle).
 * @property {CurrencyPart[]} subtotal                       Line subtotal, broken down by denomination.
 */

/* -------------------------------------------- */

/**
 * @typedef PurchaseSellLine
 * @property {string} itemId           Id of the sold item.
 * @property {string} name             Display name of the sold item.
 * @property {string} img              Image path of the sold item.
 * @property {number} quantity         Quantity sold.
 * @property {number} priceCP          Price per unit, in copper.
 * @property {boolean} fullPrice       Whether the line is sold at its full price instead of the shop's sell modifier.
 * @property {CurrencyPart[]} subtotal Line subtotal, broken down by denomination.
 */

/* -------------------------------------------- */

/**
 * @typedef PurchaseMessageCardData
 * @property {string} status                Status of the pending transaction: "pending", "accepted", or "rejected".
 * @property {string} shopId                Id of the shop this purchase was made through.
 * @property {string} shopName              Display name of the shop.
 * @property {string} shopImg               Image path of the shop.
 * @property {string} actorUuid             UUID of the purchasing actor.
 * @property {string} actorName             Display name of the purchasing actor.
 * @property {PurchaseBuyLine[]} buyLines   Items being bought from the shop.
 * @property {PurchaseSellLine[]} sellLines Items being sold to the shop.
 * @property {CurrencyPart[]} total         Net transaction total, broken down by denomination.
 * @property {number} netCP                 Net total in copper; negative = actor owes, positive = actor is owed.
 */

/* -------------------------------------------- */

/**
 * @typedef HaggleMessageCardData
 * @property {string} status      Status of the pending haggling: "pending", "accepted", or "rejected".
 * @property {string} shopId      Id of the shop that was haggled with.
 * @property {string} actorUuid   UUID of the haggling actor.
 * @property {string} side        Side of the transaction haggled over: "buy" or "sell".
 */

/* -------------------------------------------- */

/**
 * @typedef GeneratorCandidate
 * @property {"item"|"spell"|"template"} kind
 * @property {number} weight  How likely the candidate is drawn, relative to the others.
 * @property {object} [index]  Compendium index entry, for items and spells.
 * @property {Item5e} [item]  The enchant item, for templates.
 * @property {GeneratorTemplateProfile[]} [profiles]  The enchantment profiles that can be drawn, for templates.
 */

/* -------------------------------------------- */

/**
 * @typedef EnchantmentProfile
 * @property {EnchantActivity} activity  Enchant activity that offers the profile.
 * @property {ActiveEffect5e} effect     Enchantment effect of the profile.
 * @property {number} level              Position among the item's profiles, before artifact ones are left out.
 * @property {string} rarity             Rarity given by the enchantment.
 */

/* -------------------------------------------- */

/**
 * @typedef _GeneratorTemplateProfile
 * @property {string[]} baseItems  UUIDs of the base items the profile can be applied to.
 * @property {number} weight       How likely the profile is drawn, relative to the item's other profiles.
 */

/* -------------------------------------------- */

/**
 * @typedef {EnchantmentProfile & _GeneratorTemplateProfile} GeneratorTemplateProfile
 */

/* -------------------------------------------- */

/**
 * @typedef GeneratorPool
 * @property {GeneratorCandidate[]} candidates  The candidates a draw picks from.
 * @property {GeneratorPoolSummary} summary  The entries of the pool, counted per rarity.
 */

/* -------------------------------------------- */

/**
 * @typedef GeneratorPoolSummary
 * @property {Record<string, number>} included  Entries in the pool per rarity ("" for mundane). Depending on the
 *   weighting, an entry of an enchant item is a base item of a variant, a variant, or the item itself.
 * @property {Record<string, number>} capped  Entries per rarity that exceed the settlement cap.
 * @property {Record<string, number>} owned  Entries per rarity that are already in the shop.
 */

/* -------------------------------------------- */

/**
 * @typedef GeneratorProfileData
 * @property {Record<string, Set<string>>} types  Selected item types, each with its selected subtypes
 *   (`system.type.value`). An empty Set allows any subtype.
 * @property {Record<string, Set<string>>} baseItems  Selected base items (`system.type.baseItem`) per item type.
 *   An empty Set allows any base item.
 * @property {Set<string>} rarities  Selected rarities ("" for mundane). Empty allows any rarity.
 * @property {"any"|"magic"|"mundane"} magic
 * @property {"combination"|"variant"|"template"} weighting  How often an enchant item is drawn: by every
 *   combination of profile and base item, by every profile, or once per item.
 * @property {boolean} includeScrolls  Whether spell scrolls, one per matching spell, are part of the pool.
 *   Requires the Consumable type, with Scroll among its subtypes.
 * @property {boolean} includeEnspelled  Whether Enspelled Weapons, Staffs, and Armor are part of the pool.
 * @property {object} spellFilter  Restrictions on the spells of generated spell scrolls. Empty Sets allow anything.
 * @property {Set<string>} spellFilter.schools
 * @property {Set<string>} spellFilter.classes
 * @property {Set<number>} spellFilter.levels
 * @property {boolean} spellFilter.ritualOnly  Whether to restrict spell scrolls to ritual spells.
 * @property {number} count  Number of items to generate.
 */
