# Changelog

## 1.3.0

This update focuses on clearer crafting, simpler material management and a more intuitive shop stock. The Craft tab has a tidier layout, and shops can now restock with dice formulas.

- Added tool chips to the Craft tab for filtering the recipes by tool.
- Added choosing the skills allowed for haggling and a fixed haggling DC per shop in the Vendor Settings.
- Added a status for the recipes in the Craft tab: recipes the character can't craft are grayed out and marked with a warning icon.
- Added a toggle to the Craft tab to show only the recipes the character can craft.
- Changed the minimum supported dnd5e version from 5.3 to 6.1.
- Changed the crafting cost of nonmagical items to follow dnd5e, which rounds the gold cost down.
- Changed the Craft tab to show the required tools and skills in their own column and to hide the empty menu column from players.
- Changed the Craft tab to list only the recipes unlocked for the chosen character, or every recipe if the GM chooses All Recipes.
- Changed duplicating a shop to start the copy inactive and without haggling cooldowns.
- Fixed spells and other non-inventory items being accepted as recipe materials when dropped onto a recipe.
- Fixed spells and other non-inventory items being accepted as freeform materials in the Start Craft dialog.
- Fixed the Start Craft dialog sending the craft request twice when the button is double-clicked.
- Fixed the tooltip of an item in the Buy tab ignoring the icon and price set in its Item Settings.
- Fixed a crafting session with assistants being cancelled after charging hours to the assistants when one of them had been deleted.
- Fixed selling and crafting values being rounded for every single piece instead of for the whole amount, which overpaid for cheap items sold in bundles.
- Fixed a free line in the shopping cart showing -0 GP instead of 0 GP.
- Fixed the Players dialog deleting a discount or haggling cooldown added while it was open.
- Fixed haggling rolling without a connected GM, which did not start the cooldown.
- Fixed a consumable dragged from a compendium creating a second stack next to the same one bought in a shop or crafted.
- Fixed the shop window not updating when the chosen character's items or money change.
- Fixed the shopping cart staying open after closing the shop.
- Fixed unsaved text in the description editors of shops, lodgings and hirelings being lost when their window refreshed.
- Fixed selling a container destroying the coins inside it.
- Fixed the in-progress item of a batch craft keeping the weight and price of all runs after finishing one.
- Reworked the materials of a recipe:
  - Added a quantity, a crafting value, an icon and a name for every option of a material, and limiting a material rule to one or more rarities.
  - Added editing a material from the menu of its card, in one dialog for its items, rules and currency.
  - Changed the materials of a recipe to be shown as cards with alternative items, rules and currency amounts, so "2 leather, or 1 fur, or 10 GP" is one card.
  - Changed all materials of a recipe to be required, with a currency option on a card letting gold replace a material.
  - Renamed Ignore Crafting Value to Disable Material Value.
  - Renamed Allow Freeform Materials to Allow All Item Types.
- Reworked the Start Craft dialog and the recipe editor:
  - Changed the recipe editor to be split into the tabs Recipe and Materials.
  - Changed the recipe editor to show the material value in its own section.
  - Changed the Start Craft dialog to list the materials as cards, with the options of a material grouped by an "or".
  - Changed the Start Craft dialog to show the requirements as chips next to the item, together with the crafting time.
  - Changed the Start Craft dialog to show the crafting character as the subtitle of the window.
  - Changed the material value in the Start Craft dialog to be shown as a chip below the materials.
  - Changed the Start Craft dialog to offer gold for the missing material value as a card once all materials are supplied.
  - Changed choosing the acting character for crafting from the Start Craft dialog to the Craft tab.
- Reworked the stock of shops to be more intuitive and easier to read:
  - Added dice formulas such as 1d4 for the Restock To of items and the default stock of shops, rolled when an item is added and on every restock.
  - Added a button in the Stock column for restocking a single item.
  - Changed the default stock of new shops from fixed numbers to dice formulas.
  - Changed adding an item to a shop to copy the default stock of its type into the item, so later changes to the shop's default no longer affect it.
  - Changed new shops to restock on the first weekday of the calendar by default.
  - Changed the Stock column to show only the current stock, without the max stock.
  - Changed the Vendor Settings and Configure Defaults to show the default stock as the default for new items, with hints explaining how restocking works.
  - Renamed the restock modes to Restocks, Doesn't Restock, and Unlimited, and Max Stock to Restock To.
- Renamed the Material Value column of the Craft tab to Cost.
- Renamed From Gold to Paid in Gold on the craft chat card.

## 1.2.1

- Fixed the owner name in the shop sheet breaking in the middle of a word (#36).
- Fixed the description of a shop staying small regardless of the size of the window (#36).

## 1.2.0

- Added choosing whether to haggle on buying or selling, with a separate cooldown for each.
- Added a tray under successful haggling rolls that lets the GM choose a discount or bonus and apply it to the player's modifier of the shop.
- Added an option for selling items at their full price for characters with the Ember "Passionate Trader" feat.
- Added owners of shops without an actor, with a name and an optional linked actor.
- Added the portrait of a shop's owner as the default icon of the shop.
- Added assigning scenes to a shop, so it can be activated and deactivated together with them.
- Added editing the current stock of an item directly in the shop sheet.
- Added a delete button to the items of the Buy and Services tabs in Edit mode.
- Added searching shops in the Shop Manager by location and owner.
- Changed the default Fixed-Value Loot Types of new shops to include Trade Goods.
- Changed choosing a shop's icon from clicking it in the shop sheet to the Vendor Settings.
- Changed opening the Transaction Log of a shop from the Vendor Settings to the shop's menu in the Shop Manager and a button in the title bar of the shop sheet.
- Changed editing the description of a shop to an edit button in the Description tab, which the GM can use without Edit mode.
- Changed the location and opening hours of a shop from the Description tab to a subtitle of the shop sheet, and removed the restock days from the tab.
- Changed creating a new shop to open its Vendor Settings right after the shop is created.
- Changed a successful haggling roll to lock every Charisma skill of that side of the shop.
- Changed editing the current money of a shop in the shop sheet to work without Edit mode.
- Fixed importing a transaction log into the log of all shops removing the shop assignment of every imported transaction.
- Fixed being able to choose no currency for the price of an item, a recipe material, or the Settlement Cap.
- Fixed deprecation warnings about item weights in shops with dnd5e 6.1.
- Fixed generated enchanted items missing the Additional Items, activities, and effects that an enchantment carries itself with dnd5e 6.1.
- Fixed shop icons that are not square, such as portraits, being cropped.
- Fixed the shopping cart keeping a larger quantity than the remaining stock of an item after another purchase.
- Fixed the assistants of a crafting session losing their worked hours when the craft can't be completed because its target item can't be found.
- Reworked the Vendor Settings:
  - Added the tabs General, Prices, and Money & Stock.
  - Added a Vendor Settings button to the title bar of the shop sheet.
  - Changed editing the owner, price modifiers, and Settlement Cap of a shop from separate dialogs to the Vendor Settings.
  - Changed editing the location, opening hours, and restock days of a shop from the Description tab to the Vendor Settings.
- Reworked the settings of a shop item:
  - Added Item Settings with the price, bundle size, price modifier, restock mode, and Max Stock of an item, which save every change right away.
  - Added an edit button to the items of the Buy and Services tabs in Edit mode, replacing the buttons in the price, modifier, and stock columns.
  - Added the price modifier, restock mode, and Max Stock to the settings of lodging and hireling entries.
  - Changed editing the price, price modifier, and stock of an item from separate dialogs to the Item Settings.

## 1.1.0

- Added grouping the items in the Sell tab by the custom sections of Tidy 5e Sheets, if Tidy 5e Sheets is active (#32).
- Added assistants for crafting, who share the crafting time and work the same hours of their own workday, with Homebrew settings to turn them off or allow more of them (#11).
- Added grouping the recipe list in the Shop Manager by tool proficiency (#25).
- Added giving a character the Additional Items of an enchantment, such as the Clawed Gauntlets of Demon Armor, when it buys the generated item (#16).
- Added a hint to shop entries that come with Additional Items.
- Added a hint to the Recipe Editor and the Craft Start dialog when the target item of a recipe can't be found, and a greyed-out entry with a warning for such recipes in the Shop Manager.
- Added suggesting the tools that can craft the target item when choosing it in the Recipe Editor.
- Added importing the default recipes of a tool in the Craft tab, one for each item of the Player's Handbook or SRD 5.2 the tool can craft.
- Changed the warning icons in shops and recipes to yellow for minor issues, such as a sold-out or capped item, and kept red for problems, such as a missing item or identifier.
- Changed the Craft Start dialog to list every tool and skill option with what is missing, so a tool no longer has to be picked.
- Fixed the rider activities and effects of generated enchanted items staying active when the enchantment is disabled or removed.
- Fixed the icon chosen for a generated enchanted item being replaced by the icon of its enchantment.
- Reworked how enchantment templates are recognized:
  - Added recipes for enchantable items, such as magic weapons and armor, configured like items added to a shop.
  - Changed Fill from Table to configure drawn spell scrolls and enchantable items, by hand or at random, instead of adding them as empty templates.
  - Changed the enchantment templates of the SRD and DMG to be recognized by their embedded journal page, and homebrew ones by item type and base item.
  - Fixed items being treated as templates and templates as plain items, in shops, recipes, and the Item Generator.
  - Fixed enchantment templates offering add-ons and self-enchantments as separate variants.
  - Fixed the base item choice of enchantment templates being empty when no item matches, and being asked for when only one item fits.
  - Fixed some generated enchanted items stacking with unrelated items in an inventory.

## 1.0.1

- Added choosing the icon of items in the Generate Item preview by clicking it.
- Fixed custom items sold in bundles, such as a pack of 20 bullets, being treated as single items (#30).
- Fixed restocking making items sold out after the default stock of their type was cleared, instead of unlimited.
- Fixed items sold to a shop not being added back to its stock.
- Fixed players being able to confirm a purchase in a shop outside its opening hours when its window was already open.
- Fixed secret blocks in shop, lodging and hireling descriptions being visible to players.
- Fixed players not seeing or starting recipes unlocked for one of their characters unless it was their assigned character.
- Fixed prices of less than 1 copper piece, such as a single item of a bundle, rounding down to free.
- Fixed an open shop window not updating when the shop opens or closes as the world time advances.

## 1.0.0

- Added opening a recipe's target item and materials by clicking their name.
- Added choosing how many times to craft in the Craft Start dialog, which multiplies the materials and cost while each run takes its own crafting time (#26).
- Added an Accepted Item Types setting to a shop's Vendor Settings, limiting which item types, and optionally subtypes, it buys from players (#20).
- Added a Transaction Log that lists a shop's completed purchases and sales, opened from its Vendor Settings or the module settings (#18).
- Added exporting and importing a shop's Transaction Log (#18).
- Changed the Recipe Editor's material drop hint to always point to the add and material-rule buttons.
- Changed a shop's Settlement Cap to show as a formatted amount with a currency icon, and its presets to use the localized currency abbreviation.
- Changed fixed materials in the Craft Start dialog to list the matching items of the character, like material rules.
- Fixed a spell-scroll recipe's Proficiency Mode defaulting to "Tool & Skill" instead of "Tool or Skill".
- Fixed the Crafter feat's discount applying to services.
- Fixed Vendor Settings resetting the shop name, Magical Items rule, and default stock after toggling Purchase Only or Unlimited.
- Fixed the Lodging and Hireling editors breaking after selecting the empty Tier or Type option.
- Fixed Ball Bearings and the Bead of Force being treated as bundles.
- Fixed the price and currency fields of the Edit Price, Settlement Cap, Hireling, Lodging, and material dialogs not showing on dnd5e 5.3.
- Fixed shop entries and recipe materials whose item can't be found showing no name.
- Fixed a player added in a shop's Players dialog not being saved.
- Fixed editing a Settlement Cap that matches a preset's amount in another currency, such as 20 pp, turning it into gold.
- Fixed completing a craft whose target item can't be found showing a raw message key instead of an error.
- Fixed double-clicking Accept on a purchase or craft card applying it twice.
- Fixed confirming the shopping cart twice in a row creating two purchase cards, and confirming an empty or unaffordable cart creating one.
- Fixed character and item names containing HTML being rendered as markup in the craft completion message.
- Fixed the plus button of a material in the Craft Start dialog selecting an item later by itself after the amount of another item was lowered.
- Fixed accepting two purchase cards in quick succession selling a shop's last item twice or overwriting its gold.
- Fixed a craft that fails to start still using up the materials and gold.
- Fixed combined price modifiers below -100% making items cost a negative amount.
- Fixed a crafting session being credited twice when the game time advances again while it is being resolved.
- Fixed new shops ignoring the default stock settings when restocking and when adding items.
- Fixed the Configure Templates dialog showing the first base item again after another one was chosen from a list.
- Fixed crafting a container whose recipe makes more than one producing only a single container.
- Fixed buying or crafting a container, such as a pack, only giving the empty container without its contents.
- Fixed Enspelled Armor, Staff, and Weapon added by hand to a shop being sold without a bound spell.
- Reworked how shops and recipes recognize items:
  - Added warnings for items with the default identifier (the item type, such as "weapon"), shared identifiers, and duplicate shop entries.
  - Added an item type check when recognizing a recipe's materials among a character's items.
  - Changed items with the default identifier to never stack and to not count as recipe materials, unless overridden.
  - Changed shops and recipes to reference items by UUID, with the identifier as a fallback.
  - Changed a material's Change Identifier to override only how items are recognized and keep its item.
  - Changed spell scrolls and enchantable items dropped on a shop or added by UUID to open the template configuration.
  - Changed bought and crafted items to only stack onto items of the same type.
  - Changed starter shops to use the Player's Handbook if active, otherwise the SRD (SRD 5.1 for the 2014 rules).
  - Changed duplicate detection to use the identifier, so the same item from two compendiums counts once.
  - Changed shops and recipes to load compendium items in bulk instead of one by one.
  - Fixed a bought item from a UUID or spell-scroll entry not stacking onto the same item already owned.
  - Fixed adding an item already in a shop overwriting its price, discount, and stock.
  - Fixed Fill from Table raising the stock of a service entry instead of adding the item to the Buy tab.
  - Fixed spell scrolls of spells without an identifier stacking with other spell scrolls of the same level.
  - Fixed buying and selling items of the same stack in one transaction losing quantity.

## 0.6.0

- Added a Proficiency Mode to recipes for how Tool and Skill Proficiencies combine: Tool & Skill (default), Tool or Skill, or Every Listed Tool & Skill.
- Added editable Save DC/Attack Bonus for a crafted spell scroll, defaulting to the crafting character's own spellcasting values.
- Fixed the Craft Start dialog's spell picker for a compendium-source spell-scroll recipe showing no results instead of the recipe's eligible spells.
- Fixed a spell-scroll recipe's "Prepared" spell source never listing any spells on dnd5e 6.0.0+.
- Reworked the Item Generator:
  - Added Enspelled Staff, Weapon, and Armor, each bound to a random spell of its rarity's level (#10).
  - Added a pool preview showing how many entries match per rarity, how many the settlement cap leaves out, and how many are already in the shop.
  - Added a Weighting setting for how often enchanted items come up: per Combination, Variant, or Template (#23).
  - Added options to include Spell Scrolls and Enspelled Items.
  - Added a Base Item filter for weapons and equipment, which also limits the base items of enchanted items like +1 weapons.
  - Added a result list to review the rolled items before adding them, with a Reroll and a Remove button per item.
  - Changed spell scrolls to come through the Spell Scrolls option instead of only when the Consumable subtype is narrowed to Scroll.

## 0.5.0

- Added a Services tab for shops (#8):
  - Added Service Items — mark any Buy-tab item as a Service; purchasing only deducts money, no item transfer.
  - Added Lodging (room tiers with a price and description) and Hireling (Skilled/Untrained, optionally linked to an Actor) as service types with no backing item.
  - Added an "Add Service" menu (From Compendium, By UUID, Add Lodging, Add Hireling).
- Added Export to JSON and Import from JSON for recipes, letting them be shared between worlds.
- Added spell-scroll recipes: pick "Spell Scroll" as a recipe's Target Item to let the crafting player choose one of their own spells (Prepared, Owned, or Any from Compendium) — one recipe per spell level (#7).
- Changed a shop's Buy/Services item controls and the Recipe list's Edit button to a shared right-click context menu, for a consistent way to manage rows across the module.
- Changed a shop's Duplicate, Delete, Vendor Settings, and Show to All Players actions to be available both from its own editor and from the Shop Manager's shop list, and merged Rename into Vendor Settings.
- Changed the item generator to search for enchant-item templates more defensively, no longer treating an item as a template unless its type actually matches a known DMG/SRD template pattern.
- Fixed the "Open Shop Manager" button in the Items sidebar occasionally duplicating itself (#21).
- Fixed a crash when reopening the sheet of a generated (template-based) item a second time without the shop sheet re-rendering in between.
- Fixed the item generator's "Generate" button allowing a second click to start an overlapping roll while one was already running.
- Reworked the Buy tab's "Add Items" button:
  - Added a dialog to choose how to add an item — From Compendium or By UUID.
  - Added detection of Enchant-item and Spell-Scroll templates when adding from the Compendium, prompting to pick a base item or spell instead of skipping them.

## 0.4.0

- Added an automatic 20% buy discount on nonmagical items for an actor with the PHB 2024 "Crafter" feat (#6).
- Added a "Configure Defaults" settings menu for a new shop's starting Buy Modifier, Sell Modifier, Gold Pool, Magic-Item Stock Rule, and per-type default stock (#15).
- Added a "Configure Homebrew" settings menu for optional house-rule overrides: Max Hours per Workday for crafting, and a Calendar Mode override (Default/Always On/Always Off).
- Added recognition of the Ember module as an additional calendar source, alongside Calendaria and dnd5e's own Daily Recovery Mode.
- Added a warning under a shop's Opening Hours and Restock Days when Calendar Mode isn't active.
- Changed a recipe's "Open to All" checkbox to a three-way Unlock Mode: Individual, Open to All, or Tool-Proficient (any actor proficient in the recipe's required tool).
- Changed the Recipes list's Unlocked hover to also show current Tool-Proficient party characters.
- Fixed a completed craft always producing the target item's default catalog quantity instead of the recipe's target quantity.
- Fixed a shop's Haggling lockout applying to every Charisma skill after one failed attempt instead of just the skill that failed (#14).
- Fixed a shop losing a Haggling lock or Player Discount change when two updates landed at the same time.
- Fixed the "Magical Items" stock rule's "None" and "All Types" options being swapped.
- Fixed "Fill from Table" ignoring the shop's Settlement Cap.
- Fixed the craft order letting the same owned item be assigned to two material slots at once, showing more covered value than actually available (#12).
- Fixed a recipe's crafting duration not scaling with its target quantity, showing a shorter duration than the craft order actually requires.
- Fixed the shop item generator's spell scroll draw ignoring the settlement's price cap.
- Fixed shop restock and haggling resets incorrectly running on calendar time passage on dnd5e versions without a working Daily Recovery Mode (e.g. 5.3.3), even with no calendar module active.
- Reworked the "Progress Craft" activity's time tracking:
  - Added a warning when today's workday hours are already spent.
  - Added a chat message with the hours worked and updated progress on every use.
  - Added a chat message announcing a calendar-mode progress session, with a GM-only button to end it early and credit only the elapsed time (#9).
  - Added automatic completion of a calendar-mode session once its planned duration has fully elapsed (#9).
  - Changed each use to a dialog for entering hours and minutes to spend, instead of a fixed per-use amount.
  - Changed the daily crafting budget to a per-actor tracker that resets on a long rest.
  - Changed the activity's activation cost to a plain action.
  - Fixed the "Refund Resource" button appearing on the activity's chat card (#13).

## 0.3.0

- Added a "Fill from Table" action to a shop's Buy tab, drawing items from a RollTable into its stock.
- Added a "Magical Items" rule to a shop's Vendor Settings dialog, controlling which magic items skip the default stock and are excluded from restock instead.
- Added a "Purchase Only" toggle to a shop's Vendor Settings dialog, disabling its Sell tab.
- Added an item tooltip and tool/skill proficiency icons (hover for details) to the Shop Manager's Recipes list.
- Added default max stock per item type, set in the Vendor Settings dialog.
- Added search and sort by name/settlement cap to the Shop Manager's Shops list, plus a Settlement Cap column.
- Added search, type filter, and sort by name/material value to the Shop Manager's Recipes list, plus Material Value and Duration columns.
- Added search, type filter, and sort by name/price to a shop's Buy and Sell tables.
- Changed a shop item's "Exclude from Restock" toggle to a Normal/Unlimited/Exclude stock mode.
- Changed the Recipes list's Unlocked count to show unlocked actor names on hover; hidden from players entirely.
- Fixed the Vendor Settings dialog's currency fields never appearing.
- Renamed the shop's Max. Shop Money dialog to Vendor Settings.

## 0.2.1

- Fixed starting a craft with an unallocated optional material sometimes deleting it from the actor.
- Fixed accepting a craft where the same owned item was allocated to two material slots deducting it only once.
- Fixed a fixed material never being recognized as owned when its recipe reference had no resolvable identifier.
- Added a warning icon in the Recipe Editor for a fixed material with no distinct identifier, since it won't reliably match an owned item during crafting.
- Fixed the Recipe Editor's required material value not scaling with a recipe's target quantity, showing a lower threshold than the craft order actually requires.
- Fixed the craft order occasionally computing a fractional-copper material threshold, leaving the Start button disabled despite the displayed amounts matching.
- Fixed a bundled material's crafting value rounding to 0 in the Recipe Editor while the craft order still charged a fraction of a copper for it — both now divide before converting to copper, matching the shop's own pricing.
- Fixed the item generator being able to roll unusable "Enspelled Weapon"/"Enspelled Armor" template items (already excluded "Enspelled Staff" - the plan is to implement a logic similar to that used in spell-scrolls here.). 
- Fixed a recipe's tool and skill proficiency requirements being combined with OR instead of AND.
- Fixed a required fixed material showing only its allocated count instead of how many are still needed.
- Fixed a material quantity stepper not clamping to its maximum, making the minus button appear frozen after over-clicking plus.
- Fixed the Recipe Editor silently hiding a material whose referenced item could no longer be found, leaving no way to remove it.
- Fixed the Recipe Editor showing no price for a material valued only by its rarity, unlike the craft order.
- Fixed changing a recipe's target item via its UUID field not updating its bundle-size quantity.
- Fixed a required fixed material only counting the first matching stack, undercounting how much a player actually owns across multiple stacks.

## 0.2.0

- Added an automatic Arcana suggestion under a recipe's Skill Proficiencies when the target item is magical.
- Fixed recipes/materials referencing a legacy (2014 Rules) item failing to resolve under modern rules.
- Fixed the shop's Settlement Cap value fields being invisible on dnd5e 5.3.3.
- Fixed clicking a generated item's name in the Buy/Sell table throwing an error.
- Reworked the recipe material system:
  - Added type/subtype/minimum-value rules as an alternative to fixed item references.
  - Added a required quantity and a "Required" toggle per material.
  - Added a crafting-value override per material, independent of its market price.
  - Added an "Ignore Crafting Value" recipe option for material-presence-only crafting.
  - Added interactive quantity selection for materials in the craft order.
  - Added interactive quantity selection for target items.
  - Changed the material tables to match the shop's Buy/Sell layout, with hover tooltips.
  - Fixed world items (not from a compendium) sometimes not counting as owned.
  - Fixed a few incorrect or missing hints about why a craft can't be started.

## 0.1.0

- Added automatic shop restock: pick the weekdays a shop restocks on via the restock button next to the manual
  reset action. Runs at the next in-game day change once dnd5e's Calendar Configuration is enabled, or the
  Calendaria module is active.
- Changed haggling lockouts (after a failed Influence check) to expire automatically at the next in-game day
  change under the same calendar requirement as restock, instead of requiring a manual GM unlock.
- Added shop opening hours: a daily open/close time (24-hour, to the minute) set per shop under the Description
  tab, shown in the Shop Manager's shop list.
  - Players can't open a closed shop and get a notification; GMs can still open it in Play Mode and see a
    closed-shop warning near the shop cart.
  - Added weekday-based closures: pick the weekdays a shop is always closed on.
  - Added festival-based closures: pick specific festivals a shop is closed on, when the active calendar
    (Calendaria, or dnd5e's own Harptos preset) defines any.
  - Added a manual status override to force a shop open or closed regardless of hours, weekdays, or festivals.
- Fixed several notifications showing their raw localization key instead of the translated message.
- Fixed the item generator sometimes creating items with no price (0 gp) — mundane items without a value are now filtered out like priceless magic items already were.
- Changed selling to a shop so an item can't be sold for more than the shop's Settlement Cap, if set, matching the existing cap on what a shop offers to buy from players.
  - Added a checkbox next to the Settlement Cap to turn this off (on by default).
- Fixed the buy/sell quantity counters ignoring the Settlement Cap, letting items exceeding it be added to the cart despite the warning shown.
- Fixed the item generator ignoring the Settlement Cap, letting generated items over it silently land in the shop as unbuyable.
- Fixed the shop's Gold Pool being visible to players — it's now only shown to the GM.
- Added an optional "Skill Proficiencies" setting on recipes (e.g. Arcana for spell scrolls) — an actor proficient in any of the listed skills may start the craft without needing to also own or be proficient with one of the recipe's tools.
- Fixed haggling throwing a permission error for players ("lacks permission to update Setting") — the resulting discount lock is now relayed through an online GM instead of being written directly by the player.
- Fixed a recipe's Duration Override being ignored by the "Progress Craft" activity — each activation now costs and adds the recipe's own per-use duration (converted to whole hours or minutes as needed) instead of always using the fixed 8-hour workday increment. (#1)


## 0.0.1

- Initial release
